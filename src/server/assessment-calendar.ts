import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { settings } from "@/lib/config";
import { uuid } from "@/lib/schemas";
import { assessmentData, type LeadAssessment } from "./assessments";
import { db, UserError } from "./db";

const calendlyApi = "https://api.calendly.com";
const calendlyUser = z.string().regex(/^https:\/\/api\.calendly\.com\/users\/[\w-]+$/);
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

function calendlyRequest(token: string, path: string, body?: object) {
  return fetch(`${calendlyApi}${path}`, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
}

type CalendarConnection = { calendly_user: string; signing_key: string; subscription_uri: string | null };

export async function connectAssessmentCalendar(assessment: LeadAssessment, token: string) {
  const callback = new URL(`/api/assessments/calendly/${assessment.id}`, settings.appUrl);
  if (callback.protocol !== "https:") throw new UserError("Set NEXT_PUBLIC_APP_URL to your HTTPS BundleKit domain before connecting Calendly.");

  const profileResponse = await calendlyRequest(token, "/users/me");
  if (!profileResponse.ok) throw new UserError("Calendly could not verify the token. Check its account and user read access.");
  const profile = z.object({ resource: z.object({ uri: calendlyUser, current_organization: organization }) }).parse(await profileResponse.json()).resource;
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

  const response = await calendlyRequest(token, "/webhook_subscriptions", {
    url: callback.href, events: ["invitee.created", "invitee.canceled"], organization: profile.current_organization,
    user: profile.uri, scope: "user", signing_key: saved.signing_key,
  });

  let subscriptionUri: string | undefined;
  if (response.ok) {
    subscriptionUri = z.object({ resource: z.object({ uri: subscription }) }).parse(await response.json()).resource.uri;
  } else if (response.status === 409 || response.status === 422) {
    const search = new URLSearchParams({ organization: profile.current_organization, user: profile.uri, scope: "user", count: "100" });
    const existing = await calendlyRequest(token, `/webhook_subscriptions?${search}`);
    if (existing.ok) {
      const { collection } = z.object({ collection: z.array(z.object({ uri: subscription, callback_url: z.string(), state: z.string() })) })
        .parse(await existing.json());
      subscriptionUri = collection.find((item) => item.callback_url === callback.href && item.state === "active")?.uri;
    }
  }
  if (!subscriptionUri) {
    if (response.status === 403) throw new UserError("Calendly denied access to booking events. Check the token's scheduled event and webhook permissions.");
    throw new UserError("Calendly could not set up booking tracking. Check the token permissions and try again.");
  }
  assessmentData(await calendars.update({ subscription_uri: subscriptionUri }).eq("assessment_id", assessment.id));
}
