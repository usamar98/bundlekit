"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import sharp from "sharp";
import { z } from "zod";
import { availableFormats, plans } from "@/lib/catalog";
import { required, settings } from "@/lib/config";
import { assetKindSchema, assetSelectionSchema, brandSchema, briefSchema, contentSchema, exportSchema, planSchema,
  projectInputSchema, selectionFor, sourceSchema, styleSchema, uuid } from "@/lib/schemas";
import { perform } from "@/server/action-result";
import { isAdministrator, isMissingAdminWorkspace } from "@/server/admin";
import { authClient, mutationAccount, nextPath } from "@/server/auth";
import { db, rpc, UserError, verifyData, type JobKind, type Order } from "@/server/db";
import { cleanText, importDocument, importWebsite } from "@/server/imports";
import { stripeProvider } from "@/server/payments";
import { supabaseAuthMessage } from "@/server/supabase-config";
import { assertExportAccess, getInputs, getProject } from "@/server/project-data";
import { exportSelector, fingerprint } from "@/server/export-cache";
import { startGeneration } from "@/server/start-generation";
import { checkoutAttribution } from "@/server/tracking";

function authEmail(data: FormData) {
  return z.email("Enter a valid email address.").max(254).parse(data.get("email"));
}
function password(data: FormData) {
  return z.string().min(10, "Use at least 10 characters for your password.").max(128).parse(data.get("password"));
}

export async function signIn(data: FormData) {
  return perform(async () => {
    const email = authEmail(data);
    const secret = z.string().min(1, "Enter your password.").max(128).parse(data.get("password"));
    const client = await authClient();
    const { error } = await client.auth.signInWithPassword({ email, password: secret });
    if (error) throw new UserError(supabaseAuthMessage(error, "Sign-in failed. Check your email and password."));
    return nextPath(data.get("next"));
  });
}

export async function register(data: FormData) {
  return perform(async () => {
    const email = authEmail(data);
    const secret = password(data);
    if (data.get("terms") !== "on") throw new UserError("Agree to the Terms of Service and Privacy Policy to continue.");
    const client = await authClient();
    const onward = nextPath(data.get("next"));
    const callback = new URL("/auth/callback", settings.appUrl);
    callback.searchParams.set("next", onward);
    const { error, data: auth } = await client.auth.signUp({ email, password: secret, options: { emailRedirectTo: callback.toString() } });
    if (error) throw new UserError(supabaseAuthMessage(error, "Account creation failed. Check your details and try again."));
    if (auth.session && auth.user) {
      await db().from("audit_logs").upsert({ user_id: auth.user.id, event: "signup_completed", dedupe_key: "signup:" + auth.user.id }, { onConflict: "dedupe_key", ignoreDuplicates: true });
    }
    return { onward: auth.session ? onward : null };
  });
}

export async function requestPasswordReset(data: FormData) {
  return perform(async () => {
    const email = authEmail(data);
    const client = await authClient();
    const callback = new URL("/auth/callback?next=/studio/account", settings.appUrl);
    await client.auth.resetPasswordForEmail(email, { redirectTo: callback.toString() });
    return null;
  });
}

export async function signOut() {
  return perform(async () => {
    const client = await authClient();
    await client.auth.signOut({ scope: "local" });
    return "/login";
  });
}

export async function setPassword(data: FormData) {
  return perform(async () => {
    const { client } = await mutationAccount();
    const { error } = await client.auth.updateUser({ password: password(data) });
    if (error) throw new UserError("Password change failed. Sign in again or request a fresh reset link.");
    return null;
  });
}

export async function deleteAccount(confirm: string) {
  return perform(async () => {
    const { user } = await mutationAccount();
    if (confirm !== "DELETE") throw new UserError("Type DELETE to confirm.");
    const { error } = await db().auth.admin.deleteUser(user.id);
    if (error) throw new UserError("Account deletion failed. Please contact support if this continues.");
    const client = await authClient();
    await client.auth.signOut({ scope: "local" });
    return "/";
  });
}

export async function extractSource(data: FormData) {
  return perform(async () => {
    const { user } = await mutationAccount();
    if (!await rpc<boolean>("bk_rate", { p_user: user.id, p_action: "import", p_seconds: 3600, p_limit: 20 })) {
      throw new UserError("Hourly import limit reached. You can still paste source text.");
    }
    const file = data.get("file");
    if (file instanceof File && file.size > 0) return importDocument(file);
    return importWebsite(z.string().trim().min(1, "Enter a website URL or select a file.").max(1300).parse(data.get("url")));
  });
}

export async function createProject(raw: unknown) {
  return perform(async () => {
    const { user } = await mutationAccount();
    const { input, source, asset, authorized } = z.object({
      input: projectInputSchema, source: sourceSchema.nullable(), asset: assetKindSchema.nullable(), authorized: z.literal(true, { error: "Confirm that you can use the source content." }),
    }).parse(raw);
    if (!authorized || (input.mode === "bundle" && !settings.bundleEnabled && !await isAdministrator(user.id))) {
      throw new UserError("This creation mode is unavailable.");
    }
    const candidates = asset ? [asset] : input.mode === "bundle"
      ? ["guide", "workbook", "planner", "checklist", "worksheets", "visual", "listing", "promotion"] as const
      : ["guide", "workbook", "checklist", "landing", "email", "promotion", "visual"] as const;
    const selected = selectionFor(input.mode, [...candidates]);
    if (!selected.length) throw new UserError("Choose an asset available in this creation mode.");
    const id = await rpc<string>("bk_create_project", { p_user: user.id, p_input: input, p_selected: selected,
      p_source: source ? { ...source, text: cleanText(source.text) } : null,
    });
    revalidatePath("/studio");
    return id;
  });
}

const jobPolicy = { p_brief_limit: settings.briefDaily, p_preview_limit: settings.previewDaily, p_regen_limit: settings.regenProject };
const basicJobs = z.enum(["brief", "preview", "campaign"]);

async function enqueue(user: string, project: string, kind: JobKind, input: object) {
  if (kind !== "export" && (!process.env.OPENAI_API_KEY || !process.env.OPENAI_MODEL)) {
    throw new UserError("Generation is unavailable until OpenAI is configured.");
  }
  let jobId: string;
  if (kind === "campaign" && await isAdministrator(user)) {
    const { data, error } = await db().rpc("bk_enqueue_admin_test", { p_user: user, p_project: project, p_key: randomUUID() });
    if (error && isMissingAdminWorkspace(error)) throw new UserError("Apply the admin workspace migration to enable complimentary campaigns.");
    if (error?.code === "P0001") throw new UserError(error.message);
    if (error) throw new Error(`Could not queue an admin test (${error.code}).`);
    jobId = uuid.parse(data);
  } else {
    jobId = await rpc<string>("bk_enqueue", { p_user: user, p_project: project, p_kind: kind, p_key: randomUUID(), p_input: input, ...jobPolicy });
  }
  if (process.env.VERCEL === "1") {
    // The recovery schedule can dispatch this job if the workflow service was unavailable.
    await startGeneration(jobId).catch((error: unknown) => {
      console.error(`[generation] Could not start job ${jobId}`, error instanceof Error ? error.name : "UnknownError");
    });
  }
  revalidatePath(`/studio/projects/${project}`);
  return null;
}

export async function queueGeneration(projectId: string, kind: string) {
  return perform(async () => {
    const { user } = await mutationAccount();
    return enqueue(user.id, uuid.parse(projectId), basicJobs.parse(kind), {});
  });
}

export async function cancelGeneration(projectId: string, id: string) {
  return perform(async () => {
    const { user } = await mutationAccount();
    if (!await rpc<boolean>("bk_fail", { p_job: uuid.parse(id), p_lease: null, p_error: null, p_retry: false, p_cancel_user: user.id })) {
      throw new UserError("This job has already ended.");
    }
    revalidatePath(`/studio/projects/${uuid.parse(projectId)}`);
    return null;
  });
}

export async function approveBrief(projectId: string, content: unknown) {
  return perform(async () => {
    const { user } = await mutationAccount();
    const id = uuid.parse(projectId);
    await rpc("bk_approve", { p_user: user.id, p_project: id, p_brief: briefSchema.parse(content) });
    revalidatePath(`/studio/projects/${id}`);
    return null;
  });
}

export async function configureProject(projectId: string, styleRaw: unknown, selectionRaw: unknown) {
  return perform(async () => {
    const { user, client } = await mutationAccount();
    const id = uuid.parse(projectId);
    const style = styleSchema.parse(styleRaw);
    const project = await getProject(client, id, user.id);
    if (!project) throw new UserError("Project not found.");
    const selected = selectionFor(project.input.mode, assetSelectionSchema.parse(selectionRaw));
    if (!selected.length) throw new UserError("Choose at least one campaign asset.");
    await rpc("bk_configure", { p_user: user.id, p_project: id, p_theme: style.theme, p_paper: style.paper,
      p_brand: style.brandId, p_white_label: style.whiteLabel, p_selected: selected });
    revalidatePath(`/studio/projects/${id}`);
    return null;
  });
}

export async function editAsset(projectId: string, kind: string, revision: number, raw: unknown) {
  return perform(async () => {
    const { user } = await mutationAccount();
    const id = uuid.parse(projectId);
    await rpc("bk_edit_asset", { p_user: user.id, p_project: id, p_kind: assetKindSchema.parse(kind),
      p_revision: z.number().int().positive().parse(revision), p_content: contentSchema.parse(raw) });
    revalidatePath(`/studio/projects/${id}`);
    return null;
  });
}

export async function regenerate(projectId: string, kind: string, section: number, revision: number) {
  return perform(async () => {
    const { user } = await mutationAccount();
    return enqueue(user.id, uuid.parse(projectId), "regenerate", {
      asset: assetKindSchema.parse(kind), section: z.number().int().min(0).max(12).parse(section), revision: z.number().int().positive().parse(revision),
    });
  });
}

export async function prepareExport(projectId: string, raw: unknown) {
  return perform(async () => {
    const { user, client } = await mutationAccount();
    const id = uuid.parse(projectId);
    const request = exportSchema.parse(raw);
    const project = await getProject(client, id, user.id);
    if (!project || !project.plan) throw new UserError("Unlock the campaign to download files.");
    const { rows, sources, style } = await getInputs(client, project);
    if (!rows.length) throw new UserError("This project has no assets to download.");
    assertExportAccess(project, request.asset, request.format, rows.some(({ kind }) => kind === request.asset),
      request.asset === "all" ? [] : availableFormats(request.asset, project.plan));
    const revision = fingerprint({ style, sources: sources.map((source) => source.label),
      assets: rows.map(({ kind, content }) => ({ kind, content })) }, request);
    const existing = verifyData(await client.from("exports").select("id").eq("project_id", id)
      .eq("selector", exportSelector(request)).eq("revision", revision).maybeSingle<{ id: string }>());
    if (existing) return `/api/downloads/${existing.id}`;
    await enqueue(user.id, id, "export", request);
    return null;
  });
}

export async function deleteProject(projectId: string) {
  return perform(async () => {
    const { user } = await mutationAccount();
    await rpc("bk_delete_project", { p_user: user.id, p_project: uuid.parse(projectId) });
    revalidatePath("/studio/projects");
    return "/studio/projects";
  });
}

export async function deleteAsset(projectId: string, kind: string) {
  return perform(async () => {
    const { user } = await mutationAccount();
    const id = uuid.parse(projectId);
    await rpc("bk_delete_asset", { p_user: user.id, p_project: id, p_kind: assetKindSchema.parse(kind) });
    revalidatePath(`/studio/projects/${id}`);
    return null;
  });
}

export async function deleteExport(id: string) {
  return perform(async () => {
    const { user } = await mutationAccount();
    verifyData(await db().from("exports").delete().eq("user_id", user.id).eq("id", uuid.parse(id)));
    revalidatePath("/studio/downloads");
    return null;
  });
}

export async function saveBrand(id: string | null, form: FormData) {
  return perform(async () => {
    const { user } = await mutationAccount();
    const brandId = id ? uuid.parse(id) : null;
    let logo = "";
    if (brandId && form.get("removeLogo") !== "on") {
      const old = verifyData(await db().from("brands").select("data").eq("user_id", user.id).eq("id", brandId).maybeSingle());
      logo = old?.data?.logo ?? "";
    }
    const file = form.get("logo");
    if (file instanceof File && file.size > 0) {
      if (file.size > 1_500_000) throw new UserError("Use a PNG, JPG, or WebP logo up to 1.5 MB.");
      const input = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 4_000_000 });
      const meta = await input.metadata().catch(() => null);
      if (!meta || !["jpeg", "png", "webp"].includes(meta.format ?? "") || (meta.pages ?? 1) > 1) {
        throw new UserError("Use a still PNG, JPG, or WebP logo.");
      }
      const png = await input.rotate().resize({ width: 192, height: 192, fit: "inside", withoutEnlargement: true }).png().toBuffer();
      logo = "data:image/png;base64," + png.toString("base64");
    }
    const brand = brandSchema.parse({ ...Object.fromEntries(form), logo });
    const saved = await rpc<string>("bk_save_brand", { p_user: user.id, p_id: brandId, p_brand: brand });
    revalidatePath("/studio", "layout");
    return saved;
  });
}

export async function deleteBrand(id: string) {
  return perform(async () => {
    const { user } = await mutationAccount();
    verifyData(await db().from("brands").delete().eq("user_id", user.id).eq("id", uuid.parse(id)));
    revalidatePath("/studio", "layout");
    return null;
  });
}

export async function startCheckout(rawPlan: string) {
  return perform(async () => {
    const { user } = await mutationAccount();
    const plan = planSchema.parse(rawPlan);
    if (!process.env.STRIPE_SECRET_KEY || !process.env.STRIPE_WEBHOOK_SECRET) throw new UserError("Stripe Checkout is unavailable until billing is configured.");
    required("NEXT_PUBLIC_APP_URL");
    const cookieStore = await cookies();
    const attribution = checkoutAttribution(cookieStore, (await headers()).get("user-agent"));
    const order = await rpc<Order>("bk_new_order", { p_user: user.id, p_plan: plan, p_attribution: attribution });
    if (order.amount !== plans[plan].cents || order.credits !== plans[plan].credits) throw new Error("The price catalog differs from the database.");
    let checkout;
    try { checkout = await stripeProvider().createCheckout({ order, email: user.email }); }
    catch { throw new UserError("Stripe Checkout could not open. If you recently paid, allow a moment for Stripe to confirm the payment."); }
    verifyData(await db().from("orders").update({ stripe_session_id: checkout.id }).eq("id", order.id).eq("user_id", user.id).is("stripe_session_id", null));
    return checkout.url;
  });
}
