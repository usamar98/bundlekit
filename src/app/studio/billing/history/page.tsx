import Link from "next/link";
import { ArrowLeft, ReceiptText } from "lucide-react";
import { Empty, StudioHeading } from "@/components/studio-shell";
import { plans } from "@/lib/catalog";
import { requireAccount } from "@/server/auth";
import { orderFields, verifyData, type Order } from "@/server/db";

function money(cents: number, currency: string) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(cents / 100);
}

export default async function PurchaseHistory() {
  const { client, user } = await requireAccount();
  const orders = verifyData(await client.from("orders").select(orderFields).eq("user_id", user.id).order("created_at", { ascending: false }).limit(100).returns<Order[]>()) ?? [];
  return <div className="studio-content"><p className="breadcrumb"><Link href="/studio/billing"><ArrowLeft size={15} /> Billing</Link></p>
    <StudioHeading title="Purchase history" description="Track Stripe orders, confirmed credits, and refunds." />
    {orders.length ? <div className="record-list">{orders.map((order) => <div className="record-row order-row" key={order.id}>
      <span className="feature-icon"><ReceiptText size={18} /></span><span className="record-main"><strong>{plans[order.plan].name} · {money(order.amount, order.currency)}</strong>
        <small>{new Date(order.created_at).toLocaleDateString("en-US", { timeZone: "UTC" })} · {order.id}</small>
        {order.refunded_amount > 0 && <small>Refunded {money(order.refunded_amount, order.currency)} · {order.refunded_credits} credits revoked</small>}</span>
      <span className="state-pill" data-state={order.status}>{order.status.replaceAll("_", " ")}</span>
    </div>)}</div> : <Empty text="Your Stripe purchases will appear here." />}
  </div>;
}
