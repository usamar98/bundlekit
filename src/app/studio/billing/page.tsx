import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { BillingPackages } from "@/components/account-controls";
import { AutoRefresh } from "@/components/project-studio";
import { StudioHeading } from "@/components/studio-shell";
import { VerifiedConversions } from "@/components/tracking";
import { Button } from "@/components/ui/button";
import { planSchema, uuid } from "@/lib/schemas";
import { isAdministrator } from "@/server/admin";
import { requireAccount } from "@/server/auth";
import { orderFields, verifyData, type Order } from "@/server/db";
import { recentVerifiedPurchases } from "@/server/tracking";

export default async function Billing({ searchParams }: { searchParams: Promise<{ checkout?: string; order?: string; plan?: string }> }) {
  const [{ client, user }, query] = await Promise.all([requireAccount(), searchParams]);
  const orderId = uuid.safeParse(query.order);
  const selected = planSchema.safeParse(query.plan);
  const [profile, orders, receipts, administrator] = await Promise.all([
    client.from("profiles").select("credits").eq("user_id", user.id).maybeSingle<{ credits: number }>(),
    orderId.success ? client.from("orders").select(orderFields).eq("id", orderId.data).eq("user_id", user.id).maybeSingle<Order>() : Promise.resolve({ data: null, error: null }),
    recentVerifiedPurchases(user.id),
    isAdministrator(user.id),
  ]);
  const order = verifyData(orders);
  const credits = verifyData(profile)?.credits ?? 0;
  const waiting = query.checkout === "returned" && order?.status === "pending";
  return <div className="studio-content"><StudioHeading title="Billing" description={`You have ${credits} project ${credits === 1 ? "credit" : "credits"} available.`}
    action={<Button asChild variant="outline"><Link href="/studio/billing/history">Purchase history <ArrowRight size={16} /></Link></Button>} />
    {administrator && <div className="studio-panel row-panel"><div><h2>Admin test access</h2><p>New test campaigns include all Agency features. Generate them from the studio after approving a preview.</p></div>
      <Button asChild variant="outline" size="small"><Link href="/studio/new">Start a test campaign <ArrowRight size={16} /></Link></Button></div>}
    {query.checkout === "cancelled" && <p className="notice">Checkout was closed. You can return to Stripe whenever you’re ready.</p>}
    {waiting && <><p className="notice" role="status">Waiting for Stripe to confirm your payment. Credits will appear after confirmation.</p><AutoRefresh active /></>}
    {query.checkout === "returned" && order?.status === "payment_failed" && <p className="form-error">Stripe reported that the payment failed. You can begin a new checkout below.</p>}
    {query.checkout === "returned" && order && (order.status === "paid" || order.status === "partially_refunded") && <p className="notice success">Stripe confirmed this purchase. Your credit balance is up to date.</p>}
    {(!process.env.STRIPE_SECRET_KEY || !process.env.STRIPE_WEBHOOK_SECRET) && <p className="notice">Checkout requires Stripe configuration.</p>}
    <BillingPackages selected={selected.success ? selected.data : undefined} />
    <VerifiedConversions purchases={receipts} />
  </div>;
}
