import { handleCallback } from "@vercel/queue";
import { deliverAssessmentCrmLeads } from "@/server/assessment-crm";
import { maintainGenerationQueue, pendingGenerations } from "@/server/generation-queue";
import { deliverLeadEmails } from "@/server/lead-email";
import { startGeneration } from "@/server/start-generation";

async function recoverGenerations() {
  await maintainGenerationQueue().catch((error: unknown) => {
    console.error("[generation] Queue maintenance failed", error instanceof Error ? error.name : "UnknownError");
  });
  const jobs = (await pendingGenerations()).filter((job) => job.attempts < job.max_attempts);
  for (let offset = 0; offset < jobs.length; offset += 10) {
    const results = await Promise.allSettled(jobs.slice(offset, offset + 10).map(({ id }) => startGeneration(id)));
    if (results.some((result) => result.status === "rejected")) throw new Error("Could not dispatch every pending generation job.");
  }
}

const recover = handleCallback(async (_message, metadata) => {
  if (process.env.VERCEL_ENV !== "production" || metadata.topicName !== "bundlekit-generation-recovery") return;
  const [generation, crm, email] = await Promise.allSettled([recoverGenerations(), deliverAssessmentCrmLeads(), deliverLeadEmails()]);
  if (generation.status === "rejected") throw generation.reason;
  if (crm.status === "rejected") throw crm.reason;
  if (email.status === "rejected") throw email.reason;
});

export function POST(request: Request) {
  return recover(request);
}
