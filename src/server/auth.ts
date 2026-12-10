import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createServerClient } from "@supabase/ssr";
import { UserError } from "./db";
import { publicSupabaseConfig } from "./supabase-config";

export async function authClient() {
  const config = publicSupabaseConfig();
  if (!config.url) throw new UserError(config.error);
  const cookieStore = await cookies();
  return createServerClient(config.url, config.key, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (items) => {
        try {
          for (const { name, value, options } of items) cookieStore.set(name, value, options);
        } catch {
          // Refresh cookies are written by the proxy during page requests.
        }
      },
    },
  });
}

export const currentAccount = cache(async () => {
  if (!publicSupabaseConfig().url) return null;
  const client = await authClient();
  const { data, error } = await client.auth.getUser();
  return !error && data.user ? { client, user: data.user } : null;
});

export async function requireAccount() {
  const account = await currentAccount();
  if (!account) redirect("/login?next=/studio");
  return account;
}

export async function mutationAccount() {
  const account = await currentAccount();
  if (!account) throw new UserError("Sign in to continue.");
  return account;
}

export function nextPath(value: unknown, fallback = "/studio") {
  if (typeof value !== "string" || !/^\/studio(?:[/?]|$)/.test(value) || /[\\\s]/.test(value)) return fallback;
  return value;
}
