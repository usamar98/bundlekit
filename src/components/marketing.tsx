import Link from "next/link";
import { ArrowDown, ArrowRight, ArrowUpRight, Check, ChevronRight, FileText, Layers3, Plus, WandSparkles, Workflow } from "lucide-react";
import { assets, campaignAssets, planIds, plans, themes, themeIds, type Theme } from "@/lib/catalog";
import { examples } from "@/lib/example-campaigns";
import { assetIcons } from "./icons";
import { Button } from "./ui/button";

const sections = [["Features", "/features"], ["Live demo", "/demo"], ["Examples", "/examples"], ["Pricing", "/pricing"]] as const;

export function Logo({ href = "/" }: { href?: string }) {
  return <Link className="brand" href={href} aria-label="BundleKit AI home"><span className="brand-icon"><Layers3 size={21} strokeWidth={2.3} aria-hidden /></span><span>BundleKit<span className="brand-ai"> AI</span></span></Link>;
}

export function PublicNav() {
  return <header className="site-nav"><div className="shell nav-inner">
    <Logo />
    <nav className="nav-links" aria-label="Main navigation">{sections.map(([title, href]) => <Link key={href} href={href}>{title}</Link>)}</nav>
    <div className="nav-actions"><Link className="nav-login" href="/login">Log in</Link><Button asChild size="small"><Link href="/register">Get started <ArrowRight size={15} /></Link></Button></div>
  </div></header>;
}

export function Footer({ bundle }: { bundle: boolean }) {
  return <footer className="site-footer"><div className="shell footer-grid">
    <div><Logo /><p>Build lead magnet campaigns, qualify prospects, and track booked calls.</p></div>
    <div><strong>Product</strong>{sections.map(([title, href]) => <Link key={href} href={href}>{title}</Link>)}<Link href="/watch">Product walkthrough</Link><Link href="/templates">Templates</Link></div>
    <div><strong>Generators</strong><Link href="/lead-magnet-generator">Lead Magnet</Link><Link href="/ebook-generator">Ebook</Link><Link href="/workbook-generator">Workbook</Link><Link href="/checklist-generator">Checklist</Link>{bundle && <Link href="/digital-product-bundle">Digital bundles</Link>}</div>
    <div><strong>Support</strong><Link href="/contact">Contact</Link><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link><Link href="/refund-policy">Refund policy</Link></div>
  </div><div className="shell footer-bottom">© {new Date().getUTCFullYear()} BundleKit AI</div></footer>;
}

export function Cover({ theme, title, business, subtitle, compact }: { theme: Theme; title: string; business: string; subtitle?: string; compact?: boolean }) {
  const data = themes[theme];
  return <div className={`paper-cover paper-${theme} ${compact ? "paper-compact" : ""}`} style={{ backgroundColor: data.colors[0], color: "#fff" }}>
    <div className="paper-art" aria-hidden>{[0, 1, 2, 3, 4, 5, 6].map((i) => <i style={{ "--line": i } as React.CSSProperties} key={i} />)}</div>
    <span className="paper-business"><Layers3 size={12} aria-hidden />{business}</span>
    <div className="paper-copy"><small>THE PRACTICAL GUIDE</small><strong>{title}</strong>{subtitle && <span>{subtitle}</span>}</div>
    <span className="paper-bottom">BUNDLEKIT AI</span>
  </div>;
}

export function AssetGrid() {
  return <div className="assets-grid">{campaignAssets.map((key) => {
    const Icon = assetIcons[key];
    return <article className="feature-card" key={key} id={key}><span className="feature-icon"><Icon size={22} strokeWidth={1.8} /></span><h3>{assets[key].name}</h3><p>{assets[key].description}</p><Link href={`/register?next=/studio/new?asset=${key}`}>Create this asset <ArrowUpRight size={15} /></Link></article>;
  })}</div>;
}

export function HowItWorks() {
  const steps = [
    [FileText, "Add your source", "Import a webpage, PDF, or DOCX, or describe your business and audience."],
    [Workflow, "Approve the brief", "Review the proposed campaign strategy, choose your assets, and see a free sample."],
    [WandSparkles, "Make it yours", "Use a project credit to build the campaign. Edit, brand, and download your files."],
  ] as const;
  return <section className="section section-soft"><div className="shell"><div className="section-heading"><span>HOW IT WORKS</span><h2>From idea to ready-to-edit assets.</h2></div>
    <div className="how-grid">{steps.map(([Icon, title, body], index) => <article key={title}><span className="feature-icon"><Icon size={22} /></span><p className="step-number">STEP {index + 1}</p><h3>{title}</h3><p>{body}</p></article>)}</div>
  </div></section>;
}

export function ExampleGrid() {
  return <div className="example-grid">{examples.map((example) => <article key={example.id} className="example-card">
    <Link href={`/examples/${example.id}`} className="example-visual" style={{ backgroundColor: themes[example.theme].colors[1] }} aria-label={`Read ${example.title}`}><Cover theme={example.theme} title={example.title} business={example.business} compact /></Link>
    <div><span>{example.category} · Fictional demo</span><h3><Link href={`/examples/${example.id}`}>{example.title}</Link></h3><p>{example.subtitle}</p></div>
  </article>)}</div>;
}

export function TemplateGrid() {
  const titles = ["A Clear Plan", "The Client Playbook", "A Better Handoff", "The Refined Guide", "Make It Happen"];
  return <div className="template-grid">{themeIds.map((key, i) => <article className="template-card" key={key}>
    <Link href={`/templates#${key}`} className="template-visual" style={{ backgroundColor: themes[key].colors[1] }} aria-label={themes[key].name}><Cover theme={key} title={titles[i]} business="BundleKit Studio" compact /></Link>
    <div id={key}><h3>{themes[key].name}</h3><p>{themes[key].description}</p></div>
  </article>)}</div>;
}

export function PricingCards() {
  return <div className="pricing-grid">{planIds.map((key) => { const plan = plans[key]; return <article className={`price-card ${key === "professional" ? "price-featured" : ""}`} key={key}>
    <h3>{plan.name}</h3><p>{plan.description}</p><div className="price"><strong>{"$"}{plan.cents / 100}</strong><span>USD · one time</span></div>
    <Button asChild variant={key === "professional" ? "primary" : "outline"}><Link href={`/register?next=/studio/billing?plan=${key}`}>Choose {plan.name} <ArrowRight size={16} /></Link></Button>
    <ul>{plan.features.map((feature) => <li key={feature}><Check size={16} />{feature}</li>)}</ul>
  </article>; })}</div>;
}

const faqs = [
  ["What do I get with a project credit?", "One credit unlocks one campaign. You choose which assets to generate and can edit and re-export that project. Selected download formats depend on the package you used."],
  ["What can I preview for free?", "After creating an account, you can approve a campaign brief and preview a watermarked cover, two sample pages, an outline, and the assets selected for the campaign."],
  ["Can I use my own branding?", "Yes. Apply a saved brand kit with a logo, colors, and typography. Professional and Agency packages include additional brand kits and templates."],
  ["What can I publish or send from BundleKit?", "Publish a Lead Follow-Up Assessment on a shareable page. Export campaign landing page copy and email sequence drafts for your other tools. With email sending configured, send individual follow-ups from a lead’s record when they have opted in."],
  ["How does BundleKit count booked calls?", "Connect Calendly and choose an event for the assessment. A booking counts when Calendly confirms it. BundleKit also records cancellations and attributes each booking back to its assessment and campaign."],
  ["Which files can I download?", "Starter includes PDF documents, text copy, and PNG images. Professional includes editable DOCX files and ZIP downloads. Agency includes all supported formats and white-label exports."],
] as const;

export function Faq() {
  return <section className="section shell faq-layout"><div className="section-heading left"><span>FAQ</span><h2>Questions before you start?</h2><Link href="/contact">Contact support <ArrowUpRight size={16} /></Link></div><div className="faq-list">{faqs.map(([q, a]) => <details key={q}><summary>{q}<Plus size={18} aria-hidden /></summary><p>{a}</p></details>)}</div></section>;
}

export function ClosingCTA() {
  return <section className="shell section closing-wrap"><div className="closing"><div><h2>What could your existing content become?</h2><p>Start a campaign and see your branded sample pages.</p></div><Button asChild><Link href="/register">Create My Campaign <ArrowRight size={18} /></Link></Button></div></section>;
}

export function HeaderContent({ label, title, body }: { label: string; title: string; body: string }) {
  return <section className="page-intro"><div className="shell section-heading"><span>{label}</span><h1>{title}</h1><p>{body}</p></div></section>;
}

export function Breadcrumb({ title }: { title: string }) {
  return <p className="breadcrumb"><Link href="/examples">All examples</Link><ChevronRight size={14} />{title}</p>;
}

export function DownloadExample({ id }: { id: string }) {
  return <Button asChild variant="outline"><a href={`/examples/${id}.pdf`} download><ArrowDown size={17} /> Download example PDF</a></Button>;
}
