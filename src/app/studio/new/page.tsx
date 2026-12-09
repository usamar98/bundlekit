import { StudioHeading } from "@/components/studio-shell";
import { NewProjectForm } from "@/components/new-project";
import { settings } from "@/lib/config";
import { assetKindSchema } from "@/lib/schemas";

export default async function NewProject({ searchParams }: { searchParams: Promise<{ asset?: string; mode?: string }> }) {
  const query = await searchParams;
  const asset = assetKindSchema.safeParse(query.asset);
  const mode = settings.bundleEnabled && query.mode === "bundle" ? "bundle" : "campaign";
  return <div className="studio-content narrow"><StudioHeading title="New campaign" description="Tell the strategist what you want your audience to learn or do." />
    <NewProjectForm initialMode={mode} asset={asset.success ? asset.data : null} bundleEnabled={settings.bundleEnabled} /></div>;
}
