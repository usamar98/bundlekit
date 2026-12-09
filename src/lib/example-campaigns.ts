import type { Theme } from "./catalog";
import type { AssetContent, ContentBlock } from "./schemas";

export const paragraph = (text: string): ContentBlock => ({ kind: "paragraph", text, items: [], rows: [] });
export const checklist = (items: string[]): ContentBlock => ({ kind: "checklist", text: "", items, rows: [] });
const callout = (text: string): ContentBlock => ({ ...paragraph(text), kind: "callout" });

export const examples = [
  { id: "agency", business: "Fieldwork Studio", category: "Marketing agency", title: "The Client Onboarding Playbook", subtitle: "A practical first-week plan for better client handoffs.", topic: "client onboarding", theme: "editorial", steps: ["Agree on one project goal and write down what success would look like.", "Name one approver and confirm their preferred feedback channel.", "Send a simple first-week timeline with clear owners for every item."] },
  { id: "coach", business: "Stillpoint Coaching", category: "Business coach", title: "Your First 90 Days in Business", subtitle: "A focused workbook for choosing where to spend your time.", topic: "weekly business planning", theme: "minimal", steps: ["Name one priority for the next three weeks.", "Identify which current tasks could wait until next month.", "Set aside a short Friday review to check what you learned."] },
  { id: "fitness", business: "Ridge Movement", category: "Fitness coach", title: "Build a Movement Routine", subtitle: "Simple prompts for planning activity around your week.", topic: "planning a sustainable movement routine", theme: "creative", steps: ["List a few kinds of activity you look forward to doing.", "Choose a realistic time window for each day you want to move.", "Review how the week felt and adapt the next one to your schedule."] },
  { id: "real-estate", business: "Harbor Key Realty", category: "Real estate business", title: "The Home Viewing Checklist", subtitle: "A practical way to organize questions and compare properties.", topic: "home viewings", theme: "luxury", steps: ["Write down three priorities before visiting.", "Take consistent notes on layout, maintenance, and location.", "List questions to ask a qualified property professional afterward."] },
  { id: "saas", business: "Orbit Desk", category: "SaaS company", title: "The Team Handoff Guide", subtitle: "Keep work moving when ownership changes.", topic: "team handoffs", theme: "executive", steps: ["Identify a single person to accept the handoff.", "Summarize the current state and list the open decisions.", "Check in after the first milestone to clear up ambiguities."] },
  { id: "courses", business: "Nook Learning", category: "Course creator", title: "Plan Your First Online Course", subtitle: "Clarify a learning outcome and draft a lesson plan.", topic: "course planning", theme: "editorial", steps: ["Describe what learners can do at the end of the course.", "Break the outcome into three teachable milestones.", "Write a short practice activity for the first milestone."] },
] as const satisfies readonly { id: string; business: string; category: string; title: string; subtitle: string; topic: string; theme: Theme; steps: readonly string[] }[];

export function exampleContent(example: (typeof examples)[number]): AssetContent {
  return {
    title: example.title, subtitle: example.subtitle,
    sections: [
      { heading: "Start with one outcome", kicker: "Introduction", blocks: [
        paragraph(`Good ${example.topic} begins with a clear outcome. Write down what you want to accomplish so you can choose which details to include and which decisions can wait. Share that outcome with anyone who will use your plan.`),
        paragraph("Keep the outcome concrete enough to review later. Name what should be ready, who will use it, and when you can check in. If you have several goals, choose the one that makes your next step easier to decide."),
        callout("Try this. Set a timer for five minutes and write one sentence about what a successful first week would look like."),
        { kind: "exercise", text: "Fill in the two prompts before moving on to the checklist.", items: ["What should be different after the first week?", "What would help you notice that change?"], rows: [] },
      ] },
      { heading: "Make your plan actionable", kicker: "Implementation checklist", blocks: [
        paragraph("Pick the first item you can act on and set a review date. Make notes as you go so you can adjust the plan based on what happens."),
        checklist([...example.steps]),
        { kind: "table", text: "Use this space to record your first action and follow-up.", items: [], rows: [["Action", "Owner", "Review date"], ["", "", ""], ["", "", ""]] },
        callout("At the review, keep what helped, revise the part that stalled, and choose one next step."),
      ] },
    ],
  };
}
