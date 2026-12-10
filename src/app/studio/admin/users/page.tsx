import { AdminUserDirectory } from "@/components/admin-user-directory";
import { AdminMigrationNotice, AdminWorkspaceNav } from "@/components/admin-workspace";
import { StudioHeading } from "@/components/studio-shell";
import { adminUsersPage, requireAdministrator } from "@/server/admin";

export default async function AdminUsers() {
  const { user } = await requireAdministrator();
  const directory = await adminUsersPage(user.id, "", 1);
  return <div className="studio-content">
    <StudioHeading title="Users" description="Review registrations, verification, sign-ins, and account activity. Newest accounts appear first." />
    <AdminWorkspaceNav area="users" />
    {directory.ready ? <AdminUserDirectory initialUsers={directory.users} initialHasMore={directory.hasMore} /> : <AdminMigrationNotice />}
  </div>;
}
