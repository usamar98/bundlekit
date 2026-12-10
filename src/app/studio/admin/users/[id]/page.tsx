import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { AdminMigrationNotice, AdminWorkspaceNav } from "@/components/admin-workspace";
import { StudioHeading } from "@/components/studio-shell";
import { adminDate, adminMoney, adminUserStatus } from "@/lib/admin-presentation";
import { uuid } from "@/lib/schemas";
import { adminRead, requireAdministrator, type AdminUserDetails } from "@/server/admin";

export default async function AdminUser({ params }: { params: Promise<{ id: string }> }) {
  const [{ user }, { id }] = await Promise.all([requireAdministrator(), params]);
  if (!uuid.safeParse(id).success) notFound();
  const result = await adminRead<AdminUserDetails | null>("bk_admin_user_details", { p_admin: user.id, p_subject: id });
  if (!result.ready) return <div className="studio-content"><StudioHeading title="User details" /><AdminWorkspaceNav area="users" /><AdminMigrationNotice /></div>;
  if (!result.data) notFound();
  const { account, projects, orders, credit_activity, jobs } = result.data;
  const accountFields = [
    ["Account ID", account.id], ["Status", adminUserStatus(account)], ["Role", account.administrator ? "Administrator" : "Customer"],
    ["Sign-in method", account.provider || "—"], ["Joined", adminDate(account.created_at)], ["Last sign-in", adminDate(account.last_sign_in_at)],
    ["Email confirmed", adminDate(account.email_confirmed_at)], ["Suspended until", adminDate(account.banned_until)],
  ];
  const activity = [
    ["Available credits", account.credits], ["Projects", result.data.project_count], ["Brand kits", result.data.brand_count],
    ["Exports on file", result.data.download_count], ["AI requests", result.data.ai_calls],
  ];
  return <div className="studio-content">
    <p className="breadcrumb"><Link href="/studio/admin/users"><ArrowLeft size={15} /> Back to users</Link></p>
    <StudioHeading title={account.email || "User details"} description="Account, campaign, and billing activity." />
    <AdminWorkspaceNav area="users" />
    <div className="studio-generators">{activity.map(([label, value]) => <article className="studio-panel" key={label}><h2>{value}</h2><p>{label}</p></article>)}</div>
    <section className="studio-panel"><div className="studio-panel-header"><h2>Account</h2></div>
      <dl className="admin-account-grid">{accountFields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    </section>
    <section className="studio-panel"><div className="studio-panel-header"><h2>Recent projects</h2></div>
      {projects.length ? <div className="record-list">{projects.map((project) => <div className="record-row" key={project.id}>
        <span className="record-main"><strong>{project.title || "Campaign"}</strong><small>{project.mode || "campaign"} · {adminDate(project.updated_at)} · {project.id}</small></span>
        {project.complimentary && <span className="state-pill">Admin test</span>}
        <span className="state-pill" data-state={project.status}>{project.plan || project.status}</span>
      </div>)}</div> : <p>No projects recorded.</p>}
    </section>
    <section className="studio-panel"><div className="studio-panel-header"><h2>Purchase and refund history</h2></div>
      {orders.length ? <div className="record-list">{orders.map((order) => <div className="record-row" key={order.id}>
        <span className="record-main"><strong>{order.plan} · {adminMoney(order.amount, order.currency)}</strong>
          <small>{adminDate(order.paid_at || order.created_at)} · {order.id}</small><small>{order.credits} package credits{order.refunded_credits ? ` · ${order.refunded_credits} revoked` : ""}</small></span>
        {order.refunded_amount > 0 && <span>{adminMoney(order.refunded_amount, order.currency)} refunded</span>}
        <span className="state-pill" data-state={order.status}>{order.status.replaceAll("_", " ")}</span>
      </div>)}</div> : <p>No orders recorded.</p>}
    </section>
    <section className="studio-panel"><div className="studio-panel-header"><h2>Credit activity</h2></div>
      {credit_activity.length ? <div className="record-list">{credit_activity.map((entry) => <div className="record-row" key={entry.id}>
        <span className="record-main"><strong>{entry.reason.replaceAll("_", " ")}</strong><small>{adminDate(entry.created_at)} · Order {entry.order_id}</small>
        {entry.project_id && <small>Project {entry.project_id}</small>}</span>
        <span className="state-pill">{entry.delta > 0 ? "+" : ""}{entry.delta}</span>
      </div>)}</div> : <p>No credit activity recorded.</p>}
    </section>
    <section className="studio-panel"><div className="studio-panel-header"><h2>Recent generation jobs</h2></div>
      {jobs.length ? <div className="record-list">{jobs.map((job) => <div className="record-row" key={job.id}>
        <span className="record-main"><strong>{job.kind} · {job.attempts} attempts</strong><small>{adminDate(job.updated_at)} · {job.id}</small></span>
        <span className="state-pill" data-state={job.status}>{job.status.replaceAll("_", " ")}</span>
      </div>)}</div> : <p>No jobs recorded.</p>}
    </section>
  </div>;
}
