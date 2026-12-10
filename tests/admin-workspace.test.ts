import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

test("admin test campaigns and account visibility require the database role", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    create schema storage;
    create table auth.users(
      id uuid primary key, email text, created_at timestamptz default now(), email_confirmed_at timestamptz,
      last_sign_in_at timestamptz, banned_until timestamptz, raw_app_meta_data jsonb, encrypted_password text
    );
    create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth to authenticated;
    create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint);
  `);
  for (const migration of ["20261209221948_bundlekit.sql", "20261210101550_admin_workspace.sql"]) {
    await db.exec(await readFile(new URL(`../supabase/migrations/${migration}`, import.meta.url), "utf8"));
  }

  const administrator = randomUUID();
  const customer = randomUUID();
  await db.query(`insert into auth.users(id,email,created_at,email_confirmed_at,raw_app_meta_data,encrypted_password)
    values ($1,'operator@example.com',now() - interval '1 hour',now(),'{"provider":"email","internal":"private fixture"}','private fixture'),
      ($2,'customer@example.com',now(),null,'{"provider":"email"}','private fixture')`, [administrator, customer]);
  await db.query("insert into public.admin_roles(user_id) values ($1)", [administrator]);
  await db.exec("set role service_role");

  const query = async <T>(sql: string, bindings: unknown[] = []) => {
    const response = await db.query<{ result: T }>(sql, bindings);
    assert.ok(response.rows.length);
    return response.rows[0].result;
  };
  const createPreview = async (owner: string) => {
    const project = await query<string>("select bk_create_project($1,$2,$3,null) as result", [owner, { topic: "Test campaign", mode: "campaign" }, ["guide"]]);
    await db.query("insert into public.campaign_briefs(project_id,user_id,content,approved_at) values ($1,$2,'{}',now())", [project, owner]);
    await db.query("update public.projects set preview='{}' where id=$1", [project]);
    return project;
  };

  const adminProject = await createPreview(administrator);
  const customerProject = await createPreview(customer);
  await db.query("select bk_configure($1,$2,'luxury','letter',null,true,array['guide'])", [administrator, adminProject]);
  const enqueue = (user: string, project: string, key = randomUUID()) =>
    query<string>("select bk_enqueue_admin_test($1,$2,$3) as result", [user, project, key]);

  await assert.rejects(enqueue(customer, customerProject), /Administrator access required/);
  await assert.rejects(enqueue(administrator, customerProject), /Project not found/);
  await assert.rejects(db.query("select bk_enqueue($1,$2,'campaign',$3,'{}',3,2,8)", [customer, customerProject, randomUUID()]), /need a project credit/);
  const key = randomUUID();
  const id = await enqueue(administrator, adminProject, key);
  assert.equal(await enqueue(administrator, adminProject, key), id);
  assert.equal(await enqueue(administrator, adminProject), id);
  assert.equal(await query("select reserved_plan as result from public.generation_jobs where id=$1", [id]), "agency");
  assert.equal(await query("select credit_order_id as result from public.generation_jobs where id=$1", [id]), null);
  assert.equal(await query("select count(*)::int as result from public.credit_transactions"), 0);
  assert.equal(await query("select count(*)::int as result from public.orders"), 0);
  assert.equal(await query("select credits as result from public.profiles where user_id=$1", [administrator]), 0);
  const lease = await query<string>("select lease_token as result from bk_claim()");
  assert.equal(await query("select bk_finish($1,$2,$3) as result", [id, lease, { assets: [{ kind: "guide", content: {} }], outline: {} }]), true);
  assert.equal(await query("select plan as result from public.projects where id=$1", [adminProject]), "agency");
  assert.equal(await query("select count(*)::int as result from public.audit_logs where event='admin_test_campaign_queued'"), 1);

  await db.query("select bk_save_brand($1,null,'{}')", [administrator]);
  await db.query("select bk_save_brand($1,null,'{}')", [administrator]);
  await db.query("select bk_save_brand($1,null,'{}')", [customer]);
  await assert.rejects(db.query("select bk_save_brand($1,null,'{}')", [customer]), /brand kit limit/);

  await assert.rejects(db.query("select bk_admin_users($1,'',0,25)", [customer]), /Administrator access required/);
  await assert.rejects(db.query("select bk_admin_user_details($1,$2)", [customer, customer]), /Administrator access required/);
  const all = await query<{ email: string }[]>("select bk_admin_users($1,'',0,25) as result", [administrator]);
  assert.deepEqual(all.map((item) => item.email), ["customer@example.com", "operator@example.com"]);
  const search = await query<{ id: string }[]>("select bk_admin_users($1,$2,0,25) as result", [administrator, "CUSTOMER@"]);
  assert.deepEqual(search.map((item) => item.id), [customer]);
  const details = await query<{ account: Record<string, unknown>; projects: { complimentary: boolean }[] }>(
    "select bk_admin_user_details($1,$1) as result", [administrator],
  );
  assert.equal(details.account.provider, "email");
  assert.equal(details.projects[0].complimentary, true);
  assert.ok(!JSON.stringify(details).includes("private fixture"));
  const stats = await query<{ test_campaigns: number; generated: number; revenue_cents: number }>(
    "select bk_admin_metrics($1) as result", [administrator],
  );
  assert.equal(stats.test_campaigns, 1);
  assert.equal(stats.generated, 0);
  assert.equal(stats.revenue_cents, 0);

  await db.exec("set role authenticated");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [customer]);
  await assert.rejects(db.query("select bk_admin_users($1,'',0,25)", [administrator]), /permission denied/);
  await assert.rejects(db.query("select bk_admin_user_details($1,$2)", [administrator, customer]), /permission denied/);
  await assert.rejects(db.query("select bk_enqueue_admin_test($1,$2,$3)", [administrator, adminProject, randomUUID()]), /permission denied/);
  assert.equal(await query("select count(*)::int as result from public.projects where user_id=$1", [administrator]), 0);
});
