import Link from "next/link";
import { ArrowRight, FlaskConical, UsersRound } from "lucide-react";
import { Button } from "./ui/button";

export function AdminWorkspaceNav({ area }: { area: "overview" | "users" }) {
  return <div className="admin-toolbar">
    <nav className="asset-tabs" aria-label="Administration navigation">
      <Link href="/studio/admin" aria-current={area === "overview" ? "page" : undefined}>Overview</Link>
      <Link href="/studio/admin/users" aria-current={area === "users" ? "page" : undefined}><UsersRound size={16} /> Users</Link>
    </nav>
    <Button asChild size="small"><Link href="/studio/new"><FlaskConical size={16} /> New test campaign <ArrowRight size={15} /></Link></Button>
  </div>;
}

export function AdminMigrationNotice() {
  return <p className="notice" role="status">Apply the admin workspace migration in Supabase to enable the user directory and complimentary campaigns.</p>;
}
