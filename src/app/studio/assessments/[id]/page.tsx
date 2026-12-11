import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { AssessmentCalendarSetup, AssessmentEditor, AssessmentPublishing } from "@/components/assessment-studio";
import { StudioHeading } from "@/components/studio-shell";
import { settings } from "@/lib/config";
import { assessmentQuestions, type AssessmentAnswers } from "@/lib/qualification";
import { uuid } from "@/lib/schemas";
import { assessmentData, getAssessmentCalendar, getLeadAssessment, type AssessmentLead, type AssessmentTotals } from "@/server/assessments";
import { requireAccount } from "@/server/auth";

function LeadDetails({ lead }: { lead: AssessmentLead }) {
  const booked = lead.bookings?.some(({ status }) => status === "confirmed");
  const { source, medium, campaign } = lead.attribution;
  return <details className="assessment-lead">
    <summary>
      <span className="record-main"><strong>{lead.name}</strong><small>{lead.company} · {lead.email}</small></span>
      <span className="assessment-badges">
        <span className="state-pill" data-state={lead.qualified ? "complete" : "draft"}>{lead.qualified ? "Qualified" : "Nurture"}</span>
        {booked && <span className="state-pill" data-state="complete">Confirmed booking</span>}
        <span className="assessment-lead-score">{lead.score}/100</span>
      </span>
    </summary>
    <div>
      <p>{lead.consent ? "Agreed to assessment follow-up" : "Assessment only"} · {new Date(lead.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })}</p>
      {source || medium || campaign ? <p>Source {[source, medium, campaign].filter(Boolean).join(" · ")}</p> : null}
      <dl>{Object.entries(assessmentQuestions).map(([key, question]) => <div key={key}>
        <dt>{question.label}</dt><dd>{Object.entries(question.options).find(([answer]) => answer === lead.answers[key as keyof AssessmentAnswers])?.[1]}</dd>
      </div>)}</dl>
    </div>
  </details>;
}

export default async function StudioAssessmentPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, { client, user }] = await Promise.all([params, requireAccount()]);
  if (!uuid.safeParse(id).success) notFound();
  const assessment = await getLeadAssessment(client, id, user.id);
  if (!assessment) notFound();

  const [totalsResult, leadsResult, calendar] = await Promise.all([
    client.rpc("bk_assessment_totals", { p_assessment: id }),
    client.from("lead_assessment_leads").select("id,name,email,company,consent,answers,score,qualified,attribution,created_at,bookings:lead_assessment_bookings(status,starts_at)")
      .eq("assessment_id", id).eq("user_id", user.id).order("created_at", { ascending: false }).limit(50).returns<AssessmentLead[]>(),
    getAssessmentCalendar(id),
  ]);
  const totals = assessmentData(totalsResult) as AssessmentTotals | null;
  const leads = assessmentData(leadsResult) ?? [];
  const publicUrl = new URL(`/assessment/${id}`, settings.appUrl).href;

  return <div className="studio-content">
    <Link className="back-link" href="/studio/assessments"><ArrowLeft size={16} /> All assessments</Link>
    <StudioHeading title={assessment.draft.title} description={assessment.draft.business} />
    <div className="assessment-metrics" aria-label="Assessment results">
      {[{ label: "Captured leads", value: totals?.leads ?? 0 }, { label: "Qualified leads", value: totals?.qualified ?? 0 },
        { label: "Confirmed bookings", value: totals?.bookings ?? 0 }].map(({ label, value }) => <div className="studio-panel" key={label}>
        <span>{label}</span><strong>{value}</strong>
      </div>)}
    </div>
    <AssessmentPublishing assessment={assessment} publicUrl={publicUrl} />
    <section className="studio-panel">
      <div className="studio-panel-header"><h2>Assessment draft</h2></div>
      <AssessmentEditor assessment={assessment} />
    </section>
    <AssessmentCalendarSetup id={id} connected={Boolean(calendar?.subscription_uri)} hasBookingLink={Boolean(assessment.draft.bookingUrl)} />
    <section className="studio-panel">
      <div className="studio-panel-header"><h2>Recent submissions</h2></div>
      {leads.length ? <div className="assessment-lead-list">{leads.map((lead) => <LeadDetails key={lead.id} lead={lead} />)}</div> : <p className="notice">Share your published assessment to collect leads.</p>}
    </section>
  </div>;
}
