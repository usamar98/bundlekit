import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Mail } from "lucide-react";
import { LeadNoteEditor, LeadWorkflowEditor } from "@/components/lead-crm-editor";
import { LeadEmailComposer, RefreshLeadHistory } from "@/components/lead-email-composer";
import { StudioHeading } from "@/components/studio-shell";
import { Button } from "@/components/ui/button";
import { formatLeadCrmDate, leadCrmMigrationMessage, leadCrmPage, leadEmailStatusLabels,
  type LeadCrmContact, type LeadCrmHistory, type LeadCrmNote } from "@/lib/lead-crm";
import { assessmentQuestions, type AssessmentAnswers } from "@/lib/qualification";
import { uuid } from "@/lib/schemas";
import { isAssessmentMigrationMissing } from "@/server/assessments";
import { requireAccount } from "@/server/auth";
import { verifyData } from "@/server/db";
import { leadEmailConfig, leadEmailReplyTo } from "@/server/lead-email";

const historyPageSize = 20;

export default async function StudioLeadPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ history?: string; notes?: string }> }) {
  const [{ id }, query, { client, user }] = await Promise.all([params, searchParams, requireAccount()]);
  if (!uuid.safeParse(id).success) notFound();
  const page = leadCrmPage(query.history ?? query.notes, historyPageSize);
  const offset = (page - 1) * historyPageSize;
  const end = offset + historyPageSize;
  const [contactResult, historyResult] = await Promise.all([
    client.rpc("bk_crm_lead", { p_lead: id }).maybeSingle(),
    client.rpc("bk_crm_lead_history", { p_lead: id }).order("created_at", { ascending: false }).order("id", { ascending: false }).range(offset, end),
  ]);
  const back = <Link className="back-link" href="/studio/leads"><ArrowLeft size={16} />All leads</Link>;
  if (isAssessmentMigrationMissing(contactResult.error)) {
    return <div className="studio-content narrow">{back}<StudioHeading title="Lead" /><p className="notice">{leadCrmMigrationMessage}</p></div>;
  }
  const lead = verifyData(contactResult) as LeadCrmContact | null;
  if (!lead) notFound();
  const emailHistoryReady = !isAssessmentMigrationMissing(historyResult.error);
  let entries: LeadCrmHistory[];
  if (emailHistoryReady) entries = (verifyData(historyResult) ?? []) as LeadCrmHistory[];
  else {
    const notes = verifyData(await client.rpc("bk_crm_lead_notes", { p_lead: id })
      .order("created_at", { ascending: false }).order("id", { ascending: false }).range(offset, end)) as LeadCrmNote[] | null;
    entries = (notes ?? []).map((note) => ({ ...note, kind: "note" }));
  }
  const config = leadEmailConfig();
  const replyTo = leadEmailReplyTo(user);
  const canSend = lead.consent && emailHistoryReady && config && replyTo;
  const emailSetup = !emailHistoryReady ? "Apply the lead follow-up email migration to send email from BundleKit."
    : !config ? "Your BundleKit administrator needs to set up Resend to send email from this page."
      : "Confirm your BundleKit account email address to receive replies.";
  const { source, medium, campaign } = lead.attribution;
  const tracking = [source, medium, campaign].filter(Boolean).join(" · ");
  const email = `mailto:${encodeURIComponent(lead.email).replace("%40", "@")}?subject=${encodeURIComponent("Following up on your assessment")}`;
  const hasMore = entries.length > historyPageSize;

  return <div className="studio-content narrow">
    {back}
    <StudioHeading title={lead.name} description={`${lead.company} · ${lead.email}`} action={lead.consent && <Button asChild>
      {canSend ? <Link href={page === 1 ? "#send-email" : `/studio/leads/${id}#send-email`}><Mail size={17} />Compose email</Link>
        : <a href={email} title="Opens your email app"><Mail size={17} />Open email app</a>}
    </Button>} />
    <section className="studio-panel form-stack">
      <div className="studio-panel-header"><h2>Status and follow-up</h2></div>
      <LeadWorkflowEditor id={id} stage={lead.stage} followUp={lead.follow_up_on} />
      {lead.last_follow_up_at && <p className="assessment-help">Last completed follow-up · <time dateTime={lead.last_follow_up_at}>{formatLeadCrmDate(lead.last_follow_up_at)}</time></p>}
    </section>
    {canSend && page === 1 && <LeadEmailComposer lead={id} from={config.fromEmail} replyTo={replyTo} to={lead.email} />}
    {lead.consent && !canSend && <p className="notice">{emailSetup}</p>}
    <section className="studio-panel form-stack">
      <div className="studio-panel-header lead-history-heading"><h2>Lead history</h2>
        {emailHistoryReady && entries.some((entry) => entry.kind === "email") && <RefreshLeadHistory />}
      </div>
      {page === 1 && <LeadNoteEditor id={id} />}
      {entries.length > 0 && <ul className="lead-crm-history">
        {entries.slice(0, historyPageSize).map((entry) => <li key={`${entry.kind}:${entry.id}`}>
          <time className="assessment-help" dateTime={entry.created_at}>{formatLeadCrmDate(entry.created_at)}</time>
          {entry.kind === "note" ? <p>{entry.body}</p> : <details>
            <summary><strong>{entry.subject}</strong> <span className="state-pill" data-state={entry.status === "delivered" ? "complete" : "draft"}>
              {leadEmailStatusLabels[entry.status]}
            </span></summary>
            <p className="assessment-help">From {entry.from_email} · To {entry.to_email}</p>
            <p>{entry.body}</p>
          </details>}
          {entry.kind === "email" && entry.last_error && <p className="assessment-help">{entry.last_error}</p>}
        </li>)}
      </ul>}
      {(page > 1 || hasMore) && <nav className="assessment-controls" aria-label="Lead history pages">
        {page > 1 && <Button asChild variant="outline" size="small"><Link href={`/studio/leads/${id}?history=${page - 1}`}>Newer entries</Link></Button>}
        {hasMore && <Button asChild variant="outline" size="small"><Link href={`/studio/leads/${id}?history=${page + 1}`}>Older entries</Link></Button>}
      </nav>}
    </section>
    <section className="studio-panel form-stack">
      <div className="studio-panel-header"><h2>Latest assessment</h2>
        <p><Link className="back-link" href={`/studio/assessments/${lead.assessment_id}`}>{lead.assessment_title}</Link> · <time dateTime={lead.submitted_at}>{formatLeadCrmDate(lead.submitted_at)}</time></p>
      </div>
      <div className="assessment-badges">
        <span className="state-pill" data-state={lead.qualified ? "complete" : "draft"}>{lead.qualified ? "Qualified" : "Nurture"}</span>
        {lead.booked && <span className="state-pill" data-state="complete">Confirmed booking</span>}
        <span className="assessment-help">Score {lead.score}/100 · {lead.consent ? "Agreed to follow-up" : "Assessment only"}</span>
      </div>
      {tracking && <p className="assessment-help">Source · {tracking}</p>}
      <details className="assessment-lead">
        <summary>View answers</summary>
        <dl>{Object.entries(assessmentQuestions).map(([key, question]) => <div key={key}>
          <dt>{question.label}</dt><dd>{Object.entries(question.options).find(([answer]) => answer === lead.answers[key as keyof AssessmentAnswers])?.[1]}</dd>
        </div>)}</dl>
      </details>
    </section>
  </div>;
}
