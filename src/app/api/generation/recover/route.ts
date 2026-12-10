import { handleCallback } from "@vercel/queue";
import { maintainGenerationQueue, pendingGenerations } from "@/server/generation-queue";
import { startGeneration } from "@/server/start-generation";

const recover = handleCallback(async (_message, metadata) => {
  if (process.env.VERCEL_ENV !== "production" || metadata.topicName !== "bundlekit-generation-recovery") return;
  await maintainGenerationQueue().catch((error: unknown) => {
    console.error("[generation] Queue maintenance failed", error instanceof Error ? error.name : "UnknownError");
  });
  const jobs = (await pendingGenerations()).filter((job) => job.attempts < job.max_attempts);
  for (let offset = 0; offset < jobs.length; offset += 10) {
    const results = await Promise.allSettled(jobs.slice(offset, offset + 10).map(({ id }) => startGeneration(id)));
    if (results.some((result) => result.status === "rejected")) throw new Error("Could not dispatch every pending generation job.");
  }
});

export function POST(request: Request) {
  return recover(request);
}
