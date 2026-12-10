import Link from "next/link";
import { AccountControls } from "@/components/account-controls";
import { StudioHeading } from "@/components/studio-shell";
import { isAdministrator } from "@/server/admin";
import { requireAccount } from "@/server/auth";

export default async function Account() {
  const { user } = await requireAccount();
  const admin = await isAdministrator(user.id);
  return <div className="studio-content narrow"><StudioHeading title="Account settings" description="Manage sign-in and your account data." />
    {admin && <p className="notice"><Link href="/studio/admin">Open administration dashboard</Link></p>}
    <AccountControls email={user.email ?? "Your account"} /></div>;
}
