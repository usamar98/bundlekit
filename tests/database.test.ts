import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { plans } from "../src/lib/catalog";
import { stripeNotice } from "../src/server/payments";
import type Stripe from "stripe";

test("Postgres migration, RLS, preview quotas, verified payment and credit lifecycle", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    create schema storage;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth to authenticated;
    create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint);
  `);
  const migration = await readFile(new URL("../supabase/migrations/20261209221948_bundlekit.sql", import.meta.url), "utf8");
  await db.exec(migration);
  const owner = randomUUID();
  const stranger = randomUUID();
  await db.query("insert into auth.users values ($1),($2)", [owner, stranger]);

  async function one<T>(sql: string, params: unknown[] = []) {
    const result = await db.query<{ value: T }>(sql, params);
    return result.rows[0]?.value;
  }
  const asService = () => db.exec("set role service_role");
  const asStranger = async () => {
    await db.exec("set role authenticated");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [stranger]);
  };

  await asService();
  const project = await one<string>("select bk_create_project($1,$2,$3,$4) as value", [
    owner, { business: "Fieldwork", mode: "campaign" }, ["guide"], { kind: "text", label: "Owned source", text: "A long, practical first-week plan." },
  ]);
  assert.ok(project);
  const otherProject = await one<string>("select bk_create_project($1,$2,$3,null) as value", [
    owner, { business: "Fieldwork", mode: "campaign" }, ["guide"],
  ]);
  const balance = () => one<number>("select credits as value from profiles where user_id=$1", [owner]);
  const enqueue = (kind: string, projectId = project, key = randomUUID()) =>
    one<string>("select bk_enqueue($1,$2,$3,$4,'{}'::jsonb,3,1,8) as value", [owner, projectId, kind, key]);
  const claim = async () => (await db.query<{ id: string; lease_token: string }>("select id,lease_token from bk_claim()")).rows[0];
  const finish = (job: { id: string; lease_token: string }, result: object) =>
    one("select bk_finish($1,$2,$3) as value", [job.id, job.lease_token, result]);

  await asStranger();
  assert.equal(await one("select count(*)::int as value from projects"), 0);
  assert.equal(await one("select count(*)::int as value from project_sources"), 0);
  assert.equal(await one("select count(*)::int as value from exports"), 0);
  await assert.rejects(db.query("select bk_claim()"), /permission denied/);
  await assert.rejects(db.query("update projects set status='complete'"), /permission denied/);
  await asService();
  await assert.rejects(enqueue("preview"), /Approve the campaign brief/);

  const nextBrief = async (projectId: string) => {
    const request = await enqueue("brief", projectId);
    const job = await claim();
    assert.equal(job.id, request);
    assert.equal(await finish(job, { brief: { title: "First week guide" } }), true);
    await db.query("select bk_approve($1,$2,$3)", [owner, projectId, { title: "Approved guide" }]);
  };
  await nextBrief(project);
  await enqueue("preview");
  assert.equal(await finish(await claim(), { preview: { title: "Two sample pages" } }), true);
  assert.equal(await balance(), 0);
  await nextBrief(otherProject);
  await assert.rejects(enqueue("preview", otherProject), /Daily preview limit/);
  await assert.rejects(enqueue("campaign"), /need a project credit/);

  const order = (await db.query<{ id: string; amount: number; credits: number }>(
    "select id, amount, credits from bk_new_order($1,'professional','{}')", [owner],
  )).rows[0];
  assert.equal(order.amount, plans.professional.cents);
  assert.equal(order.credits, plans.professional.credits);
  const deliver = async (event: string, refund = 0, amount = order.amount) => {
    const stripe = refund ? {
      type: "charge.refunded", id: event, data: { object: { payment_intent: "pi_fixture", paid: true, captured: true, amount, amount_refunded: refund, currency: "usd", metadata: { bundlekit_order_id: order.id } } },
    } : {
      type: "checkout.session.completed", id: event, data: { object: { id: "cs_fixture", mode: "payment", client_reference_id: order.id, payment_status: "paid", payment_intent: "pi_fixture", amount_total: amount, currency: "usd", metadata: { bundlekit_order_id: order.id } } },
    };
    const notice = await stripeNotice(stripe as unknown as Stripe.Event, async () => undefined);
    assert.ok(notice);
    return one<boolean>("select bk_payment($1,$2,$3,$4,$5,$6,$7,$8,$9) as value", [
      notice.event, notice.type, notice.order, notice.session, notice.intent, notice.amount, notice.currency, notice.refunded, notice.paid,
    ]);
  };
  assert.equal(await balance(), 0);
  await assert.rejects(deliver("evt_bad_amount", 0, 1), /amount, currency, or intent mismatch/);
  assert.equal(await deliver("evt_paid"), true);
  assert.equal(await deliver("evt_paid"), false);
  assert.equal(await deliver("evt_other_valid_delivery"), true);
  assert.equal(await balance(), 5);

  const key = randomUUID();
  const id = await enqueue("campaign", project, key);
  assert.equal(await enqueue("campaign", project, key), id);
  assert.equal(await enqueue("campaign"), id);
  assert.equal(await balance(), 4);
  const job = await claim();
  assert.equal(await one("select bk_fail($1,$2,'test failure',false) as value", [id, job.lease_token]), true);
  assert.equal(await one("select bk_fail($1,$2,'duplicate failure',false) as value", [id, job.lease_token]), false);
  assert.equal(await balance(), 5);

  await enqueue("campaign");
  const content = { title: "Finished guide", sections: [] };
  assert.equal(await finish(await claim(), { assets: [{ kind: "guide", content }], outline: {}, files: [{
    asset_kind: "guide", selector: "guide:pdf::", revision: "abc", path: owner + "/export.pdf", filename: "export.pdf", mime: "application/pdf", bytes: 10,
  }] }), true);
  assert.equal(await balance(), 4);
  assert.equal(await one("select plan as value from projects where id=$1", [project]), "professional");
  assert.equal(await one("select count(*)::int as value from asset_versions"), 1);
  await db.query("select bk_edit_asset($1,$2,'guide',1,$3)", [owner, project, { ...content, title: "Edited guide" }]);
  assert.equal(await one("select count(*)::int as value from asset_versions"), 2);
  await assert.rejects(db.query("select bk_edit_asset($1,$2,'guide',1,$3)", [owner, project, content]), /changed/);
  assert.equal(await deliver("evt_partial", 1000), true);
  assert.equal(await balance(), 3);
  assert.equal(await deliver("evt_refund", order.amount), true);
  assert.equal(await balance(), -1);
  assert.equal(await deliver("evt_out_of_order", 1000), true);
  assert.equal(await balance(), -1);
  assert.equal(await one("select order_id as value from payment_events where stripe_event_id='evt_refund'"), order.id);

  await asStranger();
  assert.equal(await one("select count(*)::int as value from project_assets"), 0);
  assert.equal(await one("select count(*)::int as value from exports"), 0);
  assert.equal(await one("select count(id)::int as value from orders"), 0);
  assert.equal(await one("select count(*)::int as value from campaign_briefs"), 0);
  await assert.rejects(db.query("select path from file_cleanup"), /permission denied/);
  await asService();
  await assert.rejects(db.query("select bk_admin_metrics($1)", [stranger]), /Administrator access required/);
  await db.query("select bk_delete_project($1,$2)", [owner, project]);
  assert.equal(await one("select count(*)::int as value from exports"), 0);
  assert.equal(await one("select count(*)::int as value from file_cleanup"), 1);
});
