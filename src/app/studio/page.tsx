import Link from "next/link";
import { ArrowRight, Plus, Sparkles } from "lucide-react";
import { GeneratorCards, ProjectsList, StudioHeading } from "@/components/studio-shell";
import { Button } from "@/components/ui/button";
import { requireAccount } from "@/server/auth";
import { verifyData, type Project } from "@/server/db";

export default async function Dashboard() {
  const { user, client } = await requireAccount();
  const [projects, brands] = await Promise.all([
    client.from("projects").select("*").eq("user_id", user.id).order("updated_at", { ascending: false }).limit(6).returns<Project[]>(),
    client.from("brands").select("id", { head: true, count: "exact" }).eq("user_id", user.id),
  ]);
  return <div className="studio-content">
    <StudioHeading title="Campaign Studio" description="Create, edit, and download your campaign assets." action={<Button asChild><Link href="/studio/new"><Plus size={18} /> New campaign</Link></Button>} />
    <section className="studio-welcome"><span className="feature-icon"><Sparkles size={24} /></span><div><h2>Create a complete campaign</h2><p>Start with one source and build a guide, workbooks, follow-up copy, and branded graphics around a shared brief.</p></div><Button asChild><Link href="/studio/new">Create campaign <ArrowRight size={16} /></Link></Button></section>
    <section><div className="studio-section-heading"><h2>Start with an asset</h2></div><GeneratorCards /></section>
    <section><div className="studio-section-heading"><h2>Recent projects</h2><Link href="/studio/projects">View all <ArrowRight size={15} /></Link></div><ProjectsList projects={verifyData(projects) ?? []} /></section>
    <section className="studio-panel row-panel"><div><h2>Brand kits</h2><p>{brands.count ? `${brands.count} saved brand ${brands.count === 1 ? "kit" : "kits"}` : "Save your colors, logo, and voice for reuse."}</p></div><Button asChild variant="outline" size="small"><Link href="/studio/brands">Manage brand kits</Link></Button></section>
  </div>;
}
