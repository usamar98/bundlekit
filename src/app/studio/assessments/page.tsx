import Link from "next/link";
import { ArrowRight, ClipboardCheck } from "lucide-react";
import { AssessmentEditor, CalendlySettingsLink } from "@/components/assessment-studio";
import { StudioHeading } from "@/components/studio-shell";
import { isAssessmentMigrationMissing, type LeadAssessment } from "@/server/assessments";
import { requireAccount } from "@/server/auth";
import { getCalendlyAccounts } from "@/server/calendly-connections";
import { verifyData } from "@/server/db";

export default async function AssessmentsPage() {
  const { client, user } = await requireAccount();
  const [result, { accounts }] = await Promise.all([
    client.from("lead_assessments").select("*").eq("user_id", user.id)
      .order("updated_at", { ascending: false }).limit(100).returns<LeadAssessment[]>(),
    getCalendlyAccounts(user.id),
  ]);
  const migrationMissing = isAssessmentMigrationMissing(result.error);
  const assessments = migrationMissing ? [] : verifyData(result) ?? [];

  return <div className="studio-content">
    <StudioHeading title="Assessments" description="Qualify new leads with a Lead Follow-Up Assessment and track the appointments they book."
      action={<CalendlySettingsLink />} />
    {migrationMissing ? <p className="notice" role="status">Apply the Lead Follow-Up Assessment migration in Supabase to enable assessments.</p> : <>
      {assessments.length > 0 && <div className="record-list">
        {assessments.map((assessment) => <Link key={assessment.id} className="record-row" href={`/studio/assessments/${assessment.id}`}>
          <span className="feature-icon"><ClipboardCheck size={18} /></span>
          <span className="record-main"><strong>{assessment.draft.title}</strong><small>{assessment.draft.business}</small></span>
          <span className="state-pill" data-state={assessment.published ? "complete" : "draft"}>{assessment.published ? "Published" : "Draft"}</span>
          <ArrowRight size={16} />
        </Link>)}
      </div>}
      <section className="studio-panel">
        <div className="studio-panel-header"><h2>Create a Lead Follow-Up Assessment</h2></div>
        <AssessmentEditor accounts={accounts} />
      </section>
    </>}
  </div>;
}
