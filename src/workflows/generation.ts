import OpenAI from "openai";
import { FatalError } from "workflow";
import { availableFormats, type AssetKind } from "@/lib/catalog";
import { assetKindSchema, exportSchema, type ExportRequest, type Outline } from "@/lib/schemas";
import { generateAsset, generateBrief, generateOutline, generatePreview, openAIProvider, regenerateSection } from "@/server/ai";
import { db, rpc, verifyData, type Job } from "@/server/db";
import { exportSelector, fingerprint, type RenderAsset, type RenderContext } from "@/server/export-cache";
import { claimGeneration, exportBucket, exportPath } from "@/server/generation-queue";
import { getInputs, getProject } from "@/server/project-data";
import { makeRenderer } from "@/server/render";

const openAIBillingNotice = "The OpenAI API account is out of credits or has reached its spending limit. Ask the workspace administrator to check OpenAI billing, then retry.";
const openAIBillingCodes = ["credit_balance_exhausted", "insufficient_quota", "billing_hard_limit_reached"];

function heartbeat(job: Job, progress: string | null) {
  return rpc<boolean>("bk_heartbeat", { p_job: job.id, p_lease: job.lease_token, p_progress: progress });
}

async function checkLease(job: Job, progress: string | null) {
  if (!await heartbeat(job, progress)) throw new Error("The generation lease ended.");
}

async function withLease<T>(job: Job, progress: string, work: () => Promise<T>) {
  await checkLease(job, progress);
  const timer = setInterval(() => void heartbeat(job, null).catch(() => {}), 25_000);
  try {
    return await work();
  } catch (error) {
    if (error instanceof OpenAI.APIError) {
      const billingBlocked = openAIBillingCodes.includes(error.code ?? "") || error.type === "insufficient_quota"
        || /\bno credits remaining\b/i.test(error.message);
      if (error.status === 429 && billingBlocked) {
        throw new FatalError(openAIBillingNotice);
      }
      if ((error.status ?? 500) < 429) throw new FatalError("OpenAI rejected a generation request.");
    }
    throw error;
  } finally {
    clearInterval(timer);
  }
}

async function loadProject(job: Job) {
  const client = db();
  const project = await getProject(client, job.project_id, job.user_id);
  if (!project) throw new FatalError("The project was removed.");
  const { brief, sources, rows, style } = await getInputs(client, project);
  return { project, brief, sources, rows, style };
}

function approvedCampaign({ project, brief, sources }: Awaited<ReturnType<typeof loadProject>>) {
  if (!brief?.approved_at) throw new FatalError("This job requires an approved brief.");
  return { input: project.input, brief: brief.content, sources };
}

function provider(job: Job) {
  const client = db();
  return openAIProvider(async (stage, usage) => {
    verifyData(await client.from("generation_usage").insert({
      user_id: job.user_id, project_id: job.project_id, job_id: job.id, stage, model: usage.model,
      input_tokens: usage.input, output_tokens: usage.output, estimated_usd: usage.estimatedUsd,
    }));
  });
}

async function claim(jobId: string, lease: string) {
  "use step";
  return claimGeneration(jobId, lease);
}

async function writeBrief(job: Job) {
  "use step";
  return withLease(job, "Drafting the campaign strategy", async () => {
    const { project, sources } = await loadProject(job);
    return generateBrief(provider(job), { input: project.input, sources });
  });
}
writeBrief.maxRetries = 0;

async function writePreview(job: Job) {
  "use step";
  return withLease(job, "Writing two sample pages and a cover", async () => {
    return generatePreview(provider(job), approvedCampaign(await loadProject(job)));
  });
}
writePreview.maxRetries = 0;

async function planCampaign(job: Job) {
  "use step";
  return withLease(job, "Planning the campaign narrative", async () => {
    if (!job.reserved_plan) throw new FatalError("Generation has no reserved project credit.");
    const inputs = await loadProject(job);
    const { selected } = inputs.project;
    const outline = await generateOutline(provider(job), approvedCampaign(inputs), selected);
    return { selected, outline, plan: job.reserved_plan };
  });
}
planCampaign.maxRetries = 0;

async function writeAsset(job: Job, kind: AssetKind, outline: Outline, position: number, total: number) {
  "use step";
  return withLease(job, `Writing asset ${position} of ${total}: ${kind}`, async () => ({
    kind, content: await generateAsset(provider(job), approvedCampaign(await loadProject(job)), outline, kind),
  }));
}
writeAsset.maxRetries = 0;

async function rewriteAssetSection(job: Job) {
  "use step";
  return withLease(job, "Rewriting the selected section", async () => {
    const inputs = await loadProject(job);
    const kind = assetKindSchema.parse(job.input.asset);
    const original = inputs.rows.find((row) => row.kind === kind);
    const index = Number(job.input.section);
    if (!original?.content.sections[index] || original.revision !== job.input.revision) {
      throw new FatalError("This section changed before regeneration.");
    }
    const revised = await regenerateSection(provider(job), approvedCampaign(inputs), inputs.project.outline, kind,
      original.content, original.content.sections[index]);
    return { ...original.content, sections: original.content.sections.map((section, i) => i === index ? revised : section) };
  });
}
rewriteAssetSection.maxRetries = 0;

async function renderFile(job: Job, campaignFile?: ExportRequest, generated?: RenderAsset[]) {
  "use step";
  const request = campaignFile ?? exportSchema.parse(job.input);
  return withLease(job, `Rendering ${request.format.toUpperCase()} for ${request.asset}`, async () => {
    const inputs = await loadProject(job);
    approvedCampaign(inputs);
    const plan = generated ? job.reserved_plan : inputs.project.plan;
    if (!plan) throw new FatalError("The project is locked.");
    const context: RenderContext = {
      style: inputs.style, assets: generated ?? inputs.rows.map(({ kind, content }) => ({ kind, content })),
      sources: inputs.sources.map(({ label }) => label),
    };
    const file = await makeRenderer(context).render(request, plan);
    const selector = exportSelector(request);
    const path = `${exportPath(job)}${selector.replaceAll(":", "-")}-${file.filename}`;
    await checkLease(job, `Saving ${file.filename}`);
    const client = db();
    verifyData(await client.from("file_cleanup").upsert({
      path, not_before: new Date(Date.now() + 86_400_000).toISOString(),
    }, { onConflict: "path", ignoreDuplicates: true }));
    // All retries of this step write to the same path under the same lease.
    verifyData(await client.storage.from(exportBucket).upload(path, file.bytes, { contentType: file.mime, upsert: true }));
    return { asset_kind: request.asset, selector, revision: fingerprint(context, request), path,
      filename: file.filename, mime: file.mime, bytes: file.bytes.length };
  });
}
renderFile.maxRetries = 1;

async function deliver(job: Job, result: object) {
  "use step";
  if (await rpc<boolean>("bk_finish", { p_job: job.id, p_lease: job.lease_token, p_result: result })) {
    console.info(`[generation] ${job.kind} completed (${job.id})`);
    return;
  }
  const stillOwned = verifyData(await db().from("generation_jobs").select("id").eq("id", job.id)
    .eq("status", "processing").eq("lease_token", job.lease_token).maybeSingle());
  if (stillOwned) throw new Error("The generation lease ended before delivery.");
}

async function fail(job: Job, retry: boolean, notice?: string) {
  "use step";
  const message = notice ?? (job.kind === "campaign"
    ? "Campaign delivery failed. Your reserved credit is restored if the job stops. You can retry from this project."
    : `This ${job.kind} could not be completed. You can retry from this project.`);
  if (!await rpc<boolean>("bk_fail", { p_job: job.id, p_lease: job.lease_token, p_error: message, p_retry: retry })) return false;
  // The same transaction that delivers files removes their cleanup records.
  const cleanup = await db().from("file_cleanup").update({ not_before: new Date().toISOString() }).like("path", `${exportPath(job)}%`);
  if (cleanup.error) console.error(`[generation] Could not schedule file cleanup (${job.id})`);
  return retry && job.attempts < job.max_attempts;
}

export async function runGenerationJob(job: Job): Promise<boolean> {
  try {
    let result: object;
    switch (job.kind) {
      case "brief":
        result = { brief: await writeBrief(job) };
        break;
      case "preview":
        result = { preview: await writePreview(job) };
        break;
      case "campaign": {
        const { selected, outline, plan } = await planCampaign(job);
        const generated: RenderAsset[] = [];
        for (const [index, kind] of selected.entries()) {
          generated.push(await writeAsset(job, kind, outline, index + 1, selected.length));
        }
        const files = [];
        for (const { kind } of generated) {
          const format = availableFormats(kind, plan)[0];
          const relevant = generated.filter((asset) => asset.kind === kind || (kind === "visual" && asset.kind === "guide"));
          for (let image = 1; image <= (kind === "visual" ? 4 : 1); image++) {
            files.push(await renderFile(job, { asset: kind, format, ratio: "square", image }, relevant));
          }
        }
        result = { assets: generated, outline, files };
        break;
      }
      case "regenerate":
        result = { content: await rewriteAssetSection(job) };
        break;
      case "export":
        result = { files: [await renderFile(job)] };
        break;
    }
    await deliver(job, result);
    return false;
  } catch (error) {
    console.error(`[generation] ${job.kind} attempt ${job.attempts} failed (${job.id}, ${error instanceof Error ? error.name : "UnknownError"})`);
    // Workflow wraps exhausted step retries and keeps the original error as its cause.
    const fatal = FatalError.is(error);
    const retry = !fatal || error.cause !== undefined;
    const notice = fatal && error.message === openAIBillingNotice ? openAIBillingNotice : undefined;
    return fail(job, retry, notice);
  }
}

export async function generationWorkflow(jobId: string) {
  "use workflow";
  // A replay generates the same token. Separate runs compete for the Supabase job lease.
  let retry: boolean;
  do {
    const job = await claim(jobId, crypto.randomUUID());
    if (!job) return;
    retry = await runGenerationJob(job);
  } while (retry);
}
