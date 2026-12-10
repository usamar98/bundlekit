import { cache } from "react";
import { notFound } from "next/navigation";
import { requireAccount } from "./auth";
import { db, verifyData, type JobStatus, type Order } from "./db";
import { supabaseServiceKey } from "./supabase-config";

export const isAdministrator = cache(async (userId: string) => {
  if (!supabaseServiceKey()) return false;
  const role = verifyData(await db().from("admin_roles").select("user_id").eq("user_id", userId).maybeSingle<{ user_id: string }>());
  return role?.user_id === userId;
});

export async function requireAdministrator() {
  const account = await requireAccount();
  if (!await isAdministrator(account.user.id)) notFound();
  return account;
}

export function isMissingAdminWorkspace(error: { code: string }) {
  return ["PGRST202", "42883"].includes(error.code);
}

export async function adminRead<T>(functionName: string, args: Record<string, unknown>) {
  const { data, error } = await db().rpc(functionName, args);
  if (error && isMissingAdminWorkspace(error)) return { ready: false } as const;
  if (error) throw new Error(`Could not load the admin workspace (${error.code}).`);
  return { ready: true, data: data as T } as const;
}

export async function adminUsersPage(adminId: string, query: string, page: number) {
  const pageSize = 25;
  const result = await adminRead<AdminUser[]>("bk_admin_users", {
    p_admin: adminId, p_query: query, p_offset: (page - 1) * pageSize, p_limit: pageSize + 1,
  });
  if (!result.ready) return result;
  return { ready: true, users: result.data.slice(0, pageSize), hasMore: result.data.length > pageSize } as const;
}

export type AdminUser = {
  id: string;
  email: string | null;
  created_at: string;
  email_confirmed_at: string | null;
  last_sign_in_at: string | null;
  banned_until: string | null;
  suspended: boolean;
  credits: number;
  administrator: boolean;
};

type AdminJob = {
  id: string;
  kind: string;
  status: JobStatus;
  attempts: number;
  updated_at: string;
};

export type AdminUserDetails = {
  account: AdminUser & { provider: string | null };
  project_count: number;
  brand_count: number;
  download_count: number;
  ai_calls: number;
  projects: { id: string; title: string | null; mode: string | null; status: string; plan: string | null; updated_at: string; complimentary: boolean }[];
  orders: Pick<Order, "id" | "plan" | "status" | "amount" | "currency" | "refunded_amount" | "credits" | "refunded_credits" | "created_at" | "paid_at">[];
  credit_activity: { id: string; delta: number; reason: string; order_id: string; project_id: string | null; created_at: string }[];
  jobs: AdminJob[];
};

export type AdminMetrics = {
  users: number;
  new_users?: number;
  paying_customers: number;
  revenue_cents: number;
  refunded_cents: number;
  projects: number;
  generated: number;
  failed: number;
  test_campaigns?: number;
  estimated_usd: number | null;
  ai_calls: number;
  ai_unpriced: number;
  transactions: { id: string; user_id?: string | null; plan: string; amount: number; refunded_amount: number; status: string }[];
  active_jobs?: (AdminJob & { user_id: string; progress: string })[];
  system_errors: (AdminJob & { user_id?: string })[];
};
