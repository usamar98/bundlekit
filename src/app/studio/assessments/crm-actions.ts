"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { uuid } from "@/lib/schemas";
import { perform } from "@/server/action-result";
import { crmWebhookAddress, getAssessmentCrmDestination, postAssessmentCrmWebhook, setAssessmentCrmWebhook } from "@/server/assessment-crm";
import { getLeadAssessment } from "@/server/assessments";
import { mutationAccount } from "@/server/auth";
import { rpc, UserError } from "@/server/db";

export async function saveAssessmentCrmWebhook(id: string, form: FormData) {
  return perform(async () => {
    const { user } = await mutationAccount();
    const assessment = uuid.parse(id);
    const url = z.string().trim().max(800).parse(form.get("url"));
    const address = crmWebhookAddress(url);
    if (!address) throw new UserError("Paste the HTTPS Custom webhook URL from Make or the Catch Hook URL from Zapier.");
    const makeKey = z.string().trim().max(256).regex(/^[ -~]*$/, "Enter the Make API key as it appears in Make.").parse(form.get("makeApiKey") ?? "");
    if (makeKey && address.provider !== "make") throw new UserError("Use the Make API key field with Make webhooks.");
    await setAssessmentCrmWebhook(user.id, assessment, { ...address, make_api_key: makeKey || null });
    revalidatePath(`/studio/assessments/${assessment}`);
    return null;
  });
}

export async function disconnectAssessmentCrmWebhook(id: string) {
  return perform(async () => {
    const { user } = await mutationAccount();
    const assessment = uuid.parse(id);
    await setAssessmentCrmWebhook(user.id, assessment, null);
    revalidatePath(`/studio/assessments/${assessment}`);
    return null;
  });
}

export async function testAssessmentCrmWebhook(id: string) {
  return perform(async () => {
    const { client, user } = await mutationAccount();
    const assessmentId = uuid.parse(id);
    const [assessment, destination] = await Promise.all([
      getLeadAssessment(client, assessmentId, user.id),
      getAssessmentCrmDestination(user.id, assessmentId),
    ]);
    if (!assessment || !destination) throw new UserError("Save a webhook for this assessment first.");
    if (!await rpc<boolean>("bk_rate", { p_user: user.id, p_action: "assessment-crm-test", p_seconds: 60, p_limit: 5 })) {
      throw new UserError("Too many test deliveries. Try again in a minute.");
    }

    const lead = randomUUID();
    const settings = assessment.published ?? assessment.draft;
    const result = await postAssessmentCrmWebhook(destination, {
      event: "lead.qualified", event_id: lead, is_test: true, occurred_at: new Date().toISOString(),
      assessment: { id: assessment.id, title: settings.title, business: settings.business },
      lead: { id: lead, name: "Example Prospect", email: "prospect@example.invalid", company: "Example Company",
        score: 65, qualified: true, follow_up_consent: true, answers: {
          response: "hour", followUp: "occasional", owner: "assigned", tracking: "contact", volume: "from25", urgency: "month",
        } },
      attribution: { source: "bundlekit", medium: "webhook", campaign: "bundlekit-test" },
    });
    if (!result.accepted) throw new UserError(result.error);
    return null;
  });
}
