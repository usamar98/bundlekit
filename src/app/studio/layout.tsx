import type { Metadata } from "next";
import { StudioShell } from "@/components/studio-shell";
import { isAdministrator } from "@/server/admin";
import { requireAccount } from "@/server/auth";
import { verifyData } from "@/server/db";

export const metadata: Metadata = { robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function Layout({ children }: { children: React.ReactNode }) {
  const { user, client } = await requireAccount();
  const [profile, administrator] = await Promise.all([
    client.from("profiles").select("credits").eq("user_id", user.id).maybeSingle<{ credits: number }>(),
    isAdministrator(user.id),
  ]);
  return <StudioShell credits={verifyData(profile)?.credits ?? 0} email={user.email ?? "Your account"} administrator={administrator}>{children}</StudioShell>;
}
