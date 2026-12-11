import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { ProductWalkthrough } from "@/components/product-walkthrough";
import { Button } from "@/components/ui/button";
import styles from "@/components/marketing-home.module.css";
import { productWalkthrough, publicUrl } from "@/lib/marketing-media";

const video = productWalkthrough;

export const metadata: Metadata = {
  title: "Product Demo Video · Assessment to Booked Call", description: video.description, alternates: { canonical: video.page },
  openGraph: { type: "website", url: video.page, title: video.title, description: video.description,
    images: [{ url: video.poster, width: 1440, height: 810 }] },
  twitter: { card: "summary_large_image", title: video.title, description: video.description, images: [video.poster] },
};

export default function WatchPage() {
  const structured = {
    "@context": "https://schema.org", "@type": "VideoObject", name: video.title, description: video.description,
    thumbnailUrl: publicUrl(video.poster), uploadDate: video.uploadDate, duration: `PT${video.durationSeconds}S`,
    contentUrl: publicUrl(video.url), url: publicUrl(video.page), inLanguage: "en",
    publisher: { "@type": "Organization", "@id": publicUrl("/#organization"), name: "BundleKit AI", url: publicUrl("/") },
  };

  return <div className={`shell ${styles.subpage}`}>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structured).replaceAll("<", "\\u003c") }} />
    <div className={styles.watchContent}>
      <header className={styles.sectionCopy}><h1>BundleKit product walkthrough</h1><p>{video.description}</p></header>
      <div className={styles.walkthroughFrame}><ProductWalkthrough preload="metadata" /></div>
      <section className={styles.transcript} aria-labelledby="video-transcript">
        <h2 id="video-transcript">Video transcript</h2>
        <ol>
          <li><strong>Assessment.</strong> A sample prospect answers the Lead Follow-Up Assessment and gets a score of 66 out of 100 with a qualified result.</li>
          <li><strong>Lead follow-up.</strong> In the Leads workspace, the team updates the lead’s stage, schedules a follow-up date, and adds a private note.</li>
          <li><strong>Confirmed booking.</strong> A sample Calendly confirmation updates the spring-audit campaign report from zero to one confirmed booking.</li>
        </ol>
        <div className={styles.inlineActions}>
          <Button asChild><Link href="/demo">Try the assessment <ArrowRight size={17} aria-hidden /></Link></Button>
          <Link href="/features" className={styles.textLink}>Explore the features</Link>
        </div>
      </section>
    </div>
  </div>;
}
