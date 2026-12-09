import Stripe from "stripe";
import type { Plan } from "@/lib/catalog";
import { plans } from "@/lib/catalog";
import { required, settings } from "@/lib/config";
import { uuid } from "@/lib/schemas";
import type { Order } from "./db";

type CheckoutInput = { order: Order; email?: string };
export type PaymentNotice = {
  event: string; type: string; order: string; session: string | null; intent: string | null;
  amount: number | null; currency: string | null; refunded: number; paid: boolean;
};

export interface PaymentProvider {
  createCheckout(input: CheckoutInput): Promise<{ id: string; url: string }>;
  readNotice(body: string, signature: string): Promise<PaymentNotice | null>;
}

export class InvalidSignature extends Error {}

function idOf(value: string | { id: string } | null) {
  return typeof value === "string" ? value : value?.id ?? null;
}

export async function stripeNotice(event: Stripe.Event, resolveOrder: (id: string) => Promise<string | undefined>): Promise<PaymentNotice | null> {
  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded" || event.type === "checkout.session.async_payment_failed" || event.type === "checkout.session.expired") {
    const session = event.data.object;
    const order = uuid.safeParse(session.metadata?.bundlekit_order_id);
    if (!order.success || session.mode !== "payment" || session.client_reference_id !== order.data) return null;
    return {
      event: event.id, type: event.type, order: order.data, session: session.id,
      intent: idOf(session.payment_intent), amount: session.amount_total, currency: session.currency,
      refunded: 0, paid: session.payment_status === "paid",
    };
  }
  if (event.type === "charge.refunded") {
    const charge = event.data.object;
    const intent = idOf(charge.payment_intent);
    if (!intent || !charge.paid || !charge.captured || charge.amount_refunded < 1) return null;
    const order = uuid.safeParse(charge.metadata?.bundlekit_order_id || await resolveOrder(intent));
    if (!order.success) return null;
    return {
      event: event.id, type: event.type, order: order.data, session: null,
      intent, amount: charge.amount, currency: charge.currency, refunded: charge.amount_refunded, paid: true,
    };
  }
  return null;
}

export function buildStripeCheckout({ order, email }: CheckoutInput, appUrl: string): Stripe.Checkout.SessionCreateParams {
  const plan = plans[order.plan as Plan];
  const metadata = { bundlekit_order_id: order.id };
  return {
    mode: "payment",
    client_reference_id: order.id,
    customer_email: email,
    metadata,
    payment_intent_data: { metadata },
    line_items: [{ quantity: 1, price_data: {
      currency: order.currency, unit_amount: order.amount,
      product_data: { name: `BundleKit AI ${plan.name}`, description: `${order.credits} prepaid campaign credit${order.credits === 1 ? "" : "s"}` },
    } }],
    expires_at: Math.floor(new Date(order.created_at).getTime() / 1000) + 4 * 3600,
    success_url: new URL(`/studio/billing?checkout=returned&order=${order.id}`, appUrl).toString(),
    cancel_url: new URL(`/studio/billing?checkout=cancelled&order=${order.id}`, appUrl).toString(),
  };
}

export function stripeProvider(): PaymentProvider {
  const key = required("STRIPE_SECRET_KEY");
  const mode = process.env.STRIPE_MODE ?? "test";
  if (!["test", "live"].includes(mode) || !new RegExp(`^(sk|rk)_${mode}_`).test(key)) {
    throw new Error("Stripe key mode does not match STRIPE_MODE.");
  }
  const stripe = new Stripe(key, { maxNetworkRetries: 1, timeout: 15_000 });
  return {
    async createCheckout(input) {
      if (input.order.stripe_session_id) {
        const existing = await stripe.checkout.sessions.retrieve(input.order.stripe_session_id);
        if (existing.status === "open" && existing.url) return { id: existing.id, url: existing.url };
        throw new Error("Checkout is awaiting confirmation or has expired.");
      }
      const session = await stripe.checkout.sessions.create(buildStripeCheckout(input, settings.appUrl), { idempotencyKey: `bundlekit:checkout:${input.order.id}` });
      if (!session.url) throw new Error("Stripe did not return a Checkout URL.");
      return { id: session.id, url: session.url };
    },
    async readNotice(body, signature) {
      const secret = required("STRIPE_WEBHOOK_SECRET");
      let event: Stripe.Event;
      try {
        event = stripe.webhooks.constructEvent(body, signature, secret);
        if (event.livemode !== (mode === "live")) throw new Error("Webhook mode mismatch.");
      } catch {
        throw new InvalidSignature("Payment webhook signature is invalid.");
      }
      return stripeNotice(event, async (intent) => (await stripe.paymentIntents.retrieve(intent)).metadata.bundlekit_order_id);
    },
  };
}
