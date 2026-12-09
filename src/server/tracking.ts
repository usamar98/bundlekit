import { settings } from "@/lib/config";
import { createHash } from "node:crypto";
import { db, verifyData } from "./db";

interface CookieReader { get(name: string): { value: string } | undefined }
const utmKeys = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"] as const;

export async function recentVerifiedPurchases(userId: string) {
  if (process.env.STRIPE_MODE !== "live") return [];
  const rows = verifyData(await db().from("orders").select("id, amount, currency, attribution").eq("user_id", userId)
    .eq("status", "paid").gte("paid_at", new Date(Date.now() - 86_400_000).toISOString()).limit(15)) ?? [];
  return rows.map(({ id, amount, currency, attribution }) => ({ id, amount, currency, ads: attribution?.ads === true, analytics: attribution?.analytics === true }));
}

export function checkoutAttribution(store: CookieReader, agent?: string | null) {
  const consent = store.get("bk_consent")?.value;
  if (consent !== "analytics" && consent !== "all") return {};
  let raw: Record<string, unknown> = {};
  try {
    const value: unknown = JSON.parse(decodeURIComponent(store.get("bk_utm")?.value ?? "{}"));
    if (value && typeof value === "object" && !Array.isArray(value)) raw = value as Record<string, unknown>;
  } catch { /* Invalid attribution cookies carry no data. */ }
  const utm = Object.fromEntries(utmKeys.flatMap((key) => {
    const value = raw[key];
    return typeof value === "string" && value.length <= 120 ? [[key, value]] : [];
  }));
  const result: Record<string, unknown> = { ...utm, analytics: true, ads: consent === "all" };
  if (consent === "all") {
    for (const key of ["_fbp", "_fbc"]) {
      const value = store.get(key)?.value;
      if (value && /^fb\.\d+\.\d+\.[A-Za-z0-9_.-]{1,250}$/.test(value)) result[key.slice(1)] = value;
    }
    if (agent) result.agent = agent.slice(0, 300);
  }
  return result;
}

export async function sendMetaPurchase(id: string) {
  const pixel = process.env.NEXT_PUBLIC_META_PIXEL_ID;
  const token = process.env.META_CONVERSIONS_ACCESS_TOKEN;
  const version = process.env.META_GRAPH_API_VERSION;
  if (process.env.STRIPE_MODE !== "live" || !pixel || !token || !version || !/^v\d+\.\d+$/.test(version) || !/^\d+$/.test(pixel)) return;
  const client = db();
  const { data: order } = await client.from("orders").select("user_id, amount, currency, paid_at, refunded_amount, attribution").eq("id", id).maybeSingle();
  if (!order?.paid_at || order.refunded_amount || order.attribution?.ads !== true || !order.attribution?.agent || !order.user_id) return;
  const dedupe_key = "meta:" + id;
  const sent = verifyData(await client.from("audit_logs").select("id").eq("dedupe_key", dedupe_key).maybeSingle());
  if (sent) return;
  const { data, error } = await client.auth.admin.getUserById(order.user_id);
  if (error) throw new Error("Could not resolve consented conversion data.");
  const email = data.user?.email;
  const user_data = {
    client_user_agent: order.attribution.agent, fbp: order.attribution.fbp, fbc: order.attribution.fbc,
    em: email ? [createHash("sha256").update(email.trim().toLowerCase()).digest("hex")] : undefined,
  };
  const response = await fetch(`https://graph.facebook.com/${version}/${pixel}/events`, {
    method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({ data: [{
      event_name: "Purchase", event_id: id, action_source: "website", user_data,
      event_time: Math.floor(new Date(order.paid_at).getTime() / 1000),
      event_source_url: new URL("/studio/billing", settings.appUrl).toString(),
      custom_data: { value: order.amount / 100, currency: order.currency.toUpperCase() },
    }] }),
    signal: AbortSignal.timeout(6500),
  });
  if (!response.ok) throw new Error("Meta did not accept the conversion.");
  verifyData(await client.from("audit_logs").upsert({ user_id: order.user_id, event: "meta_purchase_delivered", dedupe_key }, { onConflict: "dedupe_key", ignoreDuplicates: true }));
}
