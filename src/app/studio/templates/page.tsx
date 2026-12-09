import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { TemplateGrid } from "@/components/marketing";
import { StudioHeading } from "@/components/studio-shell";
import { Button } from "@/components/ui/button";

export default function StudioTemplates() {
  return <div className="studio-content"><StudioHeading title="Document templates" description="Preview a style, then apply it in a project’s design settings."
    action={<Button asChild><Link href="/studio/projects">Open projects <ArrowRight size={17} /></Link></Button>} /><TemplateGrid /></div>;
}
