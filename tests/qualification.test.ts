import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { assessmentAnswersSchema, calendlyEventUrl, scoreAssessment } from "../src/lib/qualification";
import { assessmentBookingLink, parseAssessmentBookingEvent, verifyCalendlySignature } from "../src/server/assessment-calendar";

const answers = assessmentAnswersSchema.parse({ response: "later", followUp: "occasional", owner: "shared", tracking: "none", volume: "from25", urgency: "month" });
const inviteeUrl = (id: string) => `https://api.calendly.com/scheduled_events/example-event/invitees/${id}`;

test("assessment readiness and lead qualification use separate rules", () => {
  const result = scoreAssessment(answers, 25);
  assert.equal(result.score, 22);
  assert.equal(result.qualified, true);
  assert.equal(result.recommendations.length, 3);
  assert.equal(scoreAssessment(answers, 50).qualified, false);
  assert.equal(scoreAssessment({ ...answers, urgency: "exploring" }, 0).qualified, false);
  assert.equal(scoreAssessment({ ...answers, response: "minutes", followUp: "sequence", owner: "assigned", tracking: "outcome" }, 10).score, 100);
  assert.equal(calendlyEventUrl("https://calendly.com/demo/intro"), true);
  assert.equal(calendlyEventUrl("https://calendly.com@elsewhere.test/demo/intro"), false);
});

test("booking events use a signed payload and an opaque lead reference", () => {
  const lead = randomUUID();
  const link = new URL(assessmentBookingLink("https://calendly.com/demo/intro?utm_source=partner", lead));
  assert.equal(link.searchParams.get("utm_source"), "partner");
  assert.equal(link.searchParams.get("utm_content"), `bk-${lead}`);
  const body = JSON.stringify({ event: "invitee.created", created_at: "2026-12-11T10:08:00Z", payload: {
    uri: inviteeUrl("current"), old_invitee: inviteeUrl("previous"),
    tracking: { utm_content: link.searchParams.get("utm_content") }, scheduled_event: { start_time: "2026-12-12T10:00:00+05:00" },
  } });
  const now = Date.now();
  const timestamp = Math.floor(now / 1000);
  const digest = createHmac("sha256", "test-signing-key").update(`${timestamp}.${body}`).digest("hex");
  const header = `t=${timestamp},v1=${digest}`;
  assert.equal(verifyCalendlySignature(header, body, "test-signing-key", now), true);
  assert.equal(verifyCalendlySignature(header, body + " ", "test-signing-key", now), false);
  assert.equal(verifyCalendlySignature(header, body, "test-signing-key", now + 301_000), false);
  assert.deepEqual(parseAssessmentBookingEvent(JSON.parse(body)), {
    p_invitee: inviteeUrl("current"), p_lead: lead, p_previous_invitee: inviteeUrl("previous"), p_status: "confirmed",
    p_starts_at: "2026-12-12T10:00:00+05:00", p_event_at: "2026-12-11T10:08:00Z",
  });
});

test("assessment migration protects leads and counts real bookings across retries and reschedules", async (t) => {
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
  for (const file of ["20261209221948_bundlekit.sql", "20261210101550_admin_workspace.sql", "20261211102636_lead_follow_up_assessments.sql"]) {
    await db.exec(await readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), "utf8"));
  }

  async function value<T>(sql: string, params: unknown[] = []) {
    return (await db.query<{ value: T }>(sql, params)).rows[0]?.value;
  }

  const owner = randomUUID(), stranger = randomUUID(), assessment = randomUUID(), other = randomUUID();
  await db.query("insert into auth.users values ($1),($2)", [owner, stranger]);
  await db.exec("set role service_role");
  await db.query("insert into lead_assessments(id,user_id,draft) values ($1,$2,'{}'),($3,$4,'{}')", [assessment, owner, other, stranger]);
  assert.equal(await value("select bk_publish_assessment($1,$2,true) value", [assessment, stranger]), false);
  const publish = async () => {
    assert.equal(await value("select bk_publish_assessment($1,$2,true) value", [assessment, owner]), true);
    const requestedRevision = await value<string>("select revision as value from lead_assessments where id = $1", [assessment]);
    assert.ok(requestedRevision);
    return requestedRevision;
  };
  const revision = await publish();
  const attempt = randomUUID();
  const capture = (version: string, submission: string, qualified = true, email = "prospect@example.test") =>
    value<string | null>("select bk_capture_assessment_lead($1,$2,$3,'Example Lead',$4,'Example Company',true,$5,22,$6,'{}') value",
      [assessment, version, submission, email, answers, qualified]);
  const lead = await capture(revision, attempt);
  assert.ok(lead);
  assert.equal(await capture(revision, attempt), lead);
  assert.equal(await capture(revision, attempt, true, "another@example.test"), null);
  const updated = await publish();
  assert.equal(await capture(revision, randomUUID()), null);
  assert.ok(await capture(updated, randomUUID(), false));
  await db.query("insert into lead_assessment_calendars(assessment_id,calendly_user,signing_key) values ($1,'fixture','fixture')", [assessment]);

  const booking = (id: string, status: string, at: string, ref: string | null, previous?: string, campaign = assessment) =>
    value<boolean>("select bk_record_assessment_booking($1,$2,$3,$4,$5,'2026-12-14T10:00:00Z',$6) value",
      [campaign, inviteeUrl(id), ref, previous ? inviteeUrl(previous) : null, status, at]);
  const first = "2026-12-11T10:00:00Z", second = "2026-12-11T11:00:00Z", third = "2026-12-11T12:00:00Z";
  assert.equal(await booking("unrelated", "confirmed", first, null), false);
  assert.equal(await booking("cross-owner", "confirmed", first, lead, undefined, other), false);
  assert.equal(await booking("original", "confirmed", first, lead), true);
  assert.equal(await booking("original", "confirmed", first, lead), true);
  assert.equal(await booking("replacement", "confirmed", second, null, "original"), true);
  assert.equal(await booking("original", "cancelled", third, null), true);

  const actor = (id: string) => db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
  const totals = () => value("select bk_assessment_totals($1) value", [assessment]);
  await db.exec("set role authenticated");
  await actor(owner);
  assert.deepEqual(await totals(), { leads: 1, qualified: 0, bookings: 1 });
  await assert.rejects(db.query("select signing_key from lead_assessment_calendars"), /permission denied/);
  await actor(stranger);
  assert.equal(await totals(), null);
  assert.deepEqual((await db.query("select email from lead_assessment_leads")).rows, []);
  await db.exec("set role anon");
  await assert.rejects(db.query("select email from lead_assessment_leads"), /permission denied/);
  await db.exec("set role service_role");
  assert.equal(await booking("replacement", "cancelled", third, null), true);
  await booking("replacement", "confirmed", second, lead);
  await db.exec("set role authenticated");
  await actor(owner);
  assert.deepEqual(await totals(), { leads: 1, qualified: 0, bookings: 0 });
});
