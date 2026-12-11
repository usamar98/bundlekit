"use server";

import { revalidatePath } from "next/cache";
import { assessmentSettingsSchema } from "@/lib/qualification";
import { uuid } from "@/lib/schemas";
import { perform } from "@/server/action-result";
import { assessmentData, getLeadAssessment, type LeadAssessment } from "@/server/assessments";
import { mutationAccount } from "@/server/auth";
import { connectAssessmentCalendar } from "@/server/assessment-calendar";
import { disconnectCalendlyAccount, findCalendlyEvent, syncCalendlyAccount } from "@/server/calendly-connections";
import { calendlyOAuthConfig, calendlySettingsPath } from "@/server/calendly-oauth";
import { db, rpc, UserError } from "@/server/db";
import { z } from "zod";

const listPath = "/studio/assessments";

async function draftValues(user: string, form: FormData, previous?: LeadAssessment) {
  const values = Object.fromEntries(form);
  const selection = z.string().max(280).parse(values.calendlyEvent ?? "");
  if (selection) {
    const chosen = await findCalendlyEvent(user, selection);
    if (chosen) return {
      draft: assessmentSettingsSchema.parse({ ...values, bookingUrl: chosen.event.url }),
      draft_calendar_connection_id: chosen.id, draft_calendar_event_uri: chosen.event.uri,
    };
    if (previous?.draft_calendar_connection_id && previous.draft_calendar_event_uri
      && selection === `${previous.draft_calendar_connection_id}|${previous.draft_calendar_event_uri}`) return {
      draft: assessmentSettingsSchema.parse({ ...values, bookingUrl: previous.draft.bookingUrl }),
      draft_calendar_connection_id: previous.draft_calendar_connection_id, draft_calendar_event_uri: previous.draft_calendar_event_uri,
    };
    throw new UserError("This Calendly event is unavailable. Refresh the connected account's events and choose again.");
  }
  return {
    draft: assessmentSettingsSchema.parse(values),
    ...(previous?.draft_calendar_connection_id !== undefined && { draft_calendar_connection_id: null, draft_calendar_event_uri: null }),
  };
}

export async function createLeadAssessment(form: FormData) {
  return perform(async () => {
    const { user } = await mutationAccount();
    const values = await draftValues(user.id, form);
    const result = assessmentData(await db().from("lead_assessments").insert({ user_id: user.id, ...values }).select("id").single<{ id: string }>());
    if (!result) throw new Error("Assessment creation did not return an ID.");
    revalidatePath(listPath);
    return result.id;
  });
}

export async function saveLeadAssessment(id: string, form: FormData) {
  return perform(async () => {
    const { client, user } = await mutationAccount();
    const assessment = uuid.parse(id);
    const previous = await getLeadAssessment(client, assessment, user.id);
    if (!previous) throw new UserError("Assessment not found.");
    const values = await draftValues(user.id, form, previous);
    const updated = assessmentData(await db().from("lead_assessments").update({ ...values, updated_at: new Date().toISOString() })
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
    if (assessment.draft_calendar_connection_id) throw new UserError("Manage this calendar in your Calendly connections.");
    if (!assessment.draft.bookingUrl) throw new UserError("Save your Calendly event link in the draft first.");
    const token = z.string().trim().min(10, "Enter a Calendly personal access token.").max(1200).parse(form.get("token"));
    await connectAssessmentCalendar(assessment, token);
    revalidatePath(`${listPath}/${assessment.id}`);
    return null;
  });
}

export async function refreshCalendlyEvents(id: string) {
  return perform(async () => {
    const { user } = await mutationAccount();
    const config = calendlyOAuthConfig();
    if (!config) throw new UserError("Calendly OAuth setup is required before refreshing events.");
    await syncCalendlyAccount(user.id, uuid.parse(id), config);
    revalidatePath(calendlySettingsPath);
    revalidatePath(listPath);
    return null;
  });
}

export async function disconnectCalendly(id: string) {
  return perform(async () => {
    const { user } = await mutationAccount();
    const revoked = await disconnectCalendlyAccount(user.id, uuid.parse(id), calendlyOAuthConfig());
    revalidatePath(calendlySettingsPath);
    revalidatePath(listPath);
    return revoked;
  });
}
