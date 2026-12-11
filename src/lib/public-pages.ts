export const publicPages = {
  features: {
    label: "BundleKit AI features",
    title: "Lead magnets, scored assessments and CRM features",
    metadataTitle: "Lead Magnet, Assessment & CRM Features",
    body: "Create branded lead magnets, publish scored assessments, follow up in the built-in CRM, and see which campaigns lead to confirmed bookings.",
    sections: [
      {
        id: "campaign-studio",
        heading: "Create a lead magnet and its campaign assets",
        body: "Start with a business description, paste your notes, import a public webpage, or extract text from a PDF or DOCX. Review one campaign brief covering the audience, offer, and factual claims, then approve it before generating campaign content.",
        points: [
          "Generate a guide, workbook, checklist, opt-in page copy, five-email sequence, promotional copy, and graphics.",
          "Preview sample pages before buying credits. Apply a saved brand kit with your logo, colors, and typography, then edit individual assets.",
          "Choose from five document themes based on your package and set the page size to A4 or US Letter.",
          "Export PDF, text, and PNG files. Professional and Agency add editable DOCX and ZIP downloads. Agency also includes white-label exports, JPG graphics, and HTML landing-page exports.",
        ],
        link: { href: "/examples/agency", label: "See a downloadable example campaign" },
      },
      {
        id: "scored-assessments",
        heading: "Publish a scored lead follow-up assessment",
        body: "Publish a six-question assessment at a shareable BundleKit link. Prospects answer questions about response time and follow-up practices, then receive a readiness score and practical recommendations.",
        points: [
          "Customize the assessment title, introduction, and minimum monthly inquiry volume for qualification.",
          "Capture name, email, company, answers, and follow-up consent. BundleKit evaluates qualification using inquiry volume and urgency.",
          "Tag shared links with a UTM source, medium, and campaign to see where responses came from.",
        ],
        link: { href: "/demo", label: "Try the lead follow-up assessment demo" },
      },
      {
        id: "lead-crm",
        heading: "Manage leads and follow up in the built-in CRM",
        body: "Open a lead to see their latest assessment, score, source, consent, and confirmed booking status. Search leads, filter by stage, add private notes, or schedule your next follow-up.",
        points: [
          "Move leads through New, Contacted, In progress, Won, and Lost. Mark scheduled follow-ups complete as you go.",
          "Send an individual email to a lead who agreed to follow-up when Resend is configured. Review the message and delivery status in the lead history.",
          "Route qualified leads who opted in to an external workflow with a Make or Zapier webhook. Send a test lead before turning on the workflow.",
        ],
        link: { href: "/watch", label: "Watch the BundleKit walkthrough" },
      },
      {
        id: "calendly-bookings",
        heading: "Offer qualified prospects a Calendly booking",
        body: "Connect a Calendly account and select the booking event for an assessment. Qualified respondents see the booking link alongside their results when you’ve configured an event.",
        points: [
          "Reuse a connected Calendly account across assessments and choose the appropriate event for each one.",
          "Appointments booked through the assessment link are associated with the lead who submitted it.",
        ],
      },
      {
        id: "campaign-reporting",
        heading: "Measure leads and bookings by campaign",
        body: "The lead-to-booking report shows leads, qualified leads, and confirmed bookings for each assessment and campaign. Use the same UTM campaign name on related links to one assessment to see those results together.",
        points: [
          "Each email address counts once per assessment and campaign, using the most recent submission to determine qualification.",
          "Confirmed booking counts reflect active appointments, so a cancellation updates the result you see in the report.",
        ],
      },
    ],
  },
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
