import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LeadAssessmentForm } from "@/components/lead-assessment";
import { uuid } from "@/lib/schemas";
import { getPublishedAssessment } from "@/server/assessments";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false }, title: "Lead Follow-Up Assessment" };

function trackingValue(value: string | string[] | undefined) {
  return (Array.isArray(value) ? value[0] : value)?.trim().slice(0, 100) ?? "";
}

export default async function AssessmentPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  if (!uuid.safeParse(id).success) notFound();
  const assessment = await getPublishedAssessment(id);
  if (!assessment) notFound();
  const { published, revision } = assessment;
  const source = { source: trackingValue(query.utm_source), medium: trackingValue(query.utm_medium), campaign: trackingValue(query.utm_campaign) };

  return <main id="main-content" className="assessment-page">
    <header className="assessment-hero">
      <span className="assessment-business">{published.business}</span>
      <h1>{published.title}</h1>
      <p>{published.intro}</p>
    </header>
    <LeadAssessmentForm id={id} revision={revision} attempt={randomUUID()} source={source} business={published.business} />
  </main>;
}
