import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { StudioHeading } from "@/components/studio-shell";
import { Button } from "@/components/ui/button";
import { formatLeadCrmDate, leadCrmMigrationMessage, leadCrmPage, leadStageLabels, leadStages, type LeadCrmSummary } from "@/lib/lead-crm";
import { uuid } from "@/lib/schemas";
import { isAssessmentMigrationMissing } from "@/server/assessments";
import { requireAccount } from "@/server/auth";
import { verifyData } from "@/server/db";

const leadsPath = "/studio/leads";
const pageSize = 30;

export default async function StudioLeadsPage({ searchParams }: { searchParams: Promise<{ q?: string; stage?: string; followUp?: string; assessment?: string; page?: string }> }) {
  const [{ client }, params] = await Promise.all([requireAccount(), searchParams]);
  const search = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const stage = leadStages.find((value) => value === params.stage);
  const scheduled = params.followUp === "scheduled";
  const assessment = uuid.safeParse(params.assessment).data;
  const page = leadCrmPage(params.page, pageSize);
  const offset = (page - 1) * pageSize;
  const list = client.rpc("bk_crm_leads", { p_search: search, p_stage: stage ?? null, p_scheduled: scheduled, p_assessment: assessment ?? null })
    .select("id,name,company,assessment_title,qualified,booked,stage,follow_up_on");
  if (scheduled) list.order("follow_up_on");
  const result = await list.order("submitted_at", { ascending: false }).order("id").range(offset, offset + pageSize);
  const migrationRequired = isAssessmentMigrationMissing(result.error);
  const leads = migrationRequired ? [] : (verifyData(result) ?? []) as LeadCrmSummary[];
  const filtered = Boolean(search || stage || scheduled || assessment);
  const hasMore = leads.length > pageSize;
  const pageUrl = (number: number) => `${leadsPath}?${new URLSearchParams({ page: String(number),
    ...(search ? { q: search } : {}), ...(stage ? { stage } : {}), ...(scheduled ? { followUp: "scheduled" } : {}),
    ...(assessment ? { assessment } : {}),
  })}`;

  return <div className="studio-content">
    <StudioHeading title="Leads" description="Track assessment leads and see who needs a follow-up." />
    {migrationRequired ? <p className="notice">{leadCrmMigrationMessage}</p> : <>
      <form action={leadsPath} className="studio-panel form-stack lead-crm-filters">
        {assessment && <input type="hidden" name="assessment" value={assessment} />}
        <label>Search leads<input name="q" type="search" defaultValue={search} maxLength={100} placeholder="Name, email, or company" /></label>
        <label>Stage<select name="stage" defaultValue={stage ?? ""}>
          <option value="">All stages</option>{leadStages.map((value) => <option key={value} value={value}>{leadStageLabels[value]}</option>)}
        </select></label>
        <label>Follow-up<select name="followUp" defaultValue={scheduled ? "scheduled" : ""}>
          <option value="">All leads</option><option value="scheduled">Scheduled follow-ups</option>
        </select></label>
        <div className="assessment-controls">
          <Button type="submit" variant="outline">Apply filters</Button>
          {filtered && <Link href={leadsPath} className="back-link">Clear filters</Link>}
        </div>
      </form>
      {leads.length ? <div className="record-list">
        {leads.slice(0, pageSize).map((lead) => <Link key={lead.id} className="record-row" href={`${leadsPath}/${lead.id}`}>
          <span className="record-main"><strong>{lead.name}</strong><small>{lead.company} · {lead.assessment_title}</small></span>
          <span className="assessment-badges">
            <span className="state-pill" data-state={lead.stage === "won" ? "complete" : "draft"}>{leadStageLabels[lead.stage]}</span>
            {lead.qualified && <span className="state-pill" data-state="complete">Qualified</span>}
            {lead.booked && <span className="state-pill" data-state="complete">Confirmed booking</span>}
            {lead.follow_up_on && <time className="assessment-help" dateTime={lead.follow_up_on}>Follow-up · {formatLeadCrmDate(lead.follow_up_on)}</time>}
          </span>
          <ArrowRight size={16} aria-hidden />
        </Link>)}
      </div> : <div className="studio-panel form-stack">
        <p>{filtered || page > 1 ? "No leads match this view." : "Assessment leads will appear here when people submit a published assessment."}</p>
        {!filtered && page === 1 && <div><Button asChild variant="outline"><Link href="/studio/assessments">Open assessments</Link></Button></div>}
      </div>}
      {(page > 1 || hasMore) && <nav className="assessment-controls" aria-label="Lead pages">
        {page > 1 && <Button asChild variant="outline" size="small"><Link href={pageUrl(page - 1)}>Previous</Link></Button>}
        <span className="assessment-help">Page {page}</span>
        {hasMore && <Button asChild variant="outline" size="small"><Link href={pageUrl(page + 1)}>Next</Link></Button>}
      </nav>}
    </>}
  </div>;
}
