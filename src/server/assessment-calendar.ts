import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { settings } from "@/lib/config";
import { calendlyEventUrl } from "@/lib/qualification";
import { uuid } from "@/lib/schemas";
import { assessmentData, type LeadAssessment } from "./assessments";
import { db, UserError } from "./db";

const calendlyApi = "https://api.calendly.com";
export const calendlyUser = z.string().regex(/^https:\/\/api\.calendly\.com\/users\/[\w-]+$/);
export const calendlyEventUri = z.string().max(240).regex(/^https:\/\/api\.calendly\.com\/event_types\/[\w-]+$/);
const organization = z.string().regex(/^https:\/\/api\.calendly\.com\/organizations\/[\w-]+$/);
const subscription = z.string().regex(/^https:\/\/api\.calendly\.com\/webhook_subscriptions\/[\w-]+$/);
const invitee = z.string().max(240).regex(/^https:\/\/api\.calendly\.com\/scheduled_events\/[\w-]+\/invitees\/[\w-]+$/);
const providerDate = z.iso.datetime({ offset: true });
const bookingEventSchema = z.object({
  event: z.enum(["invitee.created", "invitee.canceled"]),
  created_at: providerDate,
  payload: z.object({
    uri: invitee,
    old_invitee: invitee.nullish(),
    tracking: z.object({ utm_content: z.string().nullish() }).nullish(),
    scheduled_event: z.object({ start_time: providerDate.optional() }).nullish(),
  }),
});

export function assessmentBookingLink(link: string, lead: string) {
  const url = new URL(link);
  url.searchParams.set("utm_content", `bk-${lead}`);
  return url.toString();
}

export function verifyCalendlySignature(header: string | null, body: string, signingKey: string, now = Date.now()) {
  if (!header || header.length > 512) return false;
  const parts = header.split(",").map((part) => part.trim());
  const timestamp = parts.find((part) => /^t=\d{10}$/.test(part))?.slice(2);
  if (!timestamp || Math.abs(now / 1000 - Number(timestamp)) > 300) return false;
  const expected = createHmac("sha256", signingKey).update(`${timestamp}.${body}`, "utf8").digest();
  return parts.some((part) => /^v1=[0-9a-f]{64}$/i.test(part) && timingSafeEqual(expected, Buffer.from(part.slice(3), "hex")));
}

export function parseAssessmentBookingEvent(input: unknown) {
  const parsed = bookingEventSchema.safeParse(input);
  if (!parsed.success) return null;
  const { event, created_at, payload } = parsed.data;
  const tracking = payload.tracking?.utm_content;
  const lead = tracking?.startsWith("bk-") ? uuid.safeParse(tracking.slice(3)).data : undefined;
  return {
    p_invitee: payload.uri,
    p_lead: lead ?? null,
    p_previous_invitee: payload.old_invitee ?? null,
    p_status: event === "invitee.created" ? "confirmed" as const : "cancelled" as const,
    p_starts_at: payload.scheduled_event?.start_time ?? null,
    p_event_at: created_at,
  };
}

function calendlyRequest(token: string, path: string, body?: object, method = body ? "POST" : "GET") {
  return fetch(`${calendlyApi}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
}

const profileSchema = z.object({ uri: calendlyUser, current_organization: organization });
type CalendlyProfile = z.infer<typeof profileSchema>;

export async function getCalendlyProfile(token: string, errorMessage: string) {
  const response = await calendlyRequest(token, "/users/me");
  if (!response.ok) throw new UserError(errorMessage);
  return z.object({ resource: profileSchema.extend({ name: z.string().optional() }) }).parse(await response.json()).resource;
}

export const calendlyEventSchema = z.object({ uri: calendlyEventUri, name: z.string().min(1), url: z.string().max(800).refine(calendlyEventUrl) });
export type CalendlyEvent = z.infer<typeof calendlyEventSchema>;

export async function listCalendlyEvents(token: string, user: string) {
  const search = new URLSearchParams({ user, active: "true", count: "100" });
  const events = new Map<string, CalendlyEvent>();
  const seen = new Set<string>();
  for (;;) {
    const response = await calendlyRequest(token, `/event_types?${search}`);
    if (!response.ok) throw new UserError("Calendly could not load your event types. Check event type read access and reconnect if needed.");
    const { collection, pagination } = z.object({ collection: z.array(z.object({
      uri: calendlyEventUri, name: z.string(), scheduling_url: z.string().nullish(), active: z.boolean(),
    })), pagination: z.object({ next_page_token: z.string().nullish() }) }).parse(await response.json());
    for (const event of collection) {
      if (!event.active) continue;
      const parsed = calendlyEventSchema.safeParse({ uri: event.uri, name: event.name, url: event.scheduling_url });
      if (parsed.success) events.set(parsed.data.uri, parsed.data);
    }
    const next = pagination.next_page_token;
    if (!next) return Array.from(events.values());
    if (seen.has(next)) throw new UserError("Calendly could not finish loading your event types. Try refreshing them again.");
    seen.add(next);
    search.set("page_token", next);
  }
}

export class CalendlyBookingAccessError extends UserError {}

export async function removeCalendlyWebhook(token: string, uri: string) {
  const path = new URL(subscription.parse(uri)).pathname;
  const response = await calendlyRequest(token, path, undefined, "DELETE");
  return response.ok || response.status === 404;
}

export async function ensureCalendlyWebhook(token: string, profile: CalendlyProfile, callback: URL, signingKey?: string) {
  const request = () => calendlyRequest(token, "/webhook_subscriptions", {
    url: callback.href, events: ["invitee.created", "invitee.canceled"], organization: profile.current_organization,
    user: profile.uri, scope: "user", ...(signingKey ? { signing_key: signingKey } : {}),
  });
  let response = await request();

  if (response.status === 409 || response.status === 422) {
    const search = new URLSearchParams({ organization: profile.current_organization, user: profile.uri, scope: "user", count: "100" });
    const existing = await calendlyRequest(token, `/webhook_subscriptions?${search}`);
    if (existing.ok) {
      const { collection } = z.object({ collection: z.array(z.object({ uri: subscription, callback_url: z.string(), state: z.string() })) })
        .parse(await existing.json());
      const match = collection.find((item) => item.callback_url === callback.href);
      if (match?.state === "active") return match.uri;
      if (match && await removeCalendlyWebhook(token, match.uri)) response = await request();
    }
  }
  if (response.ok) return z.object({ resource: z.object({ uri: subscription }) }).parse(await response.json()).resource.uri;
  if (response.status === 403 || response.status === 402) {
    throw new CalendlyBookingAccessError("Calendly denied access to booking events. Check the account's plan and its scheduled event and webhook permissions.");
  }
  throw new UserError("Calendly could not set up booking tracking. Check the connection permissions and try again.");
}

type CalendarConnection = { calendly_user: string; signing_key: string; subscription_uri: string | null };

export async function connectAssessmentCalendar(assessment: LeadAssessment, token: string) {
  const callback = new URL(`/api/assessments/calendly/${assessment.id}`, settings.appUrl);
  if (callback.protocol !== "https:") throw new UserError("Set NEXT_PUBLIC_APP_URL to your HTTPS BundleKit domain before connecting Calendly.");

  const profile = await getCalendlyProfile(token, "Calendly could not verify the token. Check its account and user read access.");
  const client = db();
  const calendars = client.from("lead_assessment_calendars");
  // Reserve a stable key first so retries use the same signature even if Calendly's response is lost.
  assessmentData(await calendars.upsert({ assessment_id: assessment.id, calendly_user: profile.uri,
    signing_key: randomBytes(32).toString("base64url") }, { onConflict: "assessment_id", ignoreDuplicates: true }));
  const saved = assessmentData(await calendars.select("calendly_user, signing_key, subscription_uri")
    .eq("assessment_id", assessment.id).single<CalendarConnection>());
  if (!saved) throw new Error("Calendar settings were not saved.");
  if (saved.calendly_user !== profile.uri) throw new UserError("This assessment is connected to another Calendly account.");
  if (saved.subscription_uri) return;

  const subscriptionUri = await ensureCalendlyWebhook(token, profile, callback, saved.signing_key);
  assessmentData(await calendars.update({ subscription_uri: subscriptionUri }).eq("assessment_id", assessment.id));
}
