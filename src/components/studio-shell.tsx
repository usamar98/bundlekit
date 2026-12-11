import Link from "next/link";
import { ArrowRight, Boxes, ClipboardCheck, Download, FileStack, FolderOpen, LayoutDashboard, LayoutTemplate, Plus, Settings2, ShieldCheck, UsersRound, Wallet } from "lucide-react";
import type { Project } from "@/server/db";
import { assets, campaignAssets } from "@/lib/catalog";
import { assetIcons } from "./icons";
import { Button } from "./ui/button";
import { Logo } from "./marketing";

const navigation = [
  [LayoutDashboard, "Overview", "/studio"], [FolderOpen, "Projects", "/studio/projects"],
  [ClipboardCheck, "Assessments", "/studio/assessments"], [UsersRound, "Leads", "/studio/leads"],
  [Boxes, "Brand kits", "/studio/brands"], [LayoutTemplate, "Templates", "/studio/templates"],
  [Download, "Downloads", "/studio/downloads"], [Wallet, "Billing", "/studio/billing"], [Settings2, "Settings", "/studio/account"],
] as const;

export function StudioShell({ children, credits, email, administrator }: { children: React.ReactNode; credits: number; email: string; administrator: boolean }) {
  return <div className="studio-shell">
    <aside className="studio-sidebar"><Logo href="/studio" /><Button asChild><Link href="/studio/new"><Plus size={18} /> New campaign</Link></Button>
      <nav aria-label="Workspace navigation">
        {navigation.map(([Icon, name, href]) => <Link href={href} key={href}><Icon size={17} />{name}</Link>)}
        {administrator && <Link href="/studio/admin"><ShieldCheck size={17} />Administration</Link>}
      </nav>
      <div className="sidebar-bottom">
        {administrator
          ? <Link href="/studio/admin" className="sidebar-credits"><ShieldCheck size={16} /><span>Admin testing</span><ArrowRight size={14} /></Link>
          : <Link href="/studio/billing" className="sidebar-credits"><Wallet size={16} /><span>{credits} {credits === 1 ? "credit" : "credits"}</span><ArrowRight size={14} /></Link>}
        <span className="sidebar-email" title={email}>{email}</span>
      </div>
    </aside>
    <main id="main-content" className="studio-main">{children}</main>
  </div>;
}

export function StudioHeading({ title, description, action }: { title: string; description?: string; action?: React.ReactNode }) {
  return <div className="studio-heading"><div><h1>{title}</h1>{description && <p>{description}</p>}</div>{action}</div>;
}

export function Empty({ text, children }: { text: string; children?: React.ReactNode }) {
  return <div className="studio-empty"><span className="feature-icon"><FileStack size={22} /></span><p>{text}</p>{children}</div>;
}

export function ProjectsList({ projects }: { projects: Project[] }) {
  if (!projects.length) return <Empty text="Your saved campaigns will appear here."><Button asChild size="small" variant="outline"><Link href="/studio/new"><Plus size={17} /> Create a campaign</Link></Button></Empty>;
  return <div className="record-list">{projects.map((project) => <Link key={project.id} className="record-row" href={`/studio/projects/${project.id}`}>
    <span className="feature-icon"><FileStack size={18} /></span><span className="record-main"><strong>{project.input.topic}</strong><small>{project.input.business} · {new Date(project.updated_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })}</small></span><span className="state-pill" data-state={project.status}>{project.status === "complete" ? "Unlocked" : project.status === "ready" ? "Brief approved" : "Draft"}</span><ArrowRight size={16} />
  </Link>)}</div>;
}

export function GeneratorCards() {
  return <div className="studio-generators">
    {campaignAssets.map((kind) => { const Icon = assetIcons[kind]; return <Link key={kind} className="generator-card" href={`/studio/new?asset=${kind}`}><span className="feature-icon"><Icon size={20} /></span><strong>{assets[kind].name}</strong><ArrowRight size={15} /></Link>; })}
  </div>;
}
