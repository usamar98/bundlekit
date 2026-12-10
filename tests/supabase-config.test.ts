import assert from "node:assert/strict";
import { test } from "node:test";
import { publicSupabaseConfig, serviceSupabaseConfig, supabaseAuthMessage } from "../src/server/supabase-config";

const url = "https://example-project.supabase.co";
const legacyKey = (role: string) => `fixture.${Buffer.from(JSON.stringify({ role })).toString("base64url")}.fixture`;

test("Supabase connection reads production variables at request time and validates the public key", () => {
  assert.deepEqual(publicSupabaseConfig({ NEXT_PUBLIC_SUPABASE_URL: ` ${url} `, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: " sb_publishable_fixture " }),
    { url, key: "sb_publishable_fixture" });
  assert.deepEqual(publicSupabaseConfig({ SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_ANON_KEY: legacyKey("anon") }),
    { url, key: legacyKey("anon") });
  assert.deepEqual(publicSupabaseConfig({ SUPABASE_URL: `'${url}'`, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="sb_publishable_fixture"' }),
    { url, key: "sb_publishable_fixture" });
  assert.deepEqual(publicSupabaseConfig({ SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "invalid_key", NEXT_PUBLIC_SUPABASE_ANON_KEY: legacyKey("anon") }),
    { url, key: legacyKey("anon") });
  assert.match(publicSupabaseConfig({}).error ?? "", /NEXT_PUBLIC_SUPABASE_URL/);
  assert.match(publicSupabaseConfig({ NEXT_PUBLIC_SUPABASE_URL: url }).error ?? "", /NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY/);
  assert.match(publicSupabaseConfig({ NEXT_PUBLIC_SUPABASE_URL: "example-project.supabase.co", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_fixture" }).error ?? "", /valid Supabase/);
  assert.match(publicSupabaseConfig({ NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_secret_fixture" }).error ?? "", /publishable or legacy anon/);
  assert.match(publicSupabaseConfig({ NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: legacyKey("service_role") }).error ?? "", /publishable or legacy anon/);
});

test("server keys and sign-in errors keep configuration failures distinct", () => {
  assert.deepEqual(serviceSupabaseConfig({ NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: "sb_secret_fixture" }),
    { url, key: "sb_secret_fixture" });
  assert.deepEqual(serviceSupabaseConfig({ SUPABASE_URL: url, SUPABASE_SECRET_KEY: legacyKey("service_role") }),
    { url, key: legacyKey("service_role") });
  assert.deepEqual(serviceSupabaseConfig({ SUPABASE_URL: url, SUPABASE_SECRET_KEY: "'sb_secret_fixture'" }),
    { url, key: "sb_secret_fixture" });
  assert.throws(() => serviceSupabaseConfig({ NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: "sb_publishable_fixture" }), /server secret/);
  const fallback = "Check your email and password.";
  assert.equal(supabaseAuthMessage({ code: "invalid_credentials", message: "Invalid login credentials" }, fallback), fallback);
  assert.match(supabaseAuthMessage({ status: 401, message: "Invalid API key" }, fallback), /same project/);
  assert.match(supabaseAuthMessage({ code: "email_not_confirmed", message: "Email not confirmed" }, fallback), /Confirm your email/);
});
