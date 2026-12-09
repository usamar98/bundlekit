import type { SupabaseClient } from "@supabase/supabase-js";
import { assetIds } from "@/lib/catalog";
import type { DocumentStyle } from "@/lib/document";
import type { Source } from "@/lib/schemas";
import { type AssetRow, type BrandRow, type BriefRow, type Project, UserError, verifyData } from "./db";

export async function getProject(client: SupabaseClient, id: string, owner: string) {
  return verifyData(await client.from("projects").select("*").eq("id", id).eq("user_id", owner).maybeSingle<Project>());
}

export async function getInputs(client: SupabaseClient, project: Project) {
  const [sources, brief, assets, brand] = await Promise.all([
    client.from("project_sources").select("kind, label, body").eq("project_id", project.id).order("created_at").limit(4).returns<{ kind: Source["kind"]; label: string; body: string }[]>(),
    client.from("campaign_briefs").select("content, approved_at").eq("project_id", project.id).maybeSingle<BriefRow>(),
    client.from("project_assets").select("id, kind, content, revision, updated_at").eq("project_id", project.id).returns<AssetRow[]>(),
    project.brand_id ? client.from("brands").select("id, data, updated_at").eq("id", project.brand_id).maybeSingle<BrandRow>() : Promise.resolve({ data: null, error: null }),
  ]);
  const inputs = verifyData(sources) ?? [];
  const brandData = verifyData(brand);
  const rows = (verifyData(assets) ?? []).sort((a, b) => assetIds.indexOf(a.kind) - assetIds.indexOf(b.kind));
  return {
    sources: inputs.map((source): Source => ({ kind: source.kind, label: source.label, text: source.body })),
    brief: verifyData(brief),
    rows,
    style: { business: project.input.business, brand: brandData?.data ?? null, paper: project.paper, theme: project.theme, whiteLabel: project.white_label } satisfies DocumentStyle,
  };
}

export function assertExportAccess(project: Project, kind: string, format: string, hasAsset: boolean, formats: readonly string[]) {
  if (!project.plan) throw new UserError("Unlock the campaign to download files.");
  if (kind === "all") {
    if (project.plan === "starter" || format !== "zip") throw new UserError("Complete ZIP downloads require a Professional or Agency project.");
    return;
  }
  if (!hasAsset || !formats.includes(format)) throw new UserError("This asset or download format is unavailable for this project.");
}
