import { NextResponse } from "next/server";
import { uuid } from "@/lib/schemas";
import { currentAccount } from "@/server/auth";
import { db } from "@/server/db";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = uuid.safeParse((await params).id);
  const account = await currentAccount();
  if (!account || !id.success) return new Response("Download not found.", { status: 404 });
  const { data, error } = await account.client.from("exports").select("path, filename, asset_kind, mime")
    .eq("id", id.data).eq("user_id", account.user.id).maybeSingle();
  if (error || !data) return new Response("Download not found.", { status: 404 });
  const admin = db();
  const inline = new URL(request.url).searchParams.get("inline") === "1" && ["image/png", "image/jpeg"].includes(data.mime);
  const signed = await admin.storage.from("bundlekit-exports").createSignedUrl(data.path, 60, { download: inline ? undefined : data.filename });
  if (!signed.data?.signedUrl) return new Response("Download temporarily unavailable.", { status: 503 });
  if (!inline) await admin.from("audit_logs").insert({ event: "asset_downloaded", user_id: account.user.id, data: { kind: data.asset_kind } });
  return NextResponse.redirect(signed.data.signedUrl, { headers: { "Cache-Control": "private, no-store" } });
}
