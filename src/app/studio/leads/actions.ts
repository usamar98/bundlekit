"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { leadCrmMigrationMessage, leadStages } from "@/lib/lead-crm";
import { uuid } from "@/lib/schemas";
import { perform } from "@/server/action-result";
import { isAssessmentMigrationMissing } from "@/server/assessments";
import { mutationAccount } from "@/server/auth";
import { db, UserError, verifyData } from "@/server/db";

const calendarDate = z.iso.date().refine((value) => !value.startsWith("0000"), "Choose a valid follow-up date.");

async function changeLead(id: string, operation: string, fields: Record<string, unknown>, errorMessage = "Lead unavailable.") {
  const { user } = await mutationAccount();
  const lead = uuid.parse(id);
  const result = await db().rpc(operation, { p_lead: lead, p_user: user.id, ...fields });
  if (isAssessmentMigrationMissing(result.error)) throw new UserError(leadCrmMigrationMessage);
  if (!verifyData(result)) throw new UserError(errorMessage);
  revalidatePath("/studio/leads");
  revalidatePath(`/studio/leads/${lead}`);
  return null;
}

export async function saveLeadWorkflow(id: string, form: FormData) {
  return perform(async () => {
    const stage = z.enum(leadStages).parse(form.get("stage"));
    const date = form.get("followUp");
    return changeLead(id, "bk_update_crm_lead", { p_stage: stage, p_follow_up_on: date === "" ? null : calendarDate.parse(date) });
  });
}

export async function completeLeadFollowUp(id: string, date: string) {
  return perform(() => changeLead(id, "bk_complete_crm_follow_up", { p_follow_up_on: calendarDate.parse(date) },
    "This follow-up changed. Refresh the lead to see the latest date."));
}

export async function addLeadNote(id: string, note: string, body: string) {
  return perform(() => changeLead(id, "bk_add_crm_lead_note", { p_note: uuid.parse(note),
    p_body: z.string().trim().min(1, "Write a note before saving.").max(2000).parse(body) }));
}
