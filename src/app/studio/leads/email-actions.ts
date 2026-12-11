"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { uuid } from "@/lib/schemas";
import { perform } from "@/server/action-result";
import { mutationAccount } from "@/server/auth";
import { UserError } from "@/server/db";
import { deliverLeadEmails, leadEmailConfig, leadEmailReplyTo, queueLeadEmail } from "@/server/lead-email";

const emailDraft = z.object({
  subject: z.string().trim().min(1, "Enter a subject.").max(200).regex(/^[^\r\n]+$/, "Use one line for the subject."),
  body: z.string().trim().min(1, "Write a message before sending.").max(8000),
});

export async function sendLeadEmail(id: string, requestId: string, form: FormData) {
  return perform(async () => {
    const { user } = await mutationAccount();
    const lead = uuid.parse(id);
    const message = uuid.parse(requestId);
    const draft = emailDraft.parse(Object.fromEntries(form));
    const config = leadEmailConfig();
    if (!config) throw new UserError("Configure Resend email sending before sending a follow-up.");
    const replyTo = leadEmailReplyTo(user);
    if (!replyTo) throw new UserError("Confirm your BundleKit account email address to receive replies.");

    await queueLeadEmail({ id: message, lead, user: user.id, from: config.fromEmail, replyTo, ...draft });
    await deliverLeadEmails(message).catch((error: unknown) => {
      console.error("[lead-email] Send attempt interrupted", error instanceof Error ? error.name : "UnknownError");
    });
    revalidatePath(`/studio/leads/${lead}`);
    return null;
  });
}
