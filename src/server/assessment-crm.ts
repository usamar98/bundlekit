import { isAssessmentMigrationMissing } from "./assessments";
import { db, UserError, verifyData } from "./db";

type WebhookProvider = "make" | "zapier";
type WebhookDestination = { provider: WebhookProvider; url: string; make_api_key: string | null };
type DeliveryStatus = {
  status: "pending" | "processing" | "delivered" | "failed";
  attempts: number;
  last_error: string | null;
};
type Delivery = WebhookDestination & { lead_id: string; lease_id: string; attempts: number; payload: Record<string, unknown> };
export type AssessmentCrmStatus = { provider: WebhookProvider; latest: DeliveryStatus | null };

export function crmWebhookAddress(value: string) {
  if (value.length > 800) return null;
  let url: URL;
  try { url = new URL(value); }
  catch { return null; }
  if (url.protocol !== "https:" || url.username || url.password || url.port || url.search || url.hash) return null;

  if (url.hostname === "hooks.zapier.com" && /^\/hooks\/catch\/\d+\/[\w-]+\/?$/.test(url.pathname)) {
    return { provider: "zapier" as const, url: url.href };
  }
  if (/^hook(?:\.[a-z]{2}\d{1,2})?\.make\.com$/.test(url.hostname) && /^\/[\w-]+\/?$/.test(url.pathname)) {
    return { provider: "make" as const, url: url.href };
  }
  return null;
}

export async function getAssessmentCrmStatus(user: string, assessment: string) {
  const client = db();
  const result = await client.from("lead_assessment_crm_webhooks").select("id, provider")
    .eq("assessment_id", assessment).eq("user_id", user).maybeSingle<{ id: string; provider: WebhookProvider }>();
  if (isAssessmentMigrationMissing(result.error)) return { ready: false, connection: null };
  const connection = verifyData(result);
  if (!connection) return { ready: true, connection: null };

  const latest = verifyData(await client.from("lead_assessment_crm_deliveries").select("status, attempts, last_error")
    .eq("webhook_id", connection.id).eq("user_id", user).order("created_at", { ascending: false }).limit(1).maybeSingle<DeliveryStatus>());
  return { ready: true, connection: { provider: connection.provider, latest } satisfies AssessmentCrmStatus };
}

export async function setAssessmentCrmWebhook(user: string, assessment: string, destination: WebhookDestination | null) {
  const result = await db().rpc("bk_save_assessment_crm_webhook", {
    p_assessment: assessment, p_user: user, p_provider: destination?.provider ?? null, p_url: destination?.url ?? null,
    p_make_api_key: destination?.make_api_key ?? null,
  });
  if (isAssessmentMigrationMissing(result.error)) throw new UserError("Apply the CRM handoff migration in Supabase first.");
  if (!verifyData(result)) throw new UserError("Assessment not found.");
}

export async function getAssessmentCrmDestination(user: string, assessment: string) {
  const result = await db().from("lead_assessment_crm_webhooks").select("provider, url, make_api_key")
    .eq("assessment_id", assessment).eq("user_id", user).maybeSingle<WebhookDestination>();
  if (isAssessmentMigrationMissing(result.error)) throw new UserError("Apply the CRM handoff migration in Supabase first.");
  return verifyData(result);
}

type WebhookResult = { accepted: true; status: number } | { accepted: false; status: number | null; retry: boolean; error: string };

export async function postAssessmentCrmWebhook(destination: WebhookDestination, payload: Record<string, unknown>): Promise<WebhookResult> {
  const address = crmWebhookAddress(destination.url);
  if (address?.provider !== destination.provider) {
    return { accepted: false, status: null, retry: false, error: "Save a valid Make or Zapier webhook URL." };
  }

  try {
    const headers = new Headers({ "Content-Type": "application/json" });
    if (address.provider === "make" && destination.make_api_key) headers.set("x-make-apikey", destination.make_api_key);
    const response = await fetch(address.url, { method: "POST", body: JSON.stringify(payload), headers, redirect: "manual",
      cache: "no-store", signal: AbortSignal.timeout(8_000) });
    await response.body?.cancel().catch(() => {});
    if (response.ok) return { accepted: true, status: response.status };
    return { accepted: false, status: response.status,
      retry: response.status === 408 || response.status === 429 || response.status >= 500,
      error: `The webhook returned HTTP ${response.status}. Check the scenario or Zap.` };
  } catch {
    return { accepted: false, status: null, retry: true, error: "The webhook could not be reached." };
  }
}

export async function deliverAssessmentCrmLeads(lead: string | null = null) {
  const client = db();
  const result = await client.rpc("bk_claim_assessment_crm_deliveries", { p_lead: lead });
  if (isAssessmentMigrationMissing(result.error)) return;
  const deliveries = (verifyData(result) ?? []) as Delivery[];

  const updates = await Promise.allSettled(deliveries.map(async (delivery) => {
    const result = await postAssessmentCrmWebhook(delivery, delivery.payload);
    const retry = !result.accepted && result.retry && delivery.attempts < 4;
    const now = Date.now();
    verifyData(await client.from("lead_assessment_crm_deliveries").update({
      status: result.accepted ? "delivered" : retry ? "pending" : "failed",
      lease_id: null, http_status: result.status, last_error: result.accepted ? null : result.error,
      available_at: new Date(retry ? now + delivery.attempts * 60_000 : now).toISOString(),
      updated_at: new Date(now).toISOString(),
    }).eq("lead_id", delivery.lead_id).eq("lease_id", delivery.lease_id));
  }));
  if (updates.some((update) => update.status === "rejected")) throw new Error("Could not save every CRM delivery result.");
}
