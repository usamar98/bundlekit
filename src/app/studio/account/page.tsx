import Link from "next/link";
import { AccountControls } from "@/components/account-controls";
import { StudioHeading } from "@/components/studio-shell";
import { requireAccount } from "@/server/auth";
import { db } from "@/server/db";

export default async function Account() {
  const { user } = await requireAccount();
  const { data: admin } = await db().from("admin_roles").select("user_id").eq("user_id", user.id).maybeSingle();
  return <div className="studio-content narrow"><StudioHeading title="Account settings" description="Manage sign-in and your account data." />
    {admin && <p className="notice"><Link href="/studio/admin">Open administration dashboard</Link></p>}
    <AccountControls email={user.email ?? "Your account"} /></div>;
}
