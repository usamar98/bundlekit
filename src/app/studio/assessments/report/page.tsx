import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { StudioHeading } from "@/components/studio-shell";
import { Button } from "@/components/ui/button";
import { uuid } from "@/lib/schemas";
import { isAssessmentMigrationMissing } from "@/server/assessments";
import { requireAccount } from "@/server/auth";
import { verifyData } from "@/server/db";

type CampaignRow = {
  assessment_id: string;
  assessment_title: string;
  campaign: string;
  leads: number;
  qualified: number;
  bookings: number;
};

const reportPath = "/studio/assessments/report";
const pageSize = 30;
const count = new Intl.NumberFormat("en-US");

export default async function AssessmentReportPage({ searchParams }: { searchParams: Promise<{ assessment?: string; page?: string }> }) {
  const [{ client }, params] = await Promise.all([requireAccount(), searchParams]);
  const assessment = uuid.safeParse(params.assessment).data;
  const requestedPage = Number(params.page);
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 && requestedPage * pageSize < 2_147_483_647 ? requestedPage : 1;
  const offset = (page - 1) * pageSize;
  const result = await client.rpc("bk_assessment_campaign_report", { p_assessment: assessment ?? null })
    .order("assessment_title").order("assessment_id").order("campaign").range(offset, offset + pageSize);
  const migrationMissing = isAssessmentMigrationMissing(result.error);
  const rows = migrationMissing ? [] : (verifyData(result) ?? []) as CampaignRow[];
  const hasMore = rows.length > pageSize;
  const pageUrl = (number: number) => `${reportPath}?${new URLSearchParams({ page: String(number), ...(assessment ? { assessment } : {}) })}`;

  return <div className="studio-content">
    <Link className="back-link" href={assessment ? `/studio/assessments/${assessment}` : "/studio/assessments"}>
      <ArrowLeft size={16} />{assessment ? "Back to assessment" : "All assessments"}
    </Link>
    <StudioHeading title="Lead-to-booking report" description="See which campaigns bring in leads, qualified leads, and confirmed bookings."
      action={assessment && <Button asChild variant="outline" size="small"><Link href={reportPath}>All assessments</Link></Button>} />
    {migrationMissing ? <p className="notice">Apply the CRM handoff and campaign report migration in Supabase to enable reports.</p> : <section className="studio-panel form-stack">
      {rows.length > 0 ? <div className="assessment-report-scroll" tabIndex={0} role="region" aria-label="Lead-to-booking results by campaign">
        <table className="assessment-report-table">
          <thead><tr><th scope="col">Campaign</th><th scope="col">Assessment</th><th scope="col">Leads</th>
            <th scope="col">Qualified leads</th><th scope="col">Confirmed bookings</th></tr></thead>
          <tbody>{rows.slice(0, pageSize).map((row) => <tr key={`${row.assessment_id}:${row.campaign}`}>
            <th scope="row">{row.campaign || "No campaign tag"}</th>
            <td><Link href={`/studio/assessments/${row.assessment_id}`}>{row.assessment_title}</Link></td>
            <td>{count.format(row.leads)}</td><td>{count.format(row.qualified)}</td><td>{count.format(row.bookings)}</td>
          </tr>)}</tbody>
        </table>
      </div> : <p className="notice">{page > 1 ? "There are no results on this page." : "Share a published assessment to start collecting results."}</p>}
      <p className="assessment-help">Add <code>utm_campaign</code> to shared assessment links. Each email counts once per assessment and campaign using its latest qualification. Bookings count active confirmed appointments.</p>
      {(page > 1 || hasMore) && <nav className="assessment-controls" aria-label="Report pages">
        {page > 1 && <Button asChild variant="outline" size="small"><Link href={pageUrl(page - 1)}>Previous</Link></Button>}
        <span className="assessment-help">Page {page}</span>
        {hasMore && <Button asChild variant="outline" size="small"><Link href={pageUrl(page + 1)}>Next</Link></Button>}
      </nav>}
    </section>}
  </div>;
}
