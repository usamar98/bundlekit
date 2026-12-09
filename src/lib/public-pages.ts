export const publicPages = {
  features: { label: "The complete toolkit", title: "Every asset, built from one brief.", body: "Create a guide, workbook, checklist, landing page, email sequence, promotional copy, and graphics in one campaign." },
  pricing: { label: "One-time packages", title: "Buy credits when you’re ready.", body: "Start with a free sample. One credit unlocks one editable campaign, with exports based on your package." },
  templates: { label: "Templates", title: "A document style for every brand.", body: "Preview five design themes. Apply your logo, typography, and colors in the studio." },
  examples: { label: "Example campaigns", title: "Take a look inside a campaign.", body: "Explore fictional demonstration businesses and download sample PDFs made with the BundleKit document renderer." },
  "lead-magnet-generator": { label: "Lead Magnet Generator", title: "Give your audience a reason to opt in.", body: "Build a useful resource and the campaign content to promote it, all from expertise your business already has." },
  "ebook-generator": { label: "Ebook Generator", title: "Turn what you know into a branded ebook.", body: "Build a readable guide with a designed cover, practical chapters, a table of contents, and an invitation to take the next step." },
  "workbook-generator": { label: "Workbook Generator", title: "Give your audience something to work through.", body: "Generate a companion workbook with exercises, worksheets, reflection prompts, and a simple action plan." },
  "checklist-generator": { label: "Checklist Generator", title: "Make the next step easy to follow.", body: "Convert notes, procedures, and articles into a branded implementation checklist that readers can use immediately." },
  "digital-product-bundle": { label: "Digital Product Bundle", title: "Create a bundle readers can put to work.", body: "Build an ebook, workbook, planner, checklist, printable worksheets, and promotion around one topic." },
  privacy: { label: "Operator review required", title: "Privacy policy", body: "Draft for review and approval before public launch." },
  terms: { label: "Operator review required", title: "Terms of service", body: "Draft for review and approval before public launch." },
  "refund-policy": { label: "Operator review required", title: "Refund policy", body: "Draft for review and approval before public launch." },
  contact: { label: "Support", title: "How can we help?", body: "Get help with your campaign, account, downloads, or a purchase." },
} as const;

export type PublicPage = keyof typeof publicPages;
export const publicPageIds = Object.keys(publicPages) as PublicPage[];

export const legal = {
  privacy: [
    ["Information the studio uses", "BundleKit AI uses account information, the content you submit, saved project assets, and usage records to provide the service. Your selected sources and campaign brief are sent to the configured AI provider for generation. Stripe processes payment details and supplies transaction records."],
    ["Optional tracking", "The cookie preferences control optional analytics and advertising integrations when configured. Essential cookies support account authentication. Your campaign text is kept out of the optional tracking payloads."],
    ["Account and project controls", "You can delete projects, individual documents, and your account in the studio. Payment records may be retained for accounting, refund processing, and dispute handling. The operator should publish the applicable retention periods and contact details before launch."],
  ],
  terms: [
    ["Using the studio", "You must have permission to provide source material and use any uploaded branding. Review generated claims, marketing copy, and digital products before sharing or selling them."],
    ["Project credits", "Bundles are prepaid purchases. One project credit unlocks a campaign and the formats listed for that package. You can edit and re-export an unlocked campaign. AI section rewrites have a per-project quota."],
    ["Publishing", "You are responsible for the material you publish and for checking applicable marketplace or marketing requirements. BundleKit AI provides draft content and export files."],
  ],
  "refund-policy": [
    ["Requesting a refund", "Contact support with your order reference and a description of the issue. The operator reviews refund requests and processes approved refunds through Stripe."],
    ["Project credits and refunds", "A completed refund adjusts the associated credits. A partial refund revokes a proportional number of credits rounded up. If any refunded credits were used, your balance may be below zero and future credits cover that balance first."],
    ["Technical generation failures", "When a generation job permanently fails before delivery, its reserved credit is restored automatically."],
  ],
} as const;
