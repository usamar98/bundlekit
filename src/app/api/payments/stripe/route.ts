import { rpc } from "@/server/db";
import { InvalidSignature, stripeProvider } from "@/server/payments";
import { sendMetaPurchase } from "@/server/tracking";

export async function POST(request: Request) {
  const signature = request.headers.get("stripe-signature");
  if (!signature) return Response.json({ error: "Missing Stripe signature." }, { status: 400 });
  try {
    if (Number(request.headers.get("content-length")) > 250_000) return new Response(null, { status: 413 });
    const body = await request.text();
    if (body.length > 250_000) return new Response(null, { status: 413 });
    const notice = await stripeProvider().readNotice(body, signature);
    if (notice) {
      await rpc("bk_payment", {
        p_event: notice.event, p_type: notice.type, p_order: notice.order, p_session: notice.session,
        p_intent: notice.intent, p_amount: notice.amount, p_currency: notice.currency, p_refund: notice.refunded, p_paid: notice.paid,
      });
      if (notice.paid && notice.refunded === 0) await sendMetaPurchase(notice.order);
    }
    return Response.json({ received: true });
  } catch (error) {
    if (error instanceof InvalidSignature) return Response.json({ error: "Invalid Stripe signature." }, { status: 400 });
    console.error("[stripe] Event could not be fulfilled", error instanceof Error ? error.name : "UnknownError");
    return Response.json({ error: "Event could not be processed." }, { status: 500 });
  }
}
