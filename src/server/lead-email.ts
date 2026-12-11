import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { uuid } from "@/lib/schemas";
import { isAssessmentMigrationMissing } from "./assessments";
import { db, rpc, UserError, verifyData } from "./db";

const emailAddress = z.email().max(254);

export function leadEmailConfig() {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const fromEmail = emailAddress.safeParse(process.env.RESEND_FROM_EMAIL?.trim()).data;
  return apiKey && fromEmail && resendSigningKey() ? { apiKey, fromEmail } : null;
}

export function leadEmailReplyTo(user: { email?: string; email_confirmed_at?: string }) {
  return user.email_confirmed_at ? emailAddress.safeParse(user.email).data ?? null : null;
}

export function resendSigningKey(secret = process.env.RESEND_WEBHOOK_SECRET?.trim()) {
  if (!secret || !/^whsec_[A-Za-z0-9+/_-]+={0,2}$/.test(secret)) return null;
  const key = Buffer.from(secret.slice(6), "base64");
  return key.length >= 16 ? key : null;
}

export function verifyResendWebhook(body: string, headers: Headers, key: Buffer, now = Date.now()) {
  const id = headers.get("svix-id");
  const timestamp = headers.get("svix-timestamp");
  const signatures = headers.get("svix-signature");
  if (!id || !/^[\w-]{1,256}$/.test(id) || !timestamp || !/^\d{10}$/.test(timestamp) || !signatures || signatures.length > 2048) return false;
  if (Math.abs(now / 1000 - Number(timestamp)) > 300) return false;

  const expected = createHmac("sha256", key).update(`${id}.${timestamp}.${body}`, "utf8").digest();
  return signatures.split(/\s+/).some((signature) => {
    if (!/^v1,[A-Za-z0-9+/_-]{43}=?$/.test(signature)) return false;
    const supplied = Buffer.from(signature.slice(3), "base64");
    return supplied.length === expected.length && timingSafeEqual(supplied, expected);
  });
}

const eventStatuses = {
  "email.sent": "sent", "email.delivery_delayed": "delayed", "email.delivered": "delivered",
  "email.failed": "failed", "email.suppressed": "suppressed", "email.bounced": "bounced", "email.complained": "complained",
} as const;

const resendEvent = z.object({
  type: z.enum(Object.keys(eventStatuses) as (keyof typeof eventStatuses)[]),
  created_at: z.string().max(50).refine((value) => Number.isFinite(Date.parse(value))),
  data: z.object({ email_id: uuid, to: z.array(emailAddress).length(1),
    tags: z.object({ bundlekit_message: uuid.optional() }).nullish() }),
});

export async function recordResendEvent(value: unknown) {
  const event = resendEvent.safeParse(value);
  if (!event.success) return;
  const { type, created_at, data } = event.data;
  await rpc("bk_record_lead_email_event", { p_email: data.tags?.bundlekit_message ?? null,
    p_provider_email: data.email_id, p_recipient: data.to[0], p_status: eventStatuses[type], p_event_at: created_at });
}

export async function queueLeadEmail(message: { id: string; lead: string; user: string; from: string; replyTo: string; subject: string; body: string }) {
  const result = await db().rpc("bk_queue_lead_email", { p_lead: message.lead, p_user: message.user, p_email: message.id,
    p_from: message.from, p_reply_to: message.replyTo, p_subject: message.subject, p_body: message.body });
  if (isAssessmentMigrationMissing(result.error)) throw new UserError("Apply the lead follow-up email migration in Supabase to send email.");
  if (result.error?.code === "P0001") throw new UserError(result.error.message);
  if (!verifyData(result)) throw new UserError("This follow-up email could not be saved. Refresh the lead and try again.");
}

type QueuedEmail = { id: string; lease_id: string; attempts: number; from_email: string; to_email: string; reply_to_email: string; subject: string; body: string };
type SendResult = { accepted: true; providerId: string } | { accepted: false; retry: boolean; error: string };

export async function sendWithResend(email: QueuedEmail, apiKey: string): Promise<SendResult> {
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8_000),
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "Idempotency-Key": `bundlekit-lead-email/${email.id}` },
      body: JSON.stringify({ from: email.from_email, to: [email.to_email], reply_to: email.reply_to_email,
        subject: email.subject, text: email.body, tags: [{ name: "bundlekit_message", value: email.id }] }),
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      return { accepted: false, retry: [408, 409, 429].includes(response.status) || response.status >= 500,
        error: response.status === 401 || response.status === 403 ? "Resend rejected the API key or sender. Check the sending setup."
          : `Resend returned HTTP ${response.status}.` };
    }

    const receipt = z.object({ id: uuid }).safeParse(await response.json());
    if (receipt.success) return { accepted: true, providerId: receipt.data.id };
    return { accepted: false, retry: true, error: "Resend did not return a delivery reference." };
  } catch {
    return { accepted: false, retry: true, error: "The email service did not confirm the send." };
  }
}

export async function deliverLeadEmails(id: string | null = null) {
  const config = leadEmailConfig();
  if (!config) return;
  const client = db();
  const result = await client.rpc("bk_claim_lead_emails", { p_email: id });
  if (isAssessmentMigrationMissing(result.error)) return;
  const batch = (verifyData(result) ?? []) as QueuedEmail[];

  const updates = await Promise.allSettled(batch.map(async (email) => {
    const sent = await sendWithResend(email, config.apiKey);
    const retry = !sent.accepted && sent.retry && email.attempts < 4;
    verifyData(await client.from("lead_assessment_emails").update({
      status: sent.accepted ? "sent" : retry ? "queued" : "failed",
      lease_id: null,
      provider_email_id: sent.accepted ? sent.providerId : null,
      available_at: new Date(Date.now() + (retry ? email.attempts * 60_000 : 0)).toISOString(),
      last_error: sent.accepted ? null : sent.error,
    }).eq("id", email.id).eq("lease_id", email.lease_id));
  }));
  if (updates.some((update) => update.status === "rejected")) throw new Error("Could not save every email delivery result.");
}
