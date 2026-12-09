import { DownloadsList } from "@/components/account-controls";
import { Empty, StudioHeading } from "@/components/studio-shell";
import { requireAccount } from "@/server/auth";
import { verifyData, type ExportRow } from "@/server/db";

export default async function Downloads() {
  const { client, user } = await requireAccount();
  const files = verifyData(await client.from("exports").select("id, project_id, asset_kind, filename, revision, selector, created_at")
    .eq("user_id", user.id).order("created_at", { ascending: false }).limit(100).returns<ExportRow[]>()) ?? [];
  return <div className="studio-content"><StudioHeading title="Downloads" description="Access privately stored export files from your campaigns." />{files.length ? <DownloadsList downloads={files} /> : <Empty text="Generated and exported campaign files will appear here." />}</div>;
}
