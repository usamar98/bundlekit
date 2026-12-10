"use server";

import { z } from "zod";
import { adminUsersPage, isAdministrator } from "@/server/admin";
import { perform } from "@/server/action-result";
import { mutationAccount } from "@/server/auth";
import { UserError } from "@/server/db";

export async function findAdminUsers(query: string, page: number) {
  return perform(async () => {
    const { user } = await mutationAccount();
    if (!await isAdministrator(user.id)) throw new UserError("Administrator access required.");
    const term = z.string().trim().max(150).parse(query);
    const offsetPage = z.number().int().min(1).max(1_000_000).parse(page);
    const result = await adminUsersPage(user.id, term, offsetPage);
    if (!result.ready) throw new UserError("Apply the admin workspace migration to enable the user directory.");
    return { users: result.users, hasMore: result.hasMore };
  });
}
