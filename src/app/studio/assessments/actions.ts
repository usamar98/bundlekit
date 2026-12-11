"use server";

import { revalidatePath } from "next/cache";
import { assessmentSettingsSchema } from "@/lib/qualification";
import { uuid } from "@/lib/schemas";
import { perform } from "@/server/action-result";
import { assessmentData, getLeadAssessment } from "@/server/assessments";
import { mutationAccount } from "@/server/auth";
import { connectAssessmentCalendar } from "@/server/assessment-calendar";
import { db, rpc, UserError } from "@/server/db";
import { z } from "zod";

const listPath = "/studio/assessments";

export async function createLeadAssessment(form: FormData) {
  return perform(async () => {
    const { user } = await mutationAccount();
    const draft = assessmentSettingsSchema.parse(Object.fromEntries(form));
    const result = assessmentData(await db().from("lead_assessments").insert({ user_id: user.id, draft }).select("id").single<{ id: string }>());
    if (!result) throw new Error("Assessment creation did not return an ID.");
    revalidatePath(listPath);
    return result.id;
  });
}

export async function saveLeadAssessment(id: string, form: FormData) {
  return perform(async () => {
    const { user } = await mutationAccount();
    const assessment = uuid.parse(id);
    const draft = assessmentSettingsSchema.parse(Object.fromEntries(form));
    const updated = assessmentData(await db().from("lead_assessments").update({ draft, updated_at: new Date().toISOString() })
      .eq("id", assessment).eq("user_id", user.id).select("id").maybeSingle());
    if (!updated) throw new UserError("Assessment not found.");
    revalidatePath(listPath);
    revalidatePath(`${listPath}/${assessment}`);
    return null;
  });
}

export async function setAssessmentPublished(id: string, publish: boolean) {
  return perform(async () => {
    const { user } = await mutationAccount();
    const assessment = uuid.parse(id);
    if (!await rpc<boolean>("bk_publish_assessment", { p_assessment: assessment, p_user: user.id, p_publish: publish === true })) {
      throw new UserError("Assessment not found.");
    }
    revalidatePath(listPath);
    revalidatePath(`${listPath}/${assessment}`);
    revalidatePath(`/assessment/${assessment}`);
    return null;
  });
}

export async function connectCalendly(id: string, form: FormData) {
  return perform(async () => {
    const { client, user } = await mutationAccount();
    const assessment = await getLeadAssessment(client, uuid.parse(id), user.id);
    if (!assessment) throw new UserError("Assessment not found.");
    if (!assessment.draft.bookingUrl) throw new UserError("Save your Calendly event link in the draft first.");
    const token = z.string().trim().min(10, "Enter a Calendly personal access token.").max(1200).parse(form.get("token"));
    await connectAssessmentCalendar(assessment, token);
    revalidatePath(`${listPath}/${assessment.id}`);
    return null;
  });
}
