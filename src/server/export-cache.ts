import { createHash } from "node:crypto";
import type { AssetKind } from "@/lib/catalog";
import type { DocumentStyle } from "@/lib/document";
import type { AssetContent, ExportRequest } from "@/lib/schemas";

export type RenderAsset = { kind: AssetKind; content: AssetContent };
export type RenderContext = { style: DocumentStyle; assets: RenderAsset[]; sources: string[] };

export function fingerprint(context: RenderContext, request: ExportRequest) {
  const relevant = request.asset === "all" ? context.assets : context.assets.filter(({ kind }) => kind === request.asset || (request.asset === "visual" && kind === "guide"));
  return createHash("sha256").update(JSON.stringify({ version: 1, style: context.style, sources: context.sources, relevant })).digest("hex");
}

export function exportSelector(request: ExportRequest) {
  return [request.asset, request.format, request.asset === "visual" || request.asset === "all" ? request.ratio : "", request.asset === "visual" ? request.image : ""].join(":");
}
