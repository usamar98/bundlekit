"use server";

import { after } from "next/server";
import { assessmentAttributionSchema, leadCaptureSchema, scoreAssessment, type AssessmentAttribution, type AssessmentResult } from "@/lib/qualification";
import { uuid } from "@/lib/schemas";
import { perform, type Result } from "@/server/action-result";
import { getPublishedAssessment } from "@/server/assessments";
import { assessmentBookingLink } from "@/server/assessment-calendar";
import { deliverAssessmentCrmLeads } from "@/server/assessment-crm";
import { rpc, UserError } from "@/server/db";

export async function submitLeadAssessment(id: string, version: string, attempt: string, source: AssessmentAttribution,
  form: FormData): Promise<Result<AssessmentResult>> {
  return perform(async () => {
    if (form.get("website") !== "") throw new UserError("The assessment could not be submitted. Reload the page and try again.");
    const assessmentId = uuid.parse(id);
    const published = await getPublishedAssessment(assessmentId);
    if (!published || published.revision !== uuid.parse(version)) {
      throw new UserError("This assessment was updated. Reload the page to continue.");
    }
    const input = leadCaptureSchema.parse({
      name: form.get("name"), email: String(form.get("email") ?? "").trim(), company: form.get("company"),
      consent: form.get("consent") === "on", answers: Object.fromEntries(form),
    });
    const result = scoreAssessment(input.answers, published.published.minLeadVolume);
    const lead = await rpc<string | null>("bk_capture_assessment_lead", {
      p_assessment: assessmentId, p_revision: published.revision, p_attempt: uuid.parse(attempt),
      p_name: input.name, p_email: input.email, p_company: input.company, p_consent: input.consent, p_answers: input.answers,
      p_score: result.score, p_qualified: result.qualified, p_attribution: assessmentAttributionSchema.parse(source),
    });
    if (!lead) throw new UserError("This assessment was updated. Reload the page to continue.");
    if (result.qualified && input.consent) after(() => deliverAssessmentCrmLeads(lead));
    return {
      score: result.score,
      recommendations: result.recommendations,
      bookingUrl: result.qualified && published.published.bookingUrl ? assessmentBookingLink(published.published.bookingUrl, lead) : null,
    };
  });
}
