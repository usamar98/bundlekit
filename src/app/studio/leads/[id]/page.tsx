import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Mail } from "lucide-react";
import { LeadNoteEditor, LeadWorkflowEditor } from "@/components/lead-crm-editor";
import { StudioHeading } from "@/components/studio-shell";
import { Button } from "@/components/ui/button";
import { formatLeadCrmDate, leadCrmMigrationMessage, leadCrmPage, type LeadCrmContact, type LeadCrmNote } from "@/lib/lead-crm";
import { assessmentQuestions, type AssessmentAnswers } from "@/lib/qualification";
import { uuid } from "@/lib/schemas";
import { isAssessmentMigrationMissing } from "@/server/assessments";
import { requireAccount } from "@/server/auth";
import { verifyData } from "@/server/db";

const notePageSize = 20;

export default async function StudioLeadPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ notes?: string }> }) {
  const [{ id }, { notes }, { client }] = await Promise.all([params, searchParams, requireAccount()]);
  if (!uuid.safeParse(id).success) notFound();
  const page = leadCrmPage(notes, notePageSize);
  const offset = (page - 1) * notePageSize;
  const [contactResult, notesResult] = await Promise.all([
    client.rpc("bk_crm_lead", { p_lead: id }).maybeSingle(),
    client.rpc("bk_crm_lead_notes", { p_lead: id }).order("created_at", { ascending: false }).order("id", { ascending: false }).range(offset, offset + notePageSize),
  ]);
  const back = <Link className="back-link" href="/studio/leads"><ArrowLeft size={16} />All leads</Link>;
  if (isAssessmentMigrationMissing(contactResult.error) || isAssessmentMigrationMissing(notesResult.error)) {
    return <div className="studio-content narrow">{back}<StudioHeading title="Lead" /><p className="notice">{leadCrmMigrationMessage}</p></div>;
  }
  const lead = verifyData(contactResult) as LeadCrmContact | null;
  if (!lead) notFound();
  const entries = (verifyData(notesResult) ?? []) as LeadCrmNote[];
  const { source, medium, campaign } = lead.attribution;
  const tracking = [source, medium, campaign].filter(Boolean).join(" · ");
  const email = `mailto:${encodeURIComponent(lead.email).replace("%40", "@")}?subject=${encodeURIComponent("Following up on your assessment")}`;
  const hasMore = entries.length > notePageSize;

  return <div className="studio-content narrow">
    {back}
    <StudioHeading title={lead.name} description={`${lead.company} · ${lead.email}`} action={lead.consent && <Button asChild>
      <a href={email} title="Opens your email app"><Mail size={17} />Email lead</a>
    </Button>} />
    <section className="studio-panel form-stack">
      <div className="studio-panel-header"><h2>Status and follow-up</h2></div>
      <LeadWorkflowEditor id={id} stage={lead.stage} followUp={lead.follow_up_on} />
      {lead.last_follow_up_at && <p className="assessment-help">Last completed follow-up · <time dateTime={lead.last_follow_up_at}>{formatLeadCrmDate(lead.last_follow_up_at)}</time></p>}
    </section>
    <section className="studio-panel form-stack">
      <div className="studio-panel-header"><h2>Notes</h2></div>
      {page === 1 && <LeadNoteEditor id={id} />}
      {entries.length > 0 && <ul className="lead-crm-notes">
        {entries.slice(0, notePageSize).map((note) => <li key={note.id}>
          <time className="assessment-help" dateTime={note.created_at}>{formatLeadCrmDate(note.created_at)}</time><p>{note.body}</p>
        </li>)}
      </ul>}
      {(page > 1 || hasMore) && <nav className="assessment-controls" aria-label="Note pages">
        {page > 1 && <Button asChild variant="outline" size="small"><Link href={`/studio/leads/${id}?notes=${page - 1}`}>Newer notes</Link></Button>}
        {hasMore && <Button asChild variant="outline" size="small"><Link href={`/studio/leads/${id}?notes=${page + 1}`}>Older notes</Link></Button>}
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
