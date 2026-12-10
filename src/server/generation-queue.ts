import { db, rpc, verifyData, type Job } from "./db";

export const exportBucket = "bundlekit-exports";

export function exportPath(job: Job) {
  return `${job.user_id}/${job.project_id}/${job.lease_token}/`;
}

export async function claimGeneration(jobId: string, lease: string) {
  const jobs = db().from("generation_jobs");
  const job = verifyData(await jobs.select("*").eq("id", jobId).maybeSingle<Job & { lease_until: string | null }>());
  if (!job) return null;

  const now = new Date();
  if (job.status === "processing") {
    // A Workflow step can retry after the claim was committed.
    const active = job.lease_until && new Date(job.lease_until) >= now;
    if (job.lease_token === lease) return active ? job : null;
    if (active) return null;
  }
  if (job.attempts >= job.max_attempts || (job.status !== "queued" && job.status !== "processing")) return null;

  const claim = jobs.update({
    status: "processing", attempts: job.attempts + 1, lease_token: lease,
    lease_until: new Date(now.getTime() + 180_000).toISOString(),
    progress: "Preparing the project", error: null, updated_at: now.toISOString(),
  }).eq("id", jobId).eq("status", job.status).eq("attempts", job.attempts);
  if (job.status === "processing") claim.lt("lease_until", now.toISOString());
  return verifyData(await claim.select("*").maybeSingle<Job>());
}

export async function pendingGenerations() {
  const now = new Date().toISOString();
  return verifyData(await db().from("generation_jobs").select("id, attempts, max_attempts")
    .or(`status.eq.queued,and(status.eq.processing,lease_until.lt.${now})`).order("created_at").limit(40)) ?? [];
}

export async function maintainGenerationQueue() {
  const client = db();
  const now = new Date().toISOString();
  const expired = verifyData(await client.from("generation_jobs").select("id, lease_token, attempts, max_attempts")
    .eq("status", "processing").lt("lease_until", now).limit(100)) ?? [];
  for (const row of expired.filter((row) => row.attempts >= row.max_attempts)) {
    await rpc("bk_fail", {
      p_job: row.id, p_lease: row.lease_token, p_error: "Generation was interrupted. Retry from your project.", p_retry: false,
    });
  }
  const cleanup = verifyData(await client.from("file_cleanup").select("path").lte("not_before", now).order("not_before").limit(30)) ?? [];
  if (cleanup.length) {
    const paths = cleanup.map(({ path }) => path);
    verifyData(await client.storage.from(exportBucket).remove(paths));
    verifyData(await client.from("file_cleanup").delete().in("path", paths));
  }
  verifyData(await client.from("rate_limits").delete().lt("window_start", new Date(Date.now() - 7 * 86_400_000).toISOString()));
}
