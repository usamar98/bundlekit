import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Breadcrumb, DownloadExample } from "@/components/marketing";
import { Button } from "@/components/ui/button";
import { renderDocumentHtml } from "@/lib/document";
import { examples, exampleContent } from "@/lib/example-campaigns";

export function generateStaticParams() { return examples.map(({ id }) => ({ id })); }
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const example = examples.find((entry) => entry.id === id);
  if (!example) return {};
  return {
    title: `${example.title} · Lead Magnet Example`,
    description: `${example.subtitle} Preview this example made with BundleKit and download the sample PDF.`,
    alternates: { canonical: `/examples/${example.id}` },
  };
}
export default async function Example({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const example = examples.find((entry) => entry.id === id);
  if (!example) notFound();
  const html = renderDocumentHtml(exampleContent(example), {
    business: example.business, theme: example.theme, brand: null, paper: "a4", whiteLabel: false,
  }, "guide", { sample: true });
  return <div className="shell sample-page section"><Breadcrumb title={example.business} />
    <div className="split-heading"><div className="section-heading left"><span>{example.category} · Fictional demonstration</span><h1>{example.title}</h1><p>{example.subtitle}</p></div><DownloadExample id={id} /></div>
    <iframe title={`Document preview: ${example.title}`} sandbox="" srcDoc={html} className="document-frame sample-frame" />
    <div className="hero-actions"><Button asChild><Link href="/register">Create My Campaign <ArrowRight size={18} /></Link></Button></div>
  </div>;
}
