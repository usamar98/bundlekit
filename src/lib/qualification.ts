import { z } from "zod";

export const assessmentQuestions = {
  response: {
    label: "How quickly does your team respond to a new enquiry?",
    options: { minutes: "Within 5 minutes", hour: "Within an hour", day: "Later the same day", later: "The next day or later" },
  },
  followUp: {
    label: "What happens when a lead does not reply?",
    options: { sequence: "They receive a planned sequence", occasional: "We follow up when we remember", none: "They rarely hear from us again" },
  },
  owner: {
    label: "Who takes responsibility for each new lead?",
    options: { assigned: "A named person is assigned immediately", shared: "The team shares an inbox", unclear: "There is no consistent owner" },
  },
  tracking: {
    label: "How do you track what happens to each enquiry?",
    options: { outcome: "We track contacts through booked appointments", contact: "We track contacts and replies", none: "We do not track outcomes consistently" },
  },
  volume: {
    label: "How many enquiries do you receive in a typical month?",
    options: { under10: "Fewer than 10", from10: "10–24", from25: "25–49", from50: "50 or more" },
  },
  urgency: {
    label: "When would you like to improve your follow-up process?",
    options: { month: "Within 30 days", quarter: "Within 90 days", exploring: "I am exploring options" },
  },
} as const;

function answerKeys<T extends string>(options: Record<T, string>) {
  return Object.keys(options) as T[];
}

export const assessmentAnswersSchema = z.object({
  response: z.enum(answerKeys(assessmentQuestions.response.options)),
  followUp: z.enum(answerKeys(assessmentQuestions.followUp.options)),
  owner: z.enum(answerKeys(assessmentQuestions.owner.options)),
  tracking: z.enum(answerKeys(assessmentQuestions.tracking.options)),
  volume: z.enum(answerKeys(assessmentQuestions.volume.options)),
  urgency: z.enum(answerKeys(assessmentQuestions.urgency.options)),
});

export type AssessmentAnswers = z.infer<typeof assessmentAnswersSchema>;

export function calendlyEventUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && ["calendly.com", "www.calendly.com"].includes(url.hostname) && !url.port
      && !url.username && !url.password && url.pathname.split("/").filter(Boolean).length >= 2;
  } catch {
    return false;
  }
}

export const assessmentSettingsSchema = z.object({
  title: z.string().trim().min(3, "Enter a title for your assessment.").max(120),
  business: z.string().trim().min(2, "Enter the business name to show on the assessment.").max(100),
  intro: z.string().trim().min(5, "Add a short introduction for visitors.").max(520),
  minLeadVolume: z.coerce.number().pipe(z.union([z.literal(0), z.literal(10), z.literal(25), z.literal(50)])),
  bookingUrl: z.string().trim().max(800).refine((value) => value === "" || calendlyEventUrl(value), "Use an HTTPS Calendly event link."),
});

export type AssessmentSettings = z.infer<typeof assessmentSettingsSchema>;

export const leadCaptureSchema = z.object({
  name: z.string().trim().min(2, "Enter your name.").max(100),
  email: z.email("Enter a valid email address.").max(254).transform((email) => email.toLowerCase()),
  company: z.string().trim().min(2, "Enter your company name.").max(120),
  consent: z.boolean(),
  answers: assessmentAnswersSchema,
});

export function scoreAssessment(answers: AssessmentAnswers, minLeadVolume: AssessmentSettings["minLeadVolume"]) {
  const areas = [
    { points: { minutes: 30, hour: 22, day: 12, later: 0 }[answers.response], max: 30, recommendation: "Set a response target and give new enquiries an immediate acknowledgment." },
    { points: { sequence: 25, occasional: 12, none: 0 }[answers.followUp], max: 25, recommendation: "Write a short follow-up sequence and assign each attempt a clear next step." },
    { points: { assigned: 20, shared: 10, unclear: 0 }[answers.owner], max: 20, recommendation: "Assign each enquiry to one person and give the team a backup when that person is away." },
    { points: { outcome: 25, contact: 12, none: 0 }[answers.tracking], max: 25, recommendation: "Track each enquiry from its source through to its reply or booked appointment." },
  ];
  const score = areas.reduce((total, area) => total + area.points, 0);
  const recommendations = areas.filter((area) => area.points < area.max)
    .sort((a, b) => a.points / a.max - b.points / b.max).slice(0, 3).map((area) => area.recommendation);
  const volume = { under10: 0, from10: 10, from25: 25, from50: 50 }[answers.volume];
  return {
    score,
    qualified: volume >= minLeadVolume && answers.urgency !== "exploring",
    recommendations: recommendations.length ? recommendations : ["Review a sample of enquiries each month to keep your response and booking process consistent."],
  };
}

export const assessmentAttributionSchema = z.object({
  source: z.string().max(100),
  medium: z.string().max(100),
  campaign: z.string().max(100),
});

export type AssessmentAttribution = z.infer<typeof assessmentAttributionSchema>;

export type AssessmentResult = {
  score: number;
  recommendations: string[];
  bookingUrl: string | null;
};
