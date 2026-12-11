import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { AssessmentCalendarSetup, AssessmentEditor, AssessmentPublishing } from "@/components/assessment-studio";
import { AssessmentCrmSetup } from "@/components/assessment-crm";
import { StudioHeading } from "@/components/studio-shell";
import { Button } from "@/components/ui/button";
import { settings } from "@/lib/config";
import { assessmentQuestions, type AssessmentAnswers } from "@/lib/qualification";
import { uuid } from "@/lib/schemas";
import { assessmentData, getAssessmentCalendar, getLeadAssessment, type AssessmentLead, type AssessmentTotals } from "@/server/assessments";
import { getAssessmentCrmStatus } from "@/server/assessment-crm";
import { requireAccount } from "@/server/auth";
import { getCalendlyAccounts } from "@/server/calendly-connections";
import { calendlyOAuthConfig } from "@/server/calendly-oauth";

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
      <Link className="back-link" href={`/studio/leads/${lead.id}`}>Open lead in CRM</Link>
    </div>
  </details>;
}

export default async function StudioAssessmentPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, { client, user }] = await Promise.all([params, requireAccount()]);
  if (!uuid.safeParse(id).success) notFound();
  const assessment = await getLeadAssessment(client, id, user.id);
  if (!assessment) notFound();

  const [totalsResult, leadsResult, calendar, { accounts, migrationReady }, crm] = await Promise.all([
    client.rpc("bk_assessment_totals", { p_assessment: id }),
    client.from("lead_assessment_leads").select("id,name,email,company,consent,answers,score,qualified,attribution,created_at,bookings:lead_assessment_bookings(status,starts_at)")
      .eq("assessment_id", id).eq("user_id", user.id).order("created_at", { ascending: false }).limit(50).returns<AssessmentLead[]>(),
    getAssessmentCalendar(id),
    getCalendlyAccounts(user.id),
    getAssessmentCrmStatus(user.id, id),
  ]);
  const totals = assessmentData(totalsResult) as AssessmentTotals | null;
  const leads = assessmentData(leadsResult) ?? [];
  const publicUrl = new URL(`/assessment/${id}`, settings.appUrl).href;
  const connectionId = assessment.published ? assessment.published_calendar_connection_id : assessment.draft_calendar_connection_id;
  const account = accounts.find((account) => account.id === connectionId && account.tracking);
  let sharedStatus = null;
  if (connectionId) {
    if (!account) sharedStatus = "Booking tracking is paused. Reconnect the Calendly account or choose another event and publish it.";
    else if (assessment.published) sharedStatus = `Bookings and cancellations are tracked through ${account.name}.`;
    else sharedStatus = `Publish this assessment to track bookings through ${account.name}.`;
  }

  return <div className="studio-content">
    <Link className="back-link" href="/studio/assessments"><ArrowLeft size={16} /> All assessments</Link>
    <StudioHeading title={assessment.draft.title} description={assessment.draft.business}
      action={<div className="assessment-controls">
        <Button asChild variant="outline" size="small"><Link href={`/studio/leads?assessment=${id}`}>View leads</Link></Button>
        <Button asChild variant="outline" size="small"><Link href={`/studio/assessments/report?assessment=${id}`}>Campaign report</Link></Button>
      </div>} />
    <div className="assessment-metrics" aria-label="Assessment results">
      {[{ label: "Captured leads", value: totals?.leads ?? 0 }, { label: "Qualified leads", value: totals?.qualified ?? 0 },
        { label: "Confirmed bookings", value: totals?.bookings ?? 0 }].map(({ label, value }) => <div className="studio-panel" key={label}>
        <span>{label}</span><strong>{value}</strong>
      </div>)}
    </div>
    <AssessmentPublishing assessment={assessment} publicUrl={publicUrl} />
    <section className="studio-panel">
      <div className="studio-panel-header"><h2>Assessment draft</h2></div>
      <AssessmentEditor assessment={assessment} accounts={accounts} />
    </section>
    <AssessmentCalendarSetup id={id} connected={Boolean(calendar?.subscription_uri)} hasBookingLink={Boolean(assessment.draft.bookingUrl)}
      showConnections={migrationReady && Boolean(calendlyOAuthConfig())} sharedStatus={sharedStatus} />
    <AssessmentCrmSetup id={id} {...crm} />
    <section className="studio-panel">
      <div className="studio-panel-header"><h2>Recent submissions</h2></div>
      {leads.length ? <div className="assessment-lead-list">{leads.map((lead) => <LeadDetails key={lead.id} lead={lead} />)}</div> : <p className="notice">Share your published assessment to collect leads.</p>}
    </section>
  </div>;
}
