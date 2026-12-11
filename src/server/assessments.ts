import type { SupabaseClient } from "@supabase/supabase-js";
import { assessmentSettingsSchema, type AssessmentAnswers, type AssessmentAttribution, type AssessmentSettings } from "@/lib/qualification";
import { db, UserError, verifyData } from "./db";

export type LeadAssessment = {
  id: string;
  user_id: string;
  draft: AssessmentSettings;
  published: AssessmentSettings | null;
  revision: string | null;
  updated_at: string;
  draft_calendar_connection_id?: string | null;
  draft_calendar_event_uri?: string | null;
  published_calendar_connection_id?: string | null;
};

export type AssessmentLead = {
  id: string;
  name: string;
  email: string;
  company: string;
  consent: boolean;
  answers: AssessmentAnswers;
  score: number;
  qualified: boolean;
  attribution: AssessmentAttribution;
  created_at: string;
  bookings: { status: "confirmed" | "cancelled"; starts_at: string | null }[];
};

export type AssessmentTotals = { leads: number; qualified: number; bookings: number };

export function isAssessmentMigrationMissing(error: { code?: string } | null) {
  return Boolean(error?.code && ["PGRST202", "PGRST205", "42P01", "42883"].includes(error.code));
}

export function assessmentData<T>(result: { data: T; error: { code?: string; message: string } | null }) {
  if (isAssessmentMigrationMissing(result.error)) throw new UserError("Apply the Lead Follow-Up Assessment migration in Supabase to use assessments.");
  return verifyData(result);
}

export async function getLeadAssessment(client: SupabaseClient, id: string, owner: string) {
  return assessmentData(await client.from("lead_assessments").select("*").eq("id", id).eq("user_id", owner).maybeSingle<LeadAssessment>());
}

export async function getPublishedAssessment(id: string) {
  const result = await db().from("lead_assessments").select("published, revision").eq("id", id)
    .maybeSingle<{ published: unknown; revision: string | null }>();
  if (isAssessmentMigrationMissing(result.error)) return null;
  const assessment = verifyData(result);
  if (!assessment?.revision) return null;
  const published = assessmentSettingsSchema.parse(assessment.published);
  return { published, revision: assessment.revision };
}

export async function getAssessmentCalendar(id: string) {
  return assessmentData(await db().from("lead_assessment_calendars").select("subscription_uri")
    .eq("assessment_id", id).maybeSingle<{ subscription_uri: string | null }>());
}
