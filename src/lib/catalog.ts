export const plans = {
  starter: { name: "Starter", cents: 2900, credits: 1, brands: 1, rank: 1, description: "Create your first complete campaign.", features: ["1 campaign credit", "3 document themes", "1 saved brand kit", "PDF, TXT, and PNG downloads"] },
  professional: { name: "Professional", cents: 7900, credits: 5, brands: 3, rank: 2, description: "Create campaigns for multiple offers.", features: ["5 campaign credits", "All 5 document themes", "3 saved brand kits", "Editable DOCX and complete ZIP downloads"] },
  agency: { name: "Agency", cents: 19900, credits: 15, brands: 15, rank: 3, description: "Deliver client-ready work at scale.", features: ["15 campaign credits", "All 5 document themes", "15 saved brand kits", "White-label exports and all formats"] },
} as const;

export type Plan = keyof typeof plans;
export const planIds = ["starter", "professional", "agency"] as const;

export const themes = {
  minimal: { name: "Minimal Professional", description: "Crisp lines and clean, spacious pages.", colors: ["#172e2a", "#e5f1e9", "#226251"], font: "sans", minRank: 1 },
  editorial: { name: "Modern Editorial", description: "Expressive serif type with an editorial feel.", colors: ["#312260", "#e9e5fa", "#6151b1"], font: "serif", minRank: 1 },
  executive: { name: "Corporate Executive", description: "Structured layouts for business audiences.", colors: ["#172f52", "#e4edf7", "#345d8d"], font: "sans", minRank: 1 },
  luxury: { name: "Premium Luxury", description: "Warm neutrals and restrained detailing.", colors: ["#39291e", "#f5eddf", "#936c46"], font: "serif", minRank: 2 },
  creative: { name: "Bold Creative", description: "Punchy headlines and playful color blocks.", colors: ["#5a2547", "#ffe9df", "#a74267"], font: "sans", minRank: 2 },
} as const;

export const themeIds = ["minimal", "editorial", "executive", "luxury", "creative"] as const;
export type Theme = (typeof themeIds)[number];

export const assets = {
  guide: { name: "Ebook & Guide", short: "Ebook", directory: "01-Lead-Magnet", description: "An on-brand guide with a cover, practical chapters, and a clear next step.", document: true },
  workbook: { name: "Workbook", short: "Workbook", directory: "02-Workbook", description: "Hands-on exercises, reflection prompts, and space to put ideas into practice.", document: true },
  checklist: { name: "Checklist", short: "Checklist", directory: "03-Checklist", description: "A focused checklist your audience can use right away.", document: true },
  landing: { name: "Landing Page Copy", short: "Landing Page", directory: "04-Landing-Page", description: "Your opt-in page, form labels, FAQ, and thank-you page copy.", document: false },
  email: { name: "Email Sequence", short: "Email Sequence", directory: "05-Email-Campaign", description: "Five follow-up emails, from delivering the download to making your offer.", document: false },
  promotion: { name: "Promotional Copy", short: "Promotional Copy", directory: "06-Marketing-Content", description: "Social posts, ads, and short video scripts built around different angles.", document: false },
  visual: { name: "Mockup Studio", short: "Mockups", directory: "07-Visual-Assets", description: "Two document mockups and two promotional graphics using your generated cover.", document: false },
  planner: { name: "Planner", short: "Planner", directory: "08-Planner", description: "Reusable planning pages with milestones, priorities, and review prompts.", document: true },
  worksheets: { name: "Printable Worksheets", short: "Worksheets", directory: "09-Worksheets", description: "Standalone worksheets with prompts and writing space.", document: true },
  listing: { name: "Product Listing Copy", short: "Listing Copy", directory: "10-Product-Listing", description: "A marketplace-ready draft with benefits, contents, and usage information.", document: false },
} as const;

export const assetIds = ["guide", "workbook", "checklist", "landing", "email", "promotion", "visual", "planner", "worksheets", "listing"] as const;
export type AssetKind = (typeof assetIds)[number];
export const campaignAssets = ["guide", "workbook", "checklist", "landing", "email", "promotion", "visual"] as const satisfies readonly AssetKind[];
export const bundleAssets = ["guide", "workbook", "planner", "checklist", "worksheets", "visual", "listing", "promotion"] as const satisfies readonly AssetKind[];
export const ratios = ["square", "portrait", "story"] as const;
export type Ratio = (typeof ratios)[number];

export function availableFormats(kind: AssetKind, plan: Plan) {
  const canEdit = plans[plan].rank >= 2;
  if (kind === "visual") return plan === "agency" ? ["png", "jpg"] as const : ["png"] as const;
  if (assets[kind].document) return canEdit ? ["pdf", "docx"] as const : ["pdf"] as const;
  if (kind === "landing" && plan === "agency") return ["txt", "docx", "html"] as const;
  return canEdit ? ["txt", "docx"] as const : ["txt"] as const;
}
