import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { MarketingAssessmentDemo } from "@/components/marketing-assessment-demo";
import { Button } from "@/components/ui/button";
import styles from "@/components/marketing-home.module.css";
import { homeSeo } from "@/lib/marketing-media";

const title = "Lead Follow-Up Assessment Demo";
const description = "Try BundleKit’s working six-question lead assessment. See a follow-up score, practical recommendations, and the qualification result for your answers.";

export const metadata: Metadata = {
  title, description, alternates: { canonical: "/demo" },
  openGraph: { type: "website", url: "/demo", title, description, images: [{ url: homeSeo.image, width: 1200, height: 630 }] },
  twitter: { card: "summary_large_image", title, description, images: [homeSeo.image] },
};

export default function AssessmentDemoPage() {
  return <div className={`shell ${styles.subpage}`}>
    <div className={styles.fullDemo}>
      <header className={styles.sectionCopy}>
        <h1>Lead follow-up assessment demo</h1>
        <p>Answer all six questions with sample answers or your team’s own process. BundleKit uses the same scoring rules as a published assessment to calculate your score and suggest next steps. Your answers stay on this page.</p>
      </header>
      <MarketingAssessmentDemo />
      <section className={styles.sectionCopy}>
        <h2>How the result works</h2>
        <p>The follow-up score reflects response speed, follow-up, ownership, and tracking. The qualification decision uses enquiry volume and urgency. A published assessment can capture the lead’s contact details and offer a Calendly booking when configured.</p>
        <div className={styles.inlineActions}>
          <Button asChild><Link href="/register?next=%2Fstudio%2Fassessments">Create an assessment <ArrowRight size={17} aria-hidden /></Link></Button>
          <Link href="/watch" className={styles.textLink}>Watch the full workflow</Link>
        </div>
      </section>
    </div>
  </div>;
}
