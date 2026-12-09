import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import Stripe from "stripe";
import type { ZodType } from "zod";
import { buildStripeCheckout, InvalidSignature, stripeProvider } from "../src/server/payments";
import { generateAsset, generateBrief, generateOutline, generatePreview, validateAsset, type GenerationProvider } from "../src/server/ai";
import { findArticle, isPublicAddress, websiteTarget } from "../src/server/imports";
import { briefSchema, projectInputSchema, selectionFor } from "../src/lib/schemas";
import { exampleContent, examples } from "../src/lib/example-campaigns";
import { renderDocumentHtml } from "../src/lib/document";
import type { Order } from "../src/server/db";

test("normalizes source markup and refuses private or unsupported site destinations", () => {
  assert.match(findArticle("<nav>Menu</nav><main><h1>Useful headings</h1><p>Original source content.</p><script>skip me</script></main>"), /Useful headings\n+Original source content/);
  assert.doesNotMatch(findArticle("<nav>Menu</nav><main><p>Only this</p><script>skip me</script></main>"), /skip me|Menu/);
  for (const host of ["127.0.0.1", "169.254.169.254", "10.0.0.1", "100.64.0.1", "172.16.0.1", "::1", "::ffff:192.168.0.5", "fe80::1", "fc00::1"]) {
    assert.equal(isPublicAddress(host), false, host);
  }
  for (const raw of ["file:///test", "http://localhost", "http://[::1]", "http://example.org:8000/", "https://user:secret@example.org", "http://127.1"]) {
    assert.throws(() => websiteTarget(raw));
  }
  assert.equal(websiteTarget("https://example.org/path#fragment").url.hash, "");
  assert.equal(isPublicAddress("8.8.8.8"), true);
  assert.deepEqual(selectionFor("campaign", ["visual", "planner"]), ["guide", "visual"]);
});

test("campaign stages produce validated, coordinated content", async () => {
  const example = exampleContent(examples[0]);
  const input = projectInputSchema.parse({ business: "Fieldwork", topic: "Onboarding", description: "Marketing studio supporting small businesses.",
    audience: "Agency owners", objective: "Book calls", voice: "Plain and practical", cta: "Book a call", offer: "Discovery call", painPoints: "Unclear approvals", mode: "campaign" });
  const stages: string[] = [];
  const draft = briefSchema.parse({
    title: example.title, subtitle: example.subtitle, promise: "Document the onboarding process", audience: input.audience, objective: input.objective,
    offer: input.offer, voice: input.voice, cta: input.cta, painPoints: [input.painPoints], outline: ["Kickoff", "Approvals", "First week"], claims: [],
  });
  const outline = { terminology: ["first week"], narrative: "Build clarity at each step", differentiation: ["Use a real checklist"] };
  const guide = { ...example, sections: Array.from({ length: 8 }, (_, i) => ({ ...example.sections[i % 2], heading: "Chapter " + (i + 1) })) };
  const provider: GenerationProvider = { async generate<T>(schema: ZodType<T>, stage: string, _instruction: string, data: object) {
    stages.push(stage);
    if (stage !== "campaign_brief") assert.equal((data as { brief: typeof draft }).brief.title, example.title);
    return schema.parse(({ campaign_brief: draft, shared_outline: outline, sample_pages: example, asset_guide: guide } as Record<string, object>)[stage]);
  } };
  const context = { input, sources: [{ kind: "text", label: "Owned notes", text: "Confirm an approver and timeline during onboarding." }] } as const;
  const brief = await generateBrief(provider, { ...context, sources: [...context.sources] });
  const approved = { ...context, sources: [...context.sources], brief };
  assert.equal((await generatePreview(provider, approved)).sections.length, 2);
  assert.equal((await generateAsset(provider, approved, await generateOutline(provider, approved, ["guide"]), "guide")).sections.length, 8);
  assert.deepEqual(stages, ["campaign_brief", "sample_pages", "shared_outline", "asset_guide"]);
  assert.throws(() => validateAsset("email", example), /section count/);
  assert.throws(() => validateAsset("guide", { title: "Invalid" }));
});

test("HTML preview escapes user text and brand graphics carry campaign colors", () => {
  const content = exampleContent(examples[0]);
  const safe = renderDocumentHtml({ ...content, title: "<script>bad()</script>" }, {
    theme: "executive", paper: "letter", whiteLabel: true, business: "Fieldwork",
    brand: { name: "My Brand", primary: "#123456", secondary: "#fafafa", accent: "#087699", font: "sans", voice: "", contact: "", website: "", cta: "", logo: "" },
  }, "guide", { sample: true });
  assert.match(safe, /&lt;script&gt;bad\(\)&lt;\/script&gt;/);
  assert.match(safe, /#123456/);
  assert.match(safe, /size: Letter/);
  assert.match(safe, /SAMPLE PREVIEW/);
  assert.doesNotMatch(safe, /<script>|Made with BundleKit/);
});

test("Stripe Checkout parameters and signed raw webhooks", async () => {
  process.env.STRIPE_SECRET_KEY = "sk_test_local_test_fixture";
  process.env.STRIPE_WEBHOOK_SECRET = "whsec_fixture_without_real_secrets";
  process.env.STRIPE_MODE = "test";
  const order = { id: randomUUID(), plan: "starter", credits: 1, amount: 2900, currency: "usd", created_at: new Date().toISOString() } as Order;
  const request = buildStripeCheckout({ order, email: "buyer@example.test" }, "http://localhost:3100");
  assert.equal(request.mode, "payment");
  assert.equal(request.line_items?.[0].price_data?.unit_amount, 2900);
  assert.equal(request.payment_intent_data?.metadata?.bundlekit_order_id, order.id);
  assert.match(request.success_url ?? "", new RegExp(order.id));
  const body = JSON.stringify({ id: "evt_fixture", livemode: false, type: "checkout.session.completed", data: {
    object: { id: "cs_test_fixture", mode: "payment", client_reference_id: order.id, payment_status: "paid", amount_total: 2900, currency: "usd",
      payment_intent: "pi_fixture", metadata: { bundlekit_order_id: order.id } },
  } });
  const sdk = new Stripe(process.env.STRIPE_SECRET_KEY);
  const signature = sdk.webhooks.generateTestHeaderString({ payload: body, secret: process.env.STRIPE_WEBHOOK_SECRET });
  const provider = stripeProvider();
  assert.equal((await provider.readNotice(body, signature))?.paid, true);
  await assert.rejects(() => provider.readNotice(body + " ", signature), InvalidSignature);
});
