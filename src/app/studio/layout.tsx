import type { Metadata } from "next";
import { StudioShell } from "@/components/studio-shell";
import { requireAccount } from "@/server/auth";
import { verifyData } from "@/server/db";

export const metadata: Metadata = { robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function Layout({ children }: { children: React.ReactNode }) {
  const { user, client } = await requireAccount();
  const profile = verifyData(await client.from("profiles").select("credits").eq("user_id", user.id).maybeSingle<{ credits: number }>());
  return <StudioShell credits={profile?.credits ?? 0} email={user.email ?? "Your account"}>{children}</StudioShell>;
}
