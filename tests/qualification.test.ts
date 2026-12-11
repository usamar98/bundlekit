import assert from "node:assert/strict";
import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { assessmentAnswersSchema, calendlyEventUrl, scoreAssessment } from "../src/lib/qualification";
import { assessmentBookingLink, parseAssessmentBookingEvent, verifyCalendlySignature } from "../src/server/assessment-calendar";
import { crmWebhookAddress, postAssessmentCrmWebhook } from "../src/server/assessment-crm";
import { resendSigningKey, sendWithResend, verifyResendWebhook } from "../src/server/lead-email";
import { calendlyOAuthScopes, calendlyOAuthVerifier, exchangeCalendlyCode, openCalendlySecret, refreshCalendlyTokens,
  sealCalendlySecret, startCalendlyOAuth, type CalendlyOAuthConfig } from "../src/server/calendly-oauth";

const answers = assessmentAnswersSchema.parse({ response: "later", followUp: "occasional", owner: "shared", tracking: "none", volume: "from25", urgency: "month" });
const inviteeUrl = (id: string) => `https://api.calendly.com/scheduled_events/example-event/invitees/${id}`;
const oauthConfig: CalendlyOAuthConfig = {
  clientId: "test-client", clientSecret: "test-secret", signingKey: "test-signing-key", encryptionKey: randomBytes(32),
  origin: "https://bundlekit.example", redirectUri: "https://bundlekit.example/api/calendly/oauth/callback",
};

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

test("Calendly OAuth state binds a short-lived PKCE verifier to the signed-in account", () => {
  const owner = randomUUID();
  const now = Date.now();
  const { authorize, cookie } = startCalendlyOAuth(owner, oauthConfig, now);
  const state = authorize.searchParams.get("state");
  const verifier = calendlyOAuthVerifier(cookie, state, owner, oauthConfig, now);
  assert.ok(verifier);
  assert.equal(authorize.origin, "https://auth.calendly.com");
  assert.equal(authorize.searchParams.get("redirect_uri"), oauthConfig.redirectUri);
  assert.equal(authorize.searchParams.get("scope"), calendlyOAuthScopes.join(" "));
  assert.equal(authorize.searchParams.get("code_challenge_method"), "S256");
  assert.equal(authorize.searchParams.get("code_challenge"), createHash("sha256").update(verifier).digest("base64url"));
  assert.equal(calendlyOAuthVerifier(cookie, state, randomUUID(), oauthConfig, now), null);
  assert.equal(calendlyOAuthVerifier(cookie, randomBytes(32).toString("base64url"), owner, oauthConfig, now), null);
  assert.equal(calendlyOAuthVerifier(cookie, state, owner, oauthConfig, now + 600_001), null);
  assert.equal(calendlyOAuthVerifier(cookie + ".extra", state, owner, oauthConfig, now), null);

  const secret = sealCalendlySecret("refresh-token", oauthConfig, owner);
  assert.equal(openCalendlySecret(secret, oauthConfig, owner), "refresh-token");
  assert.throws(() => openCalendlySecret(secret, oauthConfig, randomUUID()));
});

test("Calendly exchanges PKCE codes and returns rotated refresh tokens", async (t) => {
  const calls: URLSearchParams[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, "https://auth.calendly.com/oauth/token");
    assert.equal(new Headers(init.headers).get("authorization"), `Basic ${Buffer.from("test-client:test-secret").toString("base64")}`);
    assert.ok(init.body instanceof URLSearchParams);
    calls.push(init.body);
    return Response.json({ access_token: `access-${calls.length}`, refresh_token: `refresh-${calls.length}`, expires_in: 7200 });
  });
  const first = await exchangeCalendlyCode(oauthConfig, "code", "verifier");
  const second = await refreshCalendlyTokens(oauthConfig, first.refresh_token);
  assert.deepEqual(Object.fromEntries(calls[0]), { grant_type: "authorization_code", code: "code", code_verifier: "verifier",
    redirect_uri: oauthConfig.redirectUri, client_id: oauthConfig.clientId });
  assert.deepEqual(Object.fromEntries(calls[1]), { grant_type: "refresh_token", refresh_token: first.refresh_token, client_id: oauthConfig.clientId });
  assert.equal(second.refresh_token, "refresh-2");
});

test("CRM webhook delivery sends JSON only to supported provider endpoints", async (t) => {
  const make = "https://hook.eu2.make.com/test-trigger";
  const zapier = "https://hooks.zapier.com/hooks/catch/123456/test-trigger/";
  assert.deepEqual(crmWebhookAddress(make), { provider: "make", url: make });
  assert.deepEqual(crmWebhookAddress(zapier), { provider: "zapier", url: zapier });
  for (const invalid of ["http://hook.make.com/test", "https://hook.make.com:8443/test", "https://hook.make.com.example.test/test",
    "https://hooks.zapier.com@example.test/hooks/catch/123/test", "https://hooks.zapier.com/hooks/catch/123/test?destination=example.test"]) {
    assert.equal(crmWebhookAddress(invalid), null);
  }
  const payload = { event: "lead.qualified", event_id: randomUUID(), is_test: true };
  const mock = t.mock.method(globalThis, "fetch", async (url: string, request: RequestInit) => {
    assert.equal(url, make);
    assert.equal(request.method, "POST");
    assert.equal(request.redirect, "manual");
    assert.equal(new Headers(request.headers).get("x-make-apikey"), "test-key");
    assert.deepEqual(JSON.parse(String(request.body)), payload);
    return new Response(null, { status: 202 });
  });
  assert.deepEqual(await postAssessmentCrmWebhook({ provider: "make", url: make, make_api_key: "test-key" }, payload),
    { accepted: true, status: 202 });
  assert.equal((await postAssessmentCrmWebhook({ provider: "make", url: zapier, make_api_key: null }, payload)).accepted, false);
  assert.equal(mock.mock.callCount(), 1);
  mock.mock.mockImplementation(async () => new Response(null, { status: 429 }));
  const throttled = await postAssessmentCrmWebhook({ provider: "zapier", url: zapier, make_api_key: null }, payload);
  assert.equal(throttled.accepted, false);
  if (!throttled.accepted) assert.equal(throttled.retry, true);
  mock.mock.mockImplementation(async () => new Response(null, { status: 302, headers: { Location: "https://example.test/" } }));
  const redirected = await postAssessmentCrmWebhook({ provider: "zapier", url: zapier, make_api_key: null }, payload);
  assert.equal(redirected.accepted, false);
  if (!redirected.accepted) assert.equal(redirected.retry, false);
});

test("Resend follow-up emails use a stable send key and signed status events", async (t) => {
  const key = randomBytes(32);
  const encodedKey = resendSigningKey(`whsec_${key.toString("base64")}`);
  assert.deepEqual(encodedKey, key);
  assert.equal(resendSigningKey("invalid-key"), null);
  assert.ok(encodedKey);
  const now = Date.now();
  const timestamp = String(Math.floor(now / 1000));
  const payload = JSON.stringify({ type: "email.delivered", data: { subject: "Lead follow-up" } });
  const signature = createHmac("sha256", key).update(`msg_fixture.${timestamp}.${payload}`).digest("base64");
  const headers = new Headers({ "svix-id": "msg_fixture", "svix-timestamp": timestamp, "svix-signature": `v1,bad-signature v1,${signature}` });
  assert.equal(verifyResendWebhook(payload, headers, encodedKey, now), true);
  assert.equal(verifyResendWebhook(payload + " ", headers, encodedKey, now), false);
  assert.equal(verifyResendWebhook(payload, headers, encodedKey, now + 301_000), false);

  const id = randomUUID();
  const providerId = randomUUID();
  const email = { id, lease_id: randomUUID(), attempts: 1, from_email: "followup@example.test", to_email: "lead@example.test",
    reply_to_email: "agent@example.test", subject: "Lead follow-up", body: "Thanks for completing the assessment." };
  const requests: RequestInit[] = [];
  const fetchMock = t.mock.method(globalThis, "fetch", async (input: string, options: RequestInit) => {
    assert.equal(input, "https://api.resend.com/emails");
    requests.push(options);
    return Response.json({ id: providerId });
  });
  assert.deepEqual(await sendWithResend(email, "re_fixture"), { accepted: true, providerId });
  assert.deepEqual(await sendWithResend({ ...email, lease_id: randomUUID(), attempts: 2 }, "re_fixture"), { accepted: true, providerId });
  assert.equal(new Headers(requests[0].headers).get("idempotency-key"), `bundlekit-lead-email/${id}`);
  assert.equal(new Headers(requests[1].headers).get("idempotency-key"), new Headers(requests[0].headers).get("idempotency-key"));
  assert.deepEqual(JSON.parse(String(requests[0].body)), { from: email.from_email, to: [email.to_email], reply_to: email.reply_to_email,
    subject: email.subject, text: email.body, tags: [{ name: "bundlekit_message", value: id }] });
  assert.equal(requests[0].body, requests[1].body);
  fetchMock.mock.mockImplementation(async () => new Response(null, { status: 429 }));
  assert.deepEqual(await sendWithResend(email, "re_fixture"), { accepted: false, retry: true, error: "Resend returned HTTP 429." });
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

  await t.test("one OAuth connection routes bookings across assessments using the lead's published event", async () => {
    await db.exec("reset role");
    await db.exec(await readFile(new URL("../supabase/migrations/20261211141121_calendly_oauth_connections.sql", import.meta.url), "utf8"));
    await db.exec("set role service_role");
    async function authorize(user: string) {
      const connection = await value<string>("select bk_save_calendly_authorization($1,'calendly-user','org','Demo','encrypted-a','encrypted-r',now()) value", [user]);
      assert.ok(connection);
      return connection;
    }
    const shared = await authorize(owner);
    const foreign = await authorize(stranger);
    assert.equal(await authorize(owner), shared);
    await assert.rejects(db.query("update lead_assessments set draft_calendar_connection_id = $1 where id = $2", [foreign, assessment]), /foreign key/);
    const event = "https://api.calendly.com/event_types/intro";
    const differentEvent = "https://api.calendly.com/event_types/other";
    const sibling = randomUUID();
    await db.query("insert into lead_assessments(id,user_id,draft) values($1,$2,'{}')", [sibling, owner]);
    await db.query("update lead_assessments set draft_calendar_connection_id = $1, draft_calendar_event_uri = $2 where id in ($3,$4)",
      [shared, event, assessment, sibling]);
    const sharedLead = await capture(await publish(), randomUUID(), true, "shared@example.test");
    assert.ok(sharedLead);
    assert.equal(await value("select bk_publish_assessment($1,$2,true) value", [sibling, owner]), true);
    const siblingLead = await value<string>(`select bk_capture_assessment_lead(id,revision,gen_random_uuid(),'Example Lead',
      'sibling@example.test','Example Company',true,$2,22,true,'{}') value from lead_assessments where id = $1`, [sibling, answers]);
    assert.ok(siblingLead);

    const sharedBooking = (id: string, ref: string | null, type: string | null = event, options?: {
      connection?: string; previous?: string; cancel?: boolean;
    }) => value<boolean>("select bk_record_calendly_oauth_booking($1,$2,$3,$4,$5,null,$6,$7) value", [options?.connection ?? shared,
      inviteeUrl(id), ref, options?.previous ? inviteeUrl(options.previous) : null, options?.cancel ? "cancelled" : "confirmed",
      options?.cancel ? third : options?.previous ? second : first, type]);
    assert.equal(await sharedBooking("other-owner", sharedLead, event, { connection: foreign }), false);
    assert.equal(await sharedBooking("other-event", sharedLead, differentEvent), false);
    assert.equal(await sharedBooking("missing-event", sharedLead, null), false);
    assert.equal(await booking("legacy-for-shared-lead", "confirmed", first, sharedLead), false);
    assert.equal(await sharedBooking("shared-first", sharedLead), true);
    assert.equal(await sharedBooking("shared-first", sharedLead), true);
    assert.equal(await sharedBooking("shared-sibling", siblingLead), true);

    await db.query("update lead_assessments set draft_calendar_event_uri = $1 where id = $2", [differentEvent, assessment]);
    await publish();
    assert.equal(await sharedBooking("shared-rescheduled", null, event, { previous: "shared-first" }), true);
    assert.equal(await sharedBooking("shared-rescheduled", null, null, { cancel: true }), true);
    assert.equal(await sharedBooking("shared-rescheduled", sharedLead, event), true);
    await db.query("update calendly_connections set disconnected_at = now(), access_token = null, refresh_token = null, expires_at = null where id = $1", [shared]);
    assert.equal(await sharedBooking("shared-sibling", null, event, { cancel: true }), false);
    assert.equal(await authorize(owner), shared);

    await db.exec("set role authenticated");
    await actor(owner);
    await assert.rejects(db.query("select access_token from calendly_connections"), /permission denied/);
    await assert.rejects(sharedBooking("public-rpc", sharedLead), /permission denied/);
    assert.deepEqual(await totals(), { leads: 2, qualified: 1, bookings: 0 });
    assert.deepEqual(await value("select bk_assessment_totals($1) value", [sibling]), { leads: 1, qualified: 1, bookings: 1 });
  });

  await t.test("CRM handoff queues opted-in qualified leads and reports bookings under their source campaigns", async () => {
    await db.exec("reset role");
    await db.exec(await readFile(new URL("../supabase/migrations/20261211152825_assessment_crm_handoff_and_campaign_report.sql", import.meta.url), "utf8"));
    await db.exec("set role service_role");
    const reportAssessment = randomUUID();
    await db.query(`insert into lead_assessments(id,user_id,draft) values($1,$2,'{"title":"Agency Assessment","business":"Agency"}')`, [reportAssessment, owner]);
    assert.equal(await value("select bk_publish_assessment($1,$2,true) value", [reportAssessment, owner]), true);
    assert.equal(await value("select bk_publish_assessment($1,$2,true) value", [other, stranger]), true);
    const configure = (user: string, url: string) => value<boolean>("select bk_save_assessment_crm_webhook($1,$2,'zapier',$3,null) value", [reportAssessment, user, url]);
    const zapier = "https://hooks.zapier.com/hooks/catch/123456/first-hook/";
    assert.equal(await configure(stranger, zapier), false);
    assert.equal(await configure(owner, zapier), true);
    const submit = (email: string, campaign: string, qualified: boolean, consent: boolean, submission = randomUUID(), target = reportAssessment) =>
      value<string>(`select bk_capture_assessment_lead(id,revision,$2,'Example Prospect',$3,'Example Company',$4,$5,22,$6,$7) value
        from lead_assessments where id = $1`, [target, submission, email, consent, answers, qualified, { source: "newsletter", medium: "email", campaign }]);

    const attempt = randomUUID();
    const routed = await submit("routed@example.test", "launch", true, true, attempt);
    assert.ok(routed);
    assert.equal(await submit("routed@example.test", "launch", true, true, attempt), routed);
    const optedOut = await submit("private@example.test", "launch", true, false);
    assert.ok(optedOut);
    const later = await submit("private@example.test", "launch", false, true);
    await db.query("update lead_assessment_leads set created_at = now() - interval '1 second' where id = $1", [optedOut]);
    assert.ok(later);
    const otherCampaign = await submit("routed@example.test", "partners", true, false);
    await submit("direct@example.test", "", false, true);
    await submit("foreign@example.test", "launch", false, true, randomUUID(), other);
    assert.equal(await value("select count(*)::int value from lead_assessment_crm_deliveries where assessment_id = $1", [reportAssessment]), 1);

    assert.equal(await booking("launch-confirmed", "confirmed", first, routed, undefined, reportAssessment), true);
    assert.equal(await booking("partners-cancelled", "confirmed", first, otherCampaign, undefined, reportAssessment), true);
    assert.equal(await booking("partners-cancelled", "cancelled", second, null, undefined, reportAssessment), true);
    const claim = async () => (await db.query<{ lead_id: string; attempts: number; lease_id: string; url: string; payload: {
      event_id: string; is_test: boolean; assessment: { id: string }; attribution: { campaign: string };
    } }>("select * from bk_claim_assessment_crm_deliveries($1)", [routed])).rows;
    const [delivery] = await claim();
    assert.equal(delivery.lead_id, routed);
    assert.equal(delivery.url, zapier);
    assert.equal(delivery.payload.event_id, routed);
    assert.equal(delivery.payload.assessment.id, reportAssessment);
    assert.equal(delivery.payload.is_test, false);
    assert.equal(delivery.payload.attribution.campaign, "launch");
    assert.deepEqual(await claim(), []);
    await db.query("update lead_assessment_crm_deliveries set available_at = now() where lead_id = $1", [routed]);
    const [retry] = await claim();
    assert.equal(retry.attempts, 2);
    assert.equal(retry.payload.event_id, delivery.payload.event_id);
    assert.notEqual(retry.lease_id, delivery.lease_id);
    assert.equal(await configure(owner, zapier), true);
    assert.equal(await value("select count(*)::int value from lead_assessment_crm_deliveries where lead_id = $1", [routed]), 1);
    assert.equal(await configure(owner, "https://hooks.zapier.com/hooks/catch/123456/new-hook/"), true);
    assert.deepEqual(await claim(), []);

    await db.exec("set role authenticated");
    await actor(owner);
    await assert.rejects(db.query("select url from lead_assessment_crm_webhooks"), /permission denied/);
    await assert.rejects(claim(), /permission denied/);
    const rows = (await db.query<{ value: unknown }>(
      "select to_jsonb(r) as value from bk_assessment_campaign_report($1) r order by campaign", [reportAssessment])).rows;
    assert.deepEqual(rows.map(({ value }) => value), [
      { assessment_id: reportAssessment, assessment_title: "Agency Assessment", campaign: "", leads: 1, qualified: 0, bookings: 0 },
      { assessment_id: reportAssessment, assessment_title: "Agency Assessment", campaign: "launch", leads: 2, qualified: 1, bookings: 1 },
      { assessment_id: reportAssessment, assessment_title: "Agency Assessment", campaign: "partners", leads: 1, qualified: 1, bookings: 0 },
    ]);
    assert.deepEqual((await db.query("select * from bk_assessment_campaign_report($1)", [other])).rows, []);
    await actor(stranger);
    assert.deepEqual((await db.query("select * from bk_assessment_campaign_report($1)", [reportAssessment])).rows, []);
  });

  await t.test("native CRM keeps notes, follow-ups and bookings with the assessment contact across submissions", async () => {
    await db.exec("set role service_role");
    const leadAssessment = randomUUID();
    const secondAssessment = randomUUID();
    await db.query(`insert into lead_assessments(id,user_id,draft) values ($1,$3,'{"title":"Lead workspace"}'),($2,$3,'{"title":"Other assessment"}')`,
      [leadAssessment, secondAssessment, owner]);
    await db.query("select bk_publish_assessment($1,$2,true), bk_publish_assessment($3,$2,true)", [leadAssessment, owner, secondAssessment]);
    const submit = (target: string, consent: boolean, name: string) => value<string>(
      `select bk_capture_assessment_lead(id,revision,gen_random_uuid(),$3,'prospect@sample.test','Sample Company',$2,$4,22,true,'{}') value
        from lead_assessments where id = $1`, [target, consent, name, answers]);
    const original = await submit(leadAssessment, true, "First submission");
    assert.ok(original);
    assert.equal(await booking("crm-booking", "confirmed", first, original, undefined, leadAssessment), true);

    await db.exec("reset role");
    await db.exec(await readFile(new URL("../supabase/migrations/20261211155734_internal_lead_crm.sql", import.meta.url), "utf8"));
    await db.exec("set role authenticated");
    await actor(owner);
    const detail = (lead: string) => value<{ id: string; stage: string; consent: boolean; booked: boolean; follow_up_on: string | null;
      last_follow_up_at: string | null }>("select to_jsonb(c) value from bk_crm_lead($1) c", [lead]);
    assert.equal((await detail(original))?.stage, "new");
    assert.equal((await detail(original))?.booked, true);
    await assert.rejects(db.query("insert into lead_assessment_crm_records(assessment_id, user_id, email) values ($1,$2,'prospect@sample.test')",
      [leadAssessment, owner]), /permission denied/);

    await db.exec("set role service_role");
    const save = (lead: string, actor: string, stage: string, date: string) => value<boolean>(
      "select bk_update_crm_lead($1,$2,$3,$4) value", [lead, actor, stage, date]);
    const complete = (lead: string, actor: string, date: string) => value<boolean>(
      "select bk_complete_crm_follow_up($1,$2,$3) value", [lead, actor, date]);
    const note = randomUUID();
    const addNote = (lead: string, actor: string) => value<boolean>("select bk_add_crm_lead_note($1,$2,$3,'Discussed workflow.') value", [lead, actor, note]);
    assert.equal(await save(original, stranger, "won", "2027-01-03"), false);
    assert.equal(await addNote(original, stranger), false);
    assert.equal(await save(original, owner, "contacted", "2027-01-03"), true);
    assert.equal(await addNote(original, owner), true);
    assert.equal(await addNote(original, owner), true);
    await db.query("update lead_assessment_leads set created_at = now() - interval '1 day' where id = $1", [original]);
    const latest = await submit(leadAssessment, false, "Latest submission");
    const otherAssessmentLead = await submit(secondAssessment, true, "Separate assessment");
    assert.ok(latest);
    assert.ok(otherAssessmentLead);

    await db.exec("set role authenticated");
    await actor(owner);
    const contacts = (await db.query<{ id: string }>("select id from bk_crm_leads('SAMPLE COMPANY','contacted',true,null)")).rows;
    assert.deepEqual(contacts, [{ id: latest }]);
    assert.equal((await detail(original))?.id, latest);
    assert.equal((await detail(latest))?.consent, false);
    assert.equal((await detail(latest))?.booked, true);
    assert.equal((await detail(latest))?.follow_up_on, "2027-01-03");
    assert.equal((await detail(otherAssessmentLead))?.stage, "new");
    assert.deepEqual((await db.query("select body from bk_crm_lead_notes($1)", [latest])).rows, [{ body: "Discussed workflow." }]);
    assert.deepEqual((await db.query("select body from bk_crm_lead_notes($1)", [otherAssessmentLead])).rows, []);
    await assert.rejects(complete(latest, owner, "2027-01-03"), /permission denied/);
    await actor(stranger);
    assert.equal(await detail(latest), undefined);
    assert.deepEqual((await db.query("select body from bk_crm_lead_notes($1)", [latest])).rows, []);
    assert.deepEqual((await db.query("select stage from lead_assessment_crm_records where assessment_id = $1", [leadAssessment])).rows, []);

    await db.exec("set role service_role");
    assert.equal(await save(latest, owner, "in_progress", "2027-01-04"), true);
    assert.equal(await complete(latest, owner, "2027-01-03"), false);
    assert.equal(await complete(latest, stranger, "2027-01-04"), false);
    assert.equal(await complete(latest, owner, "2027-01-04"), true);
    assert.equal(await booking("crm-booking", "cancelled", second, null, undefined, leadAssessment), true);
    await db.exec("set role authenticated");
    await actor(owner);
    const completed = await detail(latest);
    assert.equal(completed?.stage, "in_progress");
    assert.equal(completed?.follow_up_on, null);
    assert.ok(completed?.last_follow_up_at);
    assert.equal(completed?.booked, false);
    assert.deepEqual((await db.query("select id from bk_crm_leads('','in_progress',true,$1)", [leadAssessment])).rows, []);
  });

  await t.test("follow-up email history enforces consent, ownership, idempotency and delivery order", async () => {
    await db.exec("reset role");
    await db.exec(await readFile(new URL("../supabase/migrations/20261211162013_lead_follow_up_email.sql", import.meta.url), "utf8"));
    await db.exec("set role service_role");
    const assess = randomUUID();
    await db.query(`insert into lead_assessments(id,user_id,draft) values($1,$2,'{"title":"Follow-up assessment"}')`, [assess, owner]);
    await db.query("select bk_publish_assessment($1,$2,true)", [assess, owner]);
    const address = "prospect-email@example.test";
    const submit = (consent: boolean) => value<string>(`select bk_capture_assessment_lead(id,revision,gen_random_uuid(),'Email Prospect',
      $2,'Example Company',$3,$4,22,true,'{}') value from lead_assessments where id = $1`, [assess, address, consent, answers]);
    const lead = await submit(true);
    assert.ok(lead);
    const id = randomUUID();
    const queue = (message: string, connectionUser = owner, leadId = lead, body = "Thanks for your time.") => value<boolean>(
      "select bk_queue_lead_email($1,$2,$3,'followup@example.test','agent@example.test','Next steps',$4) value", [leadId, connectionUser, message, body]);
    assert.equal(await queue(id, stranger), false);
    assert.equal(await queue(id), true);
    assert.equal(await queue(id), true);
    assert.equal(await queue(id, owner, lead, "Different content"), false);
    assert.equal(await value("select count(*)::int value from lead_assessment_emails where assessment_id = $1", [assess]), 1);
    const note = randomUUID();
    await db.query("select bk_add_crm_lead_note($1,$2,$3,'Discussed the assessment.')", [lead, owner, note]);
    const claim = async (message: string) => (await db.query<{ id: string; lease_id: string; attempts: number; to_email: string; reply_to_email: string }>(
      "select * from bk_claim_lead_emails($1)", [message])).rows;
    const [message] = await claim(id);
    assert.equal(message.id, id);
    assert.equal(message.to_email, address);
    assert.equal(message.reply_to_email, "agent@example.test");
    assert.deepEqual(await claim(id), []);

    const provider = randomUUID();
    const event = (status: string, at: string, recipient = address, tag: string | null = id) => value<boolean>(
      "select bk_record_lead_email_event($1,$2,$3,$4,$5) value", [tag, provider, recipient, status, at]);
    assert.equal(await event("delivered", second, "other@example.test"), false);
    assert.equal(await event("delivered", second), true);
    assert.equal(await event("delivered", second), false);
    assert.equal(await event("sent", first, address, null), false);
    assert.equal(await event("delayed", third, address, null), false);
    assert.equal(await value("select provider_email_id value from lead_assessment_emails where id = $1", [id]), provider);

    const retry = randomUUID();
    assert.equal(await queue(retry), true);
    const [beforeRetry] = await claim(retry);
    await db.query("update lead_assessment_emails set available_at = now() where id = $1", [retry]);
    const [afterRetry] = await claim(retry);
    assert.equal(afterRetry.id, beforeRetry.id);
    assert.equal(afterRetry.attempts, 2);
    assert.notEqual(afterRetry.lease_id, beforeRetry.lease_id);

    const revoked = randomUUID();
    assert.equal(await queue(revoked), true);
    await assert.rejects(queue(randomUUID()), /follow-up email limit/);
    await db.query("update lead_assessment_leads set created_at = now() - interval '1 second' where id = $1", [lead]);
    const recent = await submit(false);
    assert.ok(recent);
    await assert.rejects(queue(randomUUID(), owner, lead), /agree to contact/);
    assert.deepEqual(await claim(revoked), []);
    assert.equal(await value("select status value from lead_assessment_emails where id = $1", [revoked]), "failed");

    await db.exec("set role authenticated");
    await actor(owner);
    const entries = (await db.query("select id, kind, subject, body, status from bk_crm_lead_history($1) where id in ($2,$3) order by kind", [recent, note, id])).rows;
    assert.deepEqual(entries, [
      { id, kind: "email", subject: "Next steps", body: "Thanks for your time.", status: "delivered" },
      { id: note, kind: "note", subject: null, body: "Discussed the assessment.", status: null },
    ]);
    await assert.rejects(claim(id), /permission denied/);
    await assert.rejects(db.query("select provider_email_id from lead_assessment_emails"), /permission denied/);
    await actor(stranger);
    assert.deepEqual((await db.query("select id from bk_crm_lead_history($1)", [lead])).rows, []);
  });
});
