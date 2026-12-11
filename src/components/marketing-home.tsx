import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, BarChart3, ClipboardCheck, FileStack, Mail, Play } from "lucide-react";
import { Faq, PricingCards } from "./marketing";
import { MarketingAssessmentDemo } from "./marketing-assessment-demo";
import { ProductWalkthrough } from "./product-walkthrough";
import { Button } from "./ui/button";
import styles from "./marketing-home.module.css";

const assessmentSignup = "/register?next=%2Fstudio%2Fassessments";

const workflow = [
  {
    Icon: FileStack, title: "Build a branded campaign", href: "/features#campaign-studio", action: "Explore campaign assets",
    description: "Bring notes, a webpage, a PDF, or a DOCX. Approve the brief and preview sample pages before you buy campaign credits.",
    points: ["Create guides, workbooks, checklists, landing page copy, and campaign mockups.", "Draft email sequences and promotional copy, including social posts, ads, and video scripts.", "Apply brand kits and templates, edit the assets, and export documents, graphics, or a campaign ZIP based on your package."],
  },
  {
    Icon: ClipboardCheck, title: "Capture and qualify leads", href: "/demo", action: "Try the assessment",
    description: "Publish a Lead Follow-Up Assessment and share its link. Visitors answer six questions, enter their contact details, and get a score with recommended next steps.",
    points: ["Set the assessment title, business name, introduction, and minimum monthly enquiries.", "Use enquiry volume and urgency to decide which leads qualify.", "Give qualified leads a booking option and capture follow-up consent with the response."],
  },
  {
    Icon: Mail, title: "Follow up in the Leads workspace", href: "/features#lead-crm", action: "See lead management",
    description: "Review answers, scores, and contact details in one lead record. Move leads through stages, add private notes, and set or complete follow-up dates.",
    points: ["Send individual follow-up emails to contacts who opted in once Resend is configured.", "Read sent messages and delivery updates in lead history. Replies go to the sender’s confirmed inbox.", "Send qualified, opted-in leads to an existing CRM through a Make or Zapier webhook."],
  },
  {
    Icon: BarChart3, title: "Measure confirmed bookings", href: "/features#campaign-reporting", action: "See booking and reporting features",
    description: "Connect Calendly once and reuse its events across assessments. BundleKit records booking confirmations and cancellations from Calendly.",
    points: ["Add campaign tags to assessment links before sharing them.", "Compare leads, qualified leads, and confirmed bookings by assessment and campaign.", "Review each lead’s answers, campaign source, and booking status in their record."],
  },
] as const;

export function MarketingHome() {
  return <>
    <section className={styles.hero}>
      <div className={`shell ${styles.heroLayout}`}>
        <div className={styles.heroCopy}>
          <p className={styles.audience}>Lead qualification software for agencies</p>
          <h1>Qualify leads.<br /><em>Track booked calls.</em></h1>
          <p className={styles.heroDescription}>Build a branded campaign, score prospects through a public assessment, and follow up in one workspace. Then see which campaigns lead to confirmed Calendly bookings.</p>
          <div className={styles.heroActions}>
            <Button asChild><Link href={assessmentSignup}>Create an assessment <ArrowRight size={18} aria-hidden /></Link></Button>
            <Button asChild variant="outline" className={styles.heroSecondary}><Link href="/watch"><Play size={16} aria-hidden />Watch the video</Link></Button>
          </div>
        </div>
        <MarketingAssessmentDemo compact />
      </div>
    </section>

    <section className={`shell section ${styles.walkthroughLayout}`} id="walkthrough">
      <div className={styles.sectionCopy}>
        <h2>From lead score to booked call</h2>
        <p>In 24 seconds, see BundleKit score an assessment, save a lead follow-up, and record a sample Calendly booking in the campaign report.</p>
        <Link href="/watch" className={styles.textLink}>Watch with transcript <ArrowUpRight size={17} aria-hidden /></Link>
      </div>
      <div className={styles.walkthroughFrame}><ProductWalkthrough /></div>
    </section>

    <section className={`section ${styles.workflowSection}`} id="workflow">
      <div className="shell">
        <div className={styles.sectionCopy}><h2>How BundleKit works</h2><p>Give prospects a useful starting point and give your team a way to follow up and see which campaigns brought in calls.</p></div>
        <ol className={styles.workflowGrid}>
          {workflow.map(({ Icon, title, href, action, description, points }) => <li key={title} className={styles.workflowCard}>
            <span className={styles.workflowIcon}><Icon size={24} aria-hidden /></span>
            <h3>{title}</h3><p>{description}</p>
            <ul>{points.map((point) => <li key={point}>{point}</li>)}</ul>
            <Link className={styles.textLink} href={href}>{action} <ArrowUpRight size={16} aria-hidden /></Link>
          </li>)}
        </ol>
        <Link className={styles.textLink} href="/features">See all BundleKit features <ArrowRight size={17} aria-hidden /></Link>
      </div>
    </section>

    <section className={`shell section ${styles.exampleLayout}`} id="sample-campaign">
      <div className={styles.exampleArtwork}>
        <Image src="/media/client-onboarding-cover.webp" alt="Cover of the Client Onboarding Playbook sample PDF made in BundleKit for Fieldwork Studio"
          width={640} height={906} sizes="(max-width: 700px) 245px, 305px" className={styles.exampleCover} />
      </div>
      <div className={styles.sectionCopy}>
        <h2>See a finished campaign asset</h2>
        <h3>The Client Onboarding Playbook</h3>
        <p>Explore a real BundleKit PDF export made for Fieldwork Studio, a fictional marketing agency. See how an onboarding idea becomes a branded guide with a kickoff checklist and a first-week plan.</p>
        <div className={styles.inlineActions}>
          <Button asChild variant="outline"><Link href="/examples/agency">View the sample campaign <ArrowUpRight size={17} aria-hidden /></Link></Button>
          <a href="/examples/agency.pdf" className={styles.textLink} download>Download the sample PDF</a>
        </div>
      </div>
    </section>

    <section className={`section ${styles.pricingSection}`} id="pricing">
      <div className="shell">
        <div className={styles.sectionCopy}><h2>Campaign credits with one-time pricing</h2>
          <p>Review a free campaign preview first. One credit unlocks one campaign, with download formats and brand kit limits based on the package.</p>
        </div>
        <PricingCards />
      </div>
    </section>

    <Faq />
    <section className={styles.homeClose}>
      <div className={`shell ${styles.closeLayout}`}>
        <h2>Ready to publish your first assessment?</h2>
        <div className={styles.heroActions}>
          <Button asChild><Link href={assessmentSignup}>Create an assessment <ArrowRight size={18} aria-hidden /></Link></Button>
          <Button asChild variant="outline" className={styles.heroSecondary}><Link href="/demo">Try the live example</Link></Button>
        </div>
      </div>
    </section>
  </>;
}
