import assert from "node:assert/strict";
import { test } from "node:test";
import type { Job } from "../src/server/db";
import { runGenerationJob } from "../src/workflows/generation";

test("brief jobs report exhausted OpenAI credits without treating them as a temporary rate limit", async (t) => {
  const config = {
    NEXT_PUBLIC_SUPABASE_URL: "https://supabase.test",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_fixture",
    OPENAI_API_KEY: "fixture-key",
    OPENAI_MODEL: "fixture-model",
    OPENAI_BASE_URL: "https://openai.test/v1",
  };
  for (const [key, value] of Object.entries(config)) {
    const previous = process.env[key];
    process.env[key] = value;
    t.after(() => {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    });
  }

  const job: Job = {
    id: "958a4f22-4e81-4aaf-a773-20e120ca167e", project_id: "da12e4ff-de42-414f-8039-5a2261d78d8e", user_id: "096711a3-f1b1-43d8-a3db-4d1fcb288b75",
    kind: "brief", status: "processing", attempts: 1, max_attempts: 2, input: {}, progress: "Preparing the project", error: null,
    lease_token: "1d1e7a45-d309-40f5-8b27-4ba92fe988b1", reserved_plan: null,
  };
  const failures: { p_retry: boolean; p_error: string }[] = [];
  let providerError: { code?: string; message: string };
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (url.hostname === "openai.test") {
      assert.equal(url.pathname, "/v1/responses");
      return Response.json({ error: providerError }, { status: 429, headers: { "x-should-retry": "false" } });
    }
    assert.equal(url.hostname, "supabase.test");
    switch (url.pathname) {
      case "/rest/v1/rpc/bk_heartbeat":
        return Response.json(true);
      case "/rest/v1/rpc/bk_fail":
        failures.push(await request.json());
        return Response.json(true);
      case "/rest/v1/projects":
        return Response.json([{ input: { business: "BundleKit test" }, brand_id: null, theme: "minimal", paper: "letter", white_label: false }]);
      case "/rest/v1/project_sources":
      case "/rest/v1/campaign_briefs":
      case "/rest/v1/project_assets":
      case "/rest/v1/file_cleanup":
        return Response.json([]);
      default:
        throw new Error(`Unexpected test request ${url.pathname}`);
    }
  });

  providerError = { code: "credit_balance_exhausted", message: "Unofficial billing response details" };
  assert.equal(await runGenerationJob(job), false);
  assert.equal(failures.at(-1)?.p_retry, false);
  assert.match(failures.at(-1)?.p_error ?? "", /OpenAI API account is out of credits/);
  assert.doesNotMatch(failures.at(-1)?.p_error ?? "", /Unofficial billing response details/);

  providerError = { message: "You have no credits remaining." };
  assert.equal(await runGenerationJob(job), false);
  assert.equal(failures.at(-1)?.p_retry, false);
  assert.match(failures.at(-1)?.p_error ?? "", /OpenAI API account is out of credits/);

  providerError = { code: "rate_limit_exceeded", message: "Rate limit reached for this model." };
  assert.equal(await runGenerationJob(job), true);
  assert.equal(failures.at(-1)?.p_retry, true);
  assert.equal(failures.at(-1)?.p_error, "This brief could not be completed. You can retry from this project.");
});
