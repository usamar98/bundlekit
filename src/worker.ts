import { setTimeout as delay } from "node:timers/promises";
import { required, settings } from "./lib/config";
import { rpc, type Job } from "./server/db";
import { maintainGenerationQueue } from "./server/generation-queue";
import { closeBrowser } from "./server/render";
import { serviceSupabaseConfig } from "./server/supabase-config";
import { runGenerationJob } from "./workflows/generation";

const stop = new AbortController();
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => stop.abort());

async function main() {
  serviceSupabaseConfig();
  required("OPENAI_API_KEY");
  required("OPENAI_MODEL");
  console.info("[worker] Listening for BundleKit AI generation jobs");
  let nextMaintenance = 0;
  while (!stop.signal.aborted) {
    if (Date.now() >= nextMaintenance) {
      nextMaintenance = Date.now() + 45_000;
      try { await maintainGenerationQueue(); }
      catch (error) { console.error("[worker] Maintenance could not finish", error instanceof Error ? error.name : "UnknownError"); }
    }
    try {
      const [job] = await rpc<Job[]>("bk_claim", {});
      if (job) { await runGenerationJob(job); continue; }
    } catch (error) {
      console.error("[worker] Queue is unavailable", error instanceof Error ? error.name : "UnknownError");
    }
    await delay(settings.workerPoll, null, { signal: stop.signal }).catch(() => {});
  }
  await closeBrowser();
}

main().catch((error: Error) => { console.error(error.message); process.exitCode = 1; });
