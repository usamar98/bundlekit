import { notFound } from "next/navigation";
import { StudioHeading } from "@/components/studio-shell";
import { requireAccount } from "@/server/auth";
import { db, rpc } from "@/server/db";

type Metrics = {
  users: number; paying_customers: number; revenue_cents: number; refunded_cents: number; projects: number;
  generated: number; failed: number; estimated_usd: number | null; ai_calls: number; ai_unpriced: number;
  transactions: { id: string; plan: string; amount: number; refunded_amount: number; status: string }[];
  system_errors: { id: string; kind: string; attempts: number }[];
};

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export default async function Admin() {
  const { user } = await requireAccount();
  const { data: admin } = await db().from("admin_roles").select("user_id").eq("user_id", user.id).maybeSingle();
  if (!admin) notFound();
  const stats = await rpc<Metrics>("bk_admin_metrics", { p_user: user.id });
  const total = stats.generated + stats.failed;
  const metrics = [
    ["Registered users", stats.users], ["Paying customers", stats.paying_customers],
    ["Verified net revenue", usd.format(stats.revenue_cents / 100)], ["Refunds", usd.format(stats.refunded_cents / 100)],
    ["Projects", stats.projects], ["Completed campaigns", stats.generated], ["Failed campaigns", stats.failed],
    ["Generation success rate", total ? Math.round(100 * stats.generated / total) + "%" : "No completed jobs"],
    ["Estimated AI spending", stats.estimated_usd === null ? "Unpriced" : "$" + Number(stats.estimated_usd).toFixed(4)],
    ["AI requests", stats.ai_calls], ["AI requests without pricing", stats.ai_unpriced],
  ];
  return <div className="studio-content"><StudioHeading title="Administration" description="Aggregate product, payment, and generation activity." />
    <div className="studio-generators">{metrics.map(([label, value]) => <article key={label} className="studio-panel"><h2>{value}</h2><p>{label}</p></article>)}</div>
    <section className="studio-panel"><div className="studio-panel-header"><h2>Recent Stripe transactions</h2></div>
      {!stats.transactions.length ? <p>No Stripe transactions recorded.</p> : <div className="record-list">{stats.transactions.map((transaction) => <div key={transaction.id} className="record-row">
        <span className="record-main"><strong>{transaction.plan} · {usd.format(transaction.amount / 100)}</strong><small>{transaction.id}</small></span>
        <span>{transaction.refunded_amount > 0 && `${usd.format(transaction.refunded_amount / 100)} refunded`}</span><span className="state-pill">{transaction.status.replaceAll("_", " ")}</span>
      </div>)}</div>}
    </section>
    <section className="studio-panel"><div className="studio-panel-header"><h2>Recent failed jobs</h2></div>
      {!stats.system_errors.length ? <p>No failed jobs recorded.</p> : <div className="record-list">{stats.system_errors.map((error) => <div key={error.id} className="record-row">
        <span className="record-main"><strong>{error.kind} · {error.attempts} attempts</strong><small>{error.id}</small></span>
      </div>)}</div>}
    </section>
  </div>;
}
