import { StudioHeading } from "@/components/studio-shell";
import { NewProjectForm } from "@/components/new-project";
import { settings } from "@/lib/config";
import { assetKindSchema } from "@/lib/schemas";
import { isAdministrator } from "@/server/admin";
import { requireAccount } from "@/server/auth";

export default async function NewProject({ searchParams }: { searchParams: Promise<{ asset?: string; mode?: string }> }) {
  const [query, { user }] = await Promise.all([searchParams, requireAccount()]);
  const administrator = await isAdministrator(user.id);
  const bundleEnabled = settings.bundleEnabled || administrator;
  const asset = assetKindSchema.safeParse(query.asset);
  const mode = bundleEnabled && query.mode === "bundle" ? "bundle" : "campaign";
  return <div className="studio-content narrow"><StudioHeading title="New campaign" description="Tell the strategist what you want your audience to learn or do." />
    {administrator && <p className="notice">Admin testing unlocks Agency features for campaigns you create here.</p>}
    <NewProjectForm initialMode={mode} asset={asset.success ? asset.data : null} bundleEnabled={bundleEnabled} /></div>;
}
