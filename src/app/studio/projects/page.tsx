import Link from "next/link";
import { Plus } from "lucide-react";
import { ProjectsList, StudioHeading } from "@/components/studio-shell";
import { Button } from "@/components/ui/button";
import { requireAccount } from "@/server/auth";
import { verifyData, type Project } from "@/server/db";

export default async function Projects() {
  const { user, client } = await requireAccount();
  const projects = verifyData(await client.from("projects").select("*").eq("user_id", user.id)
    .order("updated_at", { ascending: false }).limit(100).returns<Project[]>()) ?? [];
  return <div className="studio-content"><StudioHeading title="Projects" description="Pick up where you left off." action={<Button asChild><Link href="/studio/new"><Plus size={18} /> New campaign</Link></Button>} /><ProjectsList projects={projects} /></div>;
}
