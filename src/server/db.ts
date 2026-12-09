import { createClient } from "@supabase/supabase-js";
import { required } from "@/lib/config";
import type { AssetKind, Plan, Theme } from "@/lib/catalog";
import type { AssetContent, Brand, Brief, Design, Outline, ProjectInput } from "@/lib/schemas";

export function supabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  return url && key ? { url, key } : null;
}

export function db() {
  return createClient(required("NEXT_PUBLIC_SUPABASE_URL"), required("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export type Project = {
  id: string;
  user_id: string;
  input: ProjectInput;
  selected: AssetKind[];
  theme: Theme;
  paper: Design["paper"];
  brand_id: string | null;
  white_label: boolean;
  preview: AssetContent | null;
  outline: Outline | null;
  plan: Plan | null;
  status: "draft" | "ready" | "complete";
  updated_at: string;
};

export type BrandRow = { id: string; data: Brand; updated_at: string };
export type AssetRow = { id: string; kind: AssetKind; content: AssetContent; revision: number; updated_at: string };
export type BriefRow = { content: Brief; approved_at: string | null };
export type JobKind = "brief" | "preview" | "campaign" | "regenerate" | "export";
export type JobStatus = "queued" | "processing" | "completed" | "partially_completed" | "failed" | "cancelled";
export type Job = {
  id: string;
  project_id: string;
  user_id: string;
  kind: JobKind;
  status: JobStatus;
  attempts: number;
  max_attempts: number;
  input: Record<string, unknown>;
  progress: string;
  error: string | null;
  lease_token: string;
  reserved_plan: Plan | null;
};
export type JobView = Pick<Job, "id" | "kind" | "status" | "progress" | "error">;
export type ExportRow = { id: string; project_id: string; asset_kind: string; selector: string; revision: string; filename: string; created_at: string };
export type Order = {
  id: string;
  user_id: string;
  plan: Plan;
  status: "pending" | "paid" | "partially_refunded" | "refunded" | "expired" | "payment_failed";
  credits: number;
  rank: number;
  amount: number;
  currency: string;
  refunded_amount: number;
  refunded_credits: number;
  created_at: string;
  paid_at: string | null;
  stripe_session_id?: string | null;
};

export const orderFields = "id, user_id, plan, rank, status, credits, amount, currency, refunded_amount, refunded_credits, created_at, paid_at";
export const jobFields = "id, kind, status, progress, error";

export function verifyData<T>(result: { data: T; error: { message: string } | null }) {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

export class UserError extends Error {}

export async function rpc<T>(name: string, args: Record<string, unknown>) {
  const result = await db().rpc(name, args);
  if (!result.error) return result.data as T;
  if (result.error.code === "P0001") throw new UserError(result.error.message);
  throw new Error(`Database operation failed: ${name} (${result.error.code})`);
}
