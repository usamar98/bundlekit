import Link from "next/link";
import { AdminMigrationNotice, AdminWorkspaceNav } from "@/components/admin-workspace";
import { StudioHeading } from "@/components/studio-shell";
import { adminDate, adminMoney } from "@/lib/admin-presentation";
import { adminRead, requireAdministrator, type AdminMetrics } from "@/server/admin";

export default async function Admin() {
  const { user } = await requireAdministrator();
  const result = await adminRead<AdminMetrics>("bk_admin_metrics", { p_user: user.id });
  const stats = result.ready ? result.data : null;
  const total = stats ? stats.generated + stats.failed : 0;
  const metrics = stats ? [
    ["Registered users", stats.users], ["New users in 7 days", stats.new_users ?? "—"],
    ["Paying customers", stats.paying_customers], ["Verified net revenue", adminMoney(stats.revenue_cents)],
    ["Refunds", adminMoney(stats.refunded_cents)], ["Projects", stats.projects],
    ["Completed paid campaigns", stats.generated], ["Failed paid campaigns", stats.failed],
    ["Paid campaign success rate", total ? Math.round(100 * stats.generated / total) + "%" : "—"],
    ["Completed admin tests", stats.test_campaigns ?? "—"],
    ["Estimated AI spending", stats.estimated_usd === null ? "Unpriced" : "$" + Number(stats.estimated_usd).toFixed(4)],
    ["AI requests", stats.ai_calls], ["AI requests without pricing", stats.ai_unpriced],
  ] : [];
  return <div className="studio-content">
    <StudioHeading title="Administration" description="Monitor registrations, customer activity, Stripe revenue, and the generation queue." />
    <AdminWorkspaceNav area="overview" />
    {stats?.new_users === undefined && <AdminMigrationNotice />}
    {stats && <>
      <div className="studio-generators">{metrics.map(([label, value]) => <article key={label} className="studio-panel"><h2>{value}</h2><p>{label}</p></article>)}</div>
      {stats.active_jobs && <section className="studio-panel"><div className="studio-panel-header"><h2>Active generation queue</h2></div>
        {stats.active_jobs.length ? <div className="record-list">{stats.active_jobs.map((job) => <div className="record-row" key={job.id}>
          <span className="record-main"><strong>{job.kind} · {job.progress}</strong><small>{adminDate(job.updated_at)} · {job.id}</small></span>
          <span className="state-pill">{job.status}</span><Link className="admin-link" href={`/studio/admin/users/${job.user_id}`}>Account</Link>
        </div>)}</div> : <p>The queue is clear.</p>}
      </section>}
      <section className="studio-panel"><div className="studio-panel-header"><h2>Recent Stripe transactions</h2></div>
        {!stats.transactions.length ? <p>No Stripe transactions recorded.</p> : <div className="record-list">{stats.transactions.map((transaction) => <div key={transaction.id} className="record-row">
          <span className="record-main"><strong>{transaction.plan} · {adminMoney(transaction.amount)}</strong><small>{transaction.id}</small></span>
          {transaction.refunded_amount > 0 && <span>{adminMoney(transaction.refunded_amount)} refunded</span>}
          <span className="state-pill">{transaction.status.replaceAll("_", " ")}</span>
          {transaction.user_id && <Link className="admin-link" href={`/studio/admin/users/${transaction.user_id}`}>Account</Link>}
        </div>)}</div>}
      </section>
      <section className="studio-panel"><div className="studio-panel-header"><h2>Recent failed jobs</h2></div>
        {!stats.system_errors.length ? <p>No failed jobs recorded.</p> : <div className="record-list">{stats.system_errors.map((error) => <div key={error.id} className="record-row">
          <span className="record-main"><strong>{error.kind} · {error.attempts} attempts</strong><small>{error.id}</small></span>
          {error.user_id && <Link className="admin-link" href={`/studio/admin/users/${error.user_id}`}>Account</Link>}
        </div>)}</div>}
      </section>
    </>}
  </div>;
}
