import { z } from "zod";
import { assetIds, bundleAssets, campaignAssets, planIds, ratios, themeIds, type AssetKind } from "./catalog";

export const uuid = z.uuid();
export const planSchema = z.enum(planIds);
export const assetKindSchema = z.enum(assetIds);
export const themeSchema = z.enum(themeIds);
export const paperSchema = z.enum(["a4", "letter"]);
export const modeSchema = z.enum(["campaign", "bundle"]);
const short = z.string().trim().min(1).max(180);
const detail = z.string().trim().min(1).max(2400);

export const projectInputSchema = z.object({
  mode: modeSchema,
  business: short,
  description: z.string().trim().min(12, "Describe your business in at least 12 characters.").max(2400),
  audience: short,
  painPoints: z.string().trim().max(1200),
  topic: short,
  objective: short,
  offer: z.string().trim().max(1200),
  voice: short,
  cta: z.string().trim().max(240),
});

export const sourceSchema = z.object({
  kind: z.enum(["text", "website", "pdf", "docx"]),
  label: z.string().trim().min(1).max(280),
  text: z.string().trim().min(20).max(40_000),
});

export const briefSchema = z.object({
  title: short,
  subtitle: short,
  audience: short,
  promise: detail,
  objective: short,
  offer: detail,
  voice: short,
  cta: short,
  painPoints: z.array(short).min(1).max(8),
  outline: z.array(short).min(3).max(9),
  claims: z.array(z.string().trim().min(1).max(300)).max(12),
});

export const outlineSchema = z.object({
  terminology: z.array(short).max(10),
  narrative: detail,
  differentiation: z.array(short).max(10),
});

export const blockSchema = z.object({
  kind: z.enum(["paragraph", "list", "checklist", "callout", "exercise", "table"]),
  text: z.string().max(1650),
  items: z.array(z.string().max(220)).max(12),
  rows: z.array(z.array(z.string().max(100)).max(5)).max(8),
});

export const sectionSchema = z.object({
  heading: short,
  kicker: z.string().max(230),
  blocks: z.array(blockSchema).min(1).max(9),
});

export const contentSchema = z.object({
  title: short,
  subtitle: z.string().max(240),
  sections: z.array(sectionSchema).min(1).max(13),
});

export const styleSchema = z.object({ theme: themeSchema, paper: paperSchema, brandId: uuid.nullable(), whiteLabel: z.boolean() });
export const assetSelectionSchema = z.array(assetKindSchema).min(1).max(10).refine((kinds) => new Set(kinds).size === kinds.length);
export const brandSchema = z.object({
  name: z.string().trim().min(1).max(90),
  primary: z.string().regex(/^#[0-9a-f]{6}$/i),
  secondary: z.string().regex(/^#[0-9a-f]{6}$/i),
  accent: z.string().regex(/^#[0-9a-f]{6}$/i),
  font: z.enum(["theme", "serif", "sans"]),
  voice: z.string().trim().max(180),
  website: z.string().trim().max(250).refine((value) => !value || /^https?:\/\/[^\s]+$/i.test(value), "Use an http or https website URL."),
  contact: z.string().trim().max(180),
  cta: z.string().trim().max(180),
  logo: z.string().max(205_000).refine((value) => !value || /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)),
});

export const exportSchema = z.object({
  asset: z.union([assetKindSchema, z.literal("all")]),
  format: z.enum(["pdf", "docx", "txt", "html", "png", "jpg", "zip"]),
  ratio: z.enum(ratios).default("square"),
  image: z.number().int().min(1).max(4).default(1),
});

export function selectionFor(mode: Mode, requested: AssetKind[]) {
  const allowed: readonly AssetKind[] = mode === "bundle" ? bundleAssets : campaignAssets;
  const selected = new Set(requested.filter((kind) => allowed.includes(kind)));
  if (selected.has("visual")) selected.add("guide");
  return allowed.filter((kind) => selected.has(kind));
}

export type Mode = z.infer<typeof modeSchema>;
export type ProjectInput = z.infer<typeof projectInputSchema>;
export type Source = z.infer<typeof sourceSchema>;
export type Brief = z.infer<typeof briefSchema>;
export type Outline = z.infer<typeof outlineSchema>;
export type AssetContent = z.infer<typeof contentSchema>;
export type ContentBlock = z.infer<typeof blockSchema>;
export type Section = z.infer<typeof sectionSchema>;
export type Design = z.infer<typeof styleSchema>;
export type Brand = z.infer<typeof brandSchema>;
export type ExportRequest = z.infer<typeof exportSchema>;
