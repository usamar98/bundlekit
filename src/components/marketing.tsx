import Link from "next/link";
import { ArrowDown, ArrowRight, ArrowUpRight, BookOpen, Check, ChevronRight, CircleHelp, FileText, Layers3, LayoutTemplate, ListChecks, Mail, Plus, ShieldCheck, Sparkles, WandSparkles, Workflow } from "lucide-react";
import { assets, campaignAssets, planIds, plans, themes, themeIds, type Theme } from "@/lib/catalog";
import { examples } from "@/lib/example-campaigns";
import { assetIcons } from "./icons";
import { Button } from "./ui/button";

const sections = [["Features", "/features"], ["Examples", "/examples"], ["Templates", "/templates"], ["Pricing", "/pricing"]] as const;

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
    <div><Logo /><p>Turn what you know into a campaign<br /> people can use.</p></div>
    <div><strong>Product</strong>{sections.map(([title, href]) => <Link key={href} href={href}>{title}</Link>)}</div>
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

function HeroPreview() {
  const example = examples[0];
  return <div className="hero-preview" aria-label="Example campaign for a fictional marketing agency">
    <div className="preview-grid-lines" aria-hidden />
    <div className="product-window">
      <div className="window-bar"><div aria-hidden className="window-dots"><i /><i /><i /></div><span>Campaign preview</span><span className="window-indicator" aria-hidden /></div>
      <div className="window-body">
        <div className="window-sidebar" aria-hidden>
          <span className="window-brand"><Layers3 size={15} /> BundleKit AI</span>
          <span className="window-side-label">CAMPAIGN ASSETS</span>
          <span className="window-active"><BookOpen size={13} /> Lead Magnet</span>
          <span><FileText size={13} /> Workbook</span>
          <span><ListChecks size={13} /> Checklist</span>
          <span><LayoutTemplate size={13} /> Landing Page</span>
          <span><Mail size={13} /> Email Sequence</span>
        </div>
        <div className="window-main">
          <div className="window-title"><div><span>FIELDWORK STUDIO</span><p>Client Onboarding Campaign</p></div><span className="preview-pill"><i /> Example</span></div>
          <div className="window-stage">
            <div className="stage-sheet" aria-hidden><span /><span /><span /><span /><span /><span /><span /></div>
            <Cover theme="editorial" title={example.title} business={example.business} subtitle="A better first week, from kickoff to handoff." />
          </div>
        </div>
      </div>
    </div>
    <Link href="/examples/agency" className="sample-card">
      <span className="sample-icon"><FileText size={20} strokeWidth={1.8} /></span>
      <span><strong>See what you can make</strong><small>Preview a sample campaign</small></span>
      <ArrowUpRight size={17} aria-hidden />
    </Link>
  </div>;
}

export function Hero() {
  return <section className="hero"><div className="shell hero-grid">
    <div className="hero-copy">
      <span className="hero-label"><Sparkles size={15} /> AI Lead Magnet Campaign Studio</span>
      <h1>Turn your existing content into a complete <em>lead magnet campaign.</em></h1>
      <p>Create professionally designed guides, workbooks, checklists, landing page copy, email sequences and promotional assets — all from one business input.</p>
      <div className="hero-actions"><Button asChild><Link href="/register">Create My Campaign <ArrowRight size={19} /></Link></Button><Button asChild variant="outline"><Link href="/examples">Explore Example Campaigns</Link></Button></div>
      <span className="hero-note"><Check size={15} /> Free preview before you buy</span>
    </div>
    <HeroPreview />
  </div></section>;
}

export function AssetStrip() {
  return <section className="asset-strip" aria-label="Included campaign assets"><div className="shell asset-strip-inner">
    {campaignAssets.map((key) => { const Icon = assetIcons[key]; return <Link href={`/features#${key}`} key={key}><Icon size={18} strokeWidth={1.7} /><span>{assets[key].short}</span></Link>; })}
  </div></section>;
}

export function AssetGrid() {
  return <div className="assets-grid">{campaignAssets.map((key) => {
    const Icon = assetIcons[key];
    return <article className="feature-card" key={key} id={key}><span className="feature-icon"><Icon size={22} strokeWidth={1.8} /></span><h3>{assets[key].name}</h3><p>{assets[key].description}</p><Link href={`/register?next=/studio/new?asset=${key}`}>Create this asset <ArrowUpRight size={15} /></Link></article>;
  })}</div>;
}

export function Transformation() {
  return <section className="section shell" id="workflow"><div className="section-heading"><span>FROM SOURCE TO CAMPAIGN</span><h2>One input. A whole campaign.</h2><p>Start with the expertise you already have. Give your audience something they can use.</p></div>
    <div className="transform-grid">
      <article className="transform-card"><div className="transform-title"><span className="feature-icon"><FileText size={20} /></span><div><small>YOUR INPUT</small><h3>A few onboarding notes</h3></div></div>
        <blockquote>“We agree on a project goal in the kickoff. One person owns approvals. At the end of the first week, we send a timeline with next steps.”</blockquote><p>Paste notes, bring a webpage, or import a PDF or DOCX.</p></article>
      <span className="transform-arrow"><ArrowRight size={23} /></span>
      <article className="transform-card transform-output"><div className="transform-title"><span className="feature-icon"><Sparkles size={20} /></span><div><small>YOUR CAMPAIGN</small><h3>The Client Onboarding Playbook</h3></div></div>
        <ul>{["A guide to the first week", "An onboarding workbook and checklist", "Opt-in copy, emails, and promotion"].map((line) => <li key={line}><Check size={16} />{line}</li>)}</ul>
        <Link href="/examples/agency">Open the sample <ArrowUpRight size={15} /></Link></article>
    </div>
  </section>;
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

export function ExampleGrid({ compact = false }: { compact?: boolean }) {
  return <div className="example-grid">{(compact ? examples.slice(0, 3) : examples).map((example) => <article key={example.id} className="example-card">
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
    <h3>{plan.name}</h3><p>{plan.description}</p><div className="price"><strong>${"$"}{plan.cents / 100}</strong><span>USD · one time</span></div>
    <Button asChild variant={key === "professional" ? "primary" : "outline"}><Link href={`/register?next=/studio/billing?plan=${key}`}>Choose {plan.name} <ArrowRight size={16} /></Link></Button>
    <ul>{plan.features.map((feature) => <li key={feature}><Check size={16} />{feature}</li>)}</ul>
  </article>; })}</div>;
}

const faqs = [
  ["What do I get with a project credit?", "One credit unlocks one campaign. You choose which assets to generate and can edit and re-export that project. Selected download formats depend on the package you used."],
  ["What can I preview for free?", "After creating an account, you can approve a campaign brief and preview a watermarked cover, two sample pages, an outline, and the assets selected for the campaign."],
  ["Can I use my own branding?", "Yes. Apply a saved brand kit with a logo, colors, and typography. Professional and Agency packages include additional brand kits and templates."],
  ["Can I publish the landing page or send the emails here?", "The studio produces editable marketing copy and a landing page preview. Take the finished content into your preferred website builder or email tool."],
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

export function Homepage() {
  return <>
    <Hero /><AssetStrip /><Transformation />
    <section className="section shell"><div className="section-heading"><span>THE CAMPAIGN TOOLKIT</span><h2>Give every asset the same strategy.</h2><p>Your guide, follow-up copy, and promotional graphics all start with one approved brief.</p></div><AssetGrid /></section>
    <HowItWorks />
    <section className="section shell"><div className="split-heading"><div className="section-heading left"><span>EXAMPLE CAMPAIGNS</span><h2>See what your campaign could look like.</h2><p>Examples for agencies, coaches, creators, and small teams.</p></div><Button asChild variant="outline"><Link href="/examples">See all six examples <ArrowUpRight size={17} /></Link></Button></div><ExampleGrid compact /></section>
    <section className="section section-soft"><div className="shell"><div className="section-heading"><span>DOCUMENT TEMPLATES</span><h2>Choose a look that fits your brand.</h2></div><TemplateGrid /></div></section>
    <section className="section shell"><div className="section-heading"><span>CAMPAIGN WORKFLOW</span><h2>Keep the brief, design, and copy together.</h2></div>
      <div className="comparison"><div><span className="feature-icon"><CircleHelp size={22} /></span><h3>Building assets individually</h3><p>Write a brief, draft each asset, format documents, and check that the messaging matches across tools.</p></div><div><span className="feature-icon"><ShieldCheck size={22} /></span><h3>Building with BundleKit AI</h3><p>Approve one brief, apply a brand kit, and revise individual assets in the same project.</p></div></div>
    </section>
    <section className="section section-soft" id="pricing"><div className="shell"><div className="section-heading"><span>PREPAID PROJECT CREDITS</span><h2>Pay per project.</h2><p>Preview your campaign first. Buy credits when you’re ready to generate the full set.</p></div><PricingCards /></div></section>
    <Faq /><ClosingCTA />
  </>;
}

export function Breadcrumb({ title }: { title: string }) {
  return <p className="breadcrumb"><Link href="/examples">All examples</Link><ChevronRight size={14} />{title}</p>;
}

export function DownloadExample({ id }: { id: string }) {
  return <Button asChild variant="outline"><a href={`/examples/${id}.pdf`} download><ArrowDown size={17} /> Download example PDF</a></Button>;
}
