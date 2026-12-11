import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Check, Mail } from "lucide-react";
import { AssetGrid, ClosingCTA, ExampleGrid, Faq, HeaderContent, HowItWorks, PricingCards, TemplateGrid } from "@/components/marketing";
import { Button } from "@/components/ui/button";
import { assets, bundleAssets, type AssetKind } from "@/lib/catalog";
import { settings } from "@/lib/config";
import { legal, publicPageIds, publicPages, type PublicPage } from "@/lib/public-pages";

function info(slug: string) {
  const key = slug as PublicPage;
  return Object.hasOwn(publicPages, key) && (key !== "digital-product-bundle" || settings.bundleEnabled) ? publicPages[key] : null;
}

export function generateStaticParams() {
  return publicPageIds.filter(info).map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const page = info(slug);
  if (!page) return {};
  const title = "metadataTitle" in page ? page.metadataTitle : page.label === "Operator review required" ? page.title : page.label;
  return { title, description: page.body, alternates: { canonical: "/" + slug } };
}

const generators: Partial<Record<PublicPage, { asset?: AssetKind; sample: string; list: readonly string[] }>> = {
  "lead-magnet-generator": { sample: "agency", list: ["An educational resource in your brand", "A companion workbook and implementation checklist", "Opt-in page copy, five follow-ups, and promotional creative"] },
  "ebook-generator": { asset: "guide", sample: "saas", list: ["Designed cover, contents, and chapter layouts", "Practical guidance, takeaways, and source references where applicable", "PDF and editable DOCX when included in your package"] },
  "workbook-generator": { asset: "workbook", sample: "coach", list: ["Exercises and room to write", "Progress tracking and a practical action plan", "Branded PDF and editable DOCX when included in your package"] },
  "checklist-generator": { asset: "checklist", sample: "real-estate", list: ["Organized action items with clear checkboxes", "A4 and US Letter layouts", "Re-export any time after editing"] },
  "digital-product-bundle": { sample: "courses", list: bundleAssets.map((kind) => assets[kind].name) },
};

export default async function PublicPageContent({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const page = info(slug);
  if (!page) notFound();
  let content: React.ReactNode;
  if (slug === "features") content = <>
    <div className="shell section prose-page">
      {publicPages.features.sections.map((section) => <section key={section.id} id={section.id}>
        <h2>{section.heading}</h2>
        <p>{section.body}</p>
        <ul className="check-list">{section.points.map((point) => <li key={point}><Check size={17} aria-hidden />{point}</li>)}</ul>
        {"link" in section && <div className="hero-actions"><Button asChild variant="outline"><Link href={section.link.href}>{section.link.label} <ArrowRight size={17} aria-hidden /></Link></Button></div>}
      </section>)}
    </div>
    <section className="shell section" aria-labelledby="campaign-asset-types">
      <div className="section-heading"><h2 id="campaign-asset-types">What the campaign studio generates</h2></div>
      <AssetGrid />
    </section>
  </>;
  else if (slug === "pricing") content = <><div className="shell section"><PricingCards /></div><Faq /></>;
  else if (slug === "templates") content = <div className="shell section"><TemplateGrid /></div>;
  else if (slug === "examples") content = <div className="shell section"><ExampleGrid /></div>;
  else if (slug === "contact") content = <div className="shell section prose-page"><h2>Contact support</h2><p>For billing questions, include the order reference from Purchase History. For generation or export issues, include the project title.</p>{settings.support ? <Button asChild><a href={`mailto:${settings.support}`}><Mail size={17} /> Email support</a></Button> : <p>Support email will be available after the operator configures it.</p>}</div>;
  else if (Object.hasOwn(legal, slug)) content = <article className="shell section prose-page">{legal[slug as keyof typeof legal].map(([title, copy]) => <section key={title}><h2>{title}</h2><p>{copy}</p></section>)}</article>;
  else {
    const spec = generators[slug as PublicPage];
    if (!spec) notFound();
    const next = spec.asset ? `/studio/new?asset=${spec.asset}` : slug === "digital-product-bundle" ? "/studio/new?mode=bundle" : "/studio/new";
    content = <><section className="shell section prose-page"><h2>What you can create</h2><ul className="check-list">{spec.list.map((item) => <li key={item}><Check size={18} />{item}</li>)}</ul><div className="hero-actions"><Button asChild><Link href={`/register?next=${encodeURIComponent(next)}`}>Start Creating <ArrowRight size={18} /></Link></Button><Button asChild variant="outline"><Link href={`/examples/${spec.sample}`}>View a sample</Link></Button></div></section><HowItWorks /></>;
  }
  return <><HeaderContent {...page} />{content}{!["contact", "privacy", "terms", "refund-policy", "pricing"].includes(slug) && <ClosingCTA />}</>;
}
