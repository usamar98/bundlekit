import type { AssessmentAnswers, AssessmentAttribution } from "./qualification";

export const leadStages = ["new", "contacted", "in_progress", "won", "lost"] as const;
export type LeadStage = (typeof leadStages)[number];
export const leadStageLabels: Record<LeadStage, string> = {
  new: "New", contacted: "Contacted", in_progress: "In progress", won: "Won", lost: "Lost",
};

export type LeadCrmSummary = {
  id: string;
  name: string;
  company: string;
  assessment_title: string;
  qualified: boolean;
  booked: boolean;
  stage: LeadStage;
  follow_up_on: string | null;
};

export type LeadCrmContact = LeadCrmSummary & {
  assessment_id: string;
  email: string;
  consent: boolean;
  score: number;
  attribution: AssessmentAttribution;
  answers: AssessmentAnswers;
  submitted_at: string;
  last_follow_up_at: string | null;
};

export type LeadCrmNote = { id: string; body: string; created_at: string };

export const leadCrmMigrationMessage = "Apply the internal lead CRM migration in Supabase to open the Leads workspace.";

const dateFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

export function formatLeadCrmDate(value: string) {
  return dateFormat.format(new Date(value));
}

export function leadCrmPage(value: unknown, pageSize: number) {
  const page = typeof value === "string" ? Number(value) : 1;
  return Number.isSafeInteger(page) && page > 0 && page * pageSize < 2_147_483_647 ? page : 1;
}
