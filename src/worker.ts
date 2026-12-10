import { setTimeout as delay } from "node:timers/promises";
import OpenAI from "openai";
import { availableFormats } from "./lib/catalog";
import { settings, required } from "./lib/config";
import { exportSchema, assetKindSchema, type ExportRequest } from "./lib/schemas";
import { generateAsset, generateBrief, generateOutline, generatePreview, openAIProvider, regenerateSection } from "./server/ai";
import { db, rpc, verifyData, type Job } from "./server/db";
import { getInputs, getProject } from "./server/project-data";
import { serviceSupabaseConfig } from "./server/supabase-config";
import { exportSelector, fingerprint, type RenderAsset, type RenderContext } from "./server/export-cache";
import { closeBrowser, makeRenderer, type Rendered } from "./server/render";

const bucket = "bundlekit-exports";
const stop = new AbortController();
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => stop.abort());

function info(error: unknown) {
  return error instanceof Error ? error.name : "UnknownError";
}

async function runJob(job: Job) {
  const client = db();
  const uploaded: string[] = [];
  const heartbeat = (progress: string | null) => rpc<boolean>("bk_heartbeat", { p_job: job.id, p_lease: job.lease_token, p_progress: progress });
  const heartbeatTimer = setInterval(() => void heartbeat(null).catch(() => {}), 25_000);
  const progress = async (message: string) => {
    if (!await heartbeat(message)) throw new Error("The worker lease ended.");
  };
  function ai() {
    return openAIProvider(async (stage, usage) => {
      verifyData(await client.from("generation_usage").insert({
        user_id: job.user_id, project_id: job.project_id, job_id: job.id, stage, model: usage.model,
        input_tokens: usage.input, output_tokens: usage.output, estimated_usd: usage.estimatedUsd,
      }));
    });
  }
  async function store(file: Rendered, render: RenderContext, request: ExportRequest) {
    const selector = exportSelector(request);
    const path = `${job.user_id}/${job.project_id}/${job.lease_token}/${selector.replaceAll(":", "-")}-${file.filename}`;
    await progress(`Saving ${file.filename}`);
    verifyData(await client.from("file_cleanup").insert({ path, not_before: new Date(Date.now() + 86_400_000).toISOString() }));
    uploaded.push(path);
    verifyData(await client.storage.from(bucket).upload(path, file.bytes, { contentType: file.mime, upsert: false }));
    return { asset_kind: request.asset, selector, revision: fingerprint(render, request), path, filename: file.filename, mime: file.mime, bytes: file.bytes.length };
  }

  try {
    const project = await getProject(client, job.project_id, job.user_id);
    if (!project) throw new Error("Project deleted");
    const { sources, brief, rows, style } = await getInputs(client, project);
    const inputs = { input: project.input, sources };
    const context = { ...inputs, brief: brief?.content };
    const render: RenderContext = { style, assets: rows.map(({ kind, content }) => ({ kind, content })), sources: sources.map((s) => s.label) };
    let result: object;

    if (job.kind === "brief") {
      await progress("Drafting the campaign strategy");
      result = { brief: await generateBrief(ai(), inputs) };
    } else {
      if (!brief?.approved_at || !context.brief) throw new Error("This job requires an approved brief.");
      const approved = { ...context, brief: context.brief };
      switch (job.kind) {
        case "preview":
          await progress("Writing two sample pages and a cover");
          result = { preview: await generatePreview(ai(), approved) };
          break;
        case "campaign": {
          const provider = ai();
          if (!job.reserved_plan) throw new Error("Generation has no reserved project credit.");
          await progress("Planning the campaign narrative");
          const outline = await generateOutline(provider, approved, project.selected);
          const generated: RenderAsset[] = [];
          for (const [index, kind] of project.selected.entries()) {
            await progress(`Writing asset ${index + 1} of ${project.selected.length}: ${kind}`);
            generated.push({ kind, content: await generateAsset(provider, approved, outline, kind) });
          }
          render.assets = generated;
          const renderer = makeRenderer(render);
          const files = [];
          for (const { kind } of generated) {
            const format = availableFormats(kind, job.reserved_plan)[0];
            for (let image = 1; image <= (kind === "visual" ? 4 : 1); image++) {
              const request = { asset: kind, format, ratio: "square", image } satisfies ExportRequest;
              await progress(`Rendering ${kind} ${format.toUpperCase()}`);
              files.push(await store(await renderer.render(request, job.reserved_plan), render, request));
            }
          }
          result = { assets: generated, outline, files };
          break;
        }
        case "regenerate": {
          const kind = assetKindSchema.parse(job.input.asset);
          const original = rows.find((row) => row.kind === kind);
          const index = Number(job.input.section);
          if (!original?.content.sections[index] || original.revision !== job.input.revision) throw new Error("This section changed before regeneration.");
          await progress("Rewriting the selected section");
          const revised = await regenerateSection(ai(), approved, project.outline, kind, original.content, original.content.sections[index]);
          result = { content: { ...original.content, sections: original.content.sections.map((section, i) => i === index ? revised : section) } };
          break;
        }
        case "export": {
          const request = exportSchema.parse(job.input);
          if (!project.plan) throw new Error("Project is locked.");
          await progress(`Rendering the ${request.format.toUpperCase()} download`);
          const file = await makeRenderer(render).render(request, project.plan);
          result = { files: [await store(file, render, request)] };
          break;
        }
      }
    }
    if (!await rpc<boolean>("bk_finish", { p_job: job.id, p_lease: job.lease_token, p_result: result })) {
      throw new Error("The job ended before delivery.");
    }
    console.info(`[worker] ${job.kind} completed (${job.id})`);
  } catch (error) {
    const retry = !(error instanceof OpenAI.APIError) || (error.status ?? 500) >= 429;
    const message = job.kind === "campaign"
      ? "Campaign delivery failed. Your reserved credit is restored if the job stops. You can retry from this project."
      : `This ${job.kind} could not be completed. You can retry from this project.`;
    // A request may lose its response after committing. Cleanup rows are removed transactionally on delivery.
    try {
      if (await rpc<boolean>("bk_fail", { p_job: job.id, p_lease: job.lease_token, p_error: message, p_retry: retry }) && uploaded.length) {
        verifyData(await client.from("file_cleanup").update({ not_before: new Date().toISOString() }).in("path", uploaded));
      }
    } catch (settlementError) {
      console.error(`[worker] Failed to settle job ${job.id} (${info(settlementError)})`);
    }
    console.error(`[worker] ${job.kind} attempt ${job.attempts} failed (${job.id}, ${info(error)})`);
  } finally {
    clearInterval(heartbeatTimer);
  }
}

async function maintenance() {
  const client = db();
  const now = new Date().toISOString();
  const expired = verifyData(await client.from("generation_jobs").select("id, lease_token, attempts, max_attempts")
    .eq("status", "processing").lt("lease_until", now).limit(100)) ?? [];
  for (const row of expired.filter((row) => row.attempts >= row.max_attempts)) {
    await rpc("bk_fail", {
      p_job: row.id, p_lease: row.lease_token, p_error: "The worker lost its connection. Retry from your project.", p_retry: false,
    });
  }
  const cleanup = verifyData(await client.from("file_cleanup").select("path").lte("not_before", now).order("not_before").limit(30)) ?? [];
  if (cleanup.length) {
    const paths = cleanup.map(({ path }) => path);
    verifyData(await client.storage.from(bucket).remove(paths));
    verifyData(await client.from("file_cleanup").delete().in("path", paths));
  }
  await client.from("rate_limits").delete().lt("window_start", new Date(Date.now() - 7 * 86_400_000).toISOString());
}

async function main() {
  serviceSupabaseConfig();
  required("OPENAI_API_KEY");
  required("OPENAI_MODEL");
  console.info("[worker] Listening for BundleKit AI generation jobs");
  let nextMaintenance = 0;
  while (!stop.signal.aborted) {
    if (Date.now() >= nextMaintenance) {
      nextMaintenance = Date.now() + 45_000;
      try { await maintenance(); }
      catch (error) { console.error(`[worker] Maintenance could not finish (${info(error)})`); }
    }
    try {
      const [job] = await rpc<Job[]>("bk_claim", {});
      if (job) { await runJob(job); continue; }
    } catch (error) {
      console.error(`[worker] Queue is unavailable (${info(error)})`);
    }
    await delay(settings.workerPoll, null, { signal: stop.signal }).catch(() => {});
  }
  await closeBrowser();
}

main().catch((error: Error) => { console.error(error.message); process.exitCode = 1; });
