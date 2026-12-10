import { start } from "workflow/api";
import { generationWorkflow } from "@/workflows/generation";

export async function startGeneration(jobId: string) {
  const run = await start(generationWorkflow, [jobId]);
  console.info(`[generation] Started workflow ${run.runId} for job ${jobId}`);
}
