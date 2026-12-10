const connectionUrl = "NEXT_PUBLIC_SUPABASE_URL";
const publishableKey = "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY";
type Environment = Readonly<Record<string, string | undefined>>;

function projectUrl(env: Environment) {
  const value = env[connectionUrl]?.trim() || env.SUPABASE_URL?.trim();
  if (!value) return { error: `Set ${connectionUrl} on this deployment and redeploy.` };
  try {
    const url = new URL(value);
    if (["https:", "http:"].includes(url.protocol) && !url.username && !url.password && !url.search && !url.hash) {
      return { url: value };
    }
  } catch { /* Return a configuration message without echoing the URL. */ }
  return { error: `Set ${connectionUrl} to a valid Supabase project URL.` };
}

function jwtRole(key: string) {
  const parts = key.split(".");
  if (parts.length !== 3) return undefined;
  try {
    const claims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as { role?: string };
    return claims.role;
  } catch { return undefined; }
}

export function publicSupabaseConfig(env: Environment = process.env) {
  const project = projectUrl(env);
  if (!project.url) return { error: project.error };
  const key = env[publishableKey]?.trim() || env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()
    || env.SUPABASE_PUBLISHABLE_KEY?.trim() || env.SUPABASE_ANON_KEY?.trim();
  if (!key) return { error: `Set ${publishableKey} on this deployment and redeploy.` };
  if (!key.startsWith("sb_publishable_") && jwtRole(key) !== "anon") {
    return { error: `Set ${publishableKey} to the publishable or legacy anon key from the same Supabase project.` };
  }
  return { url: project.url, key };
}

export function supabaseServiceKey(env: Environment = process.env) {
  return env.SUPABASE_SERVICE_ROLE_KEY?.trim() || env.SUPABASE_SECRET_KEY?.trim();
}

export function serviceSupabaseConfig(env: Environment = process.env) {
  const project = projectUrl(env);
  if (!project.url) throw new Error(project.error);
  const key = supabaseServiceKey(env);
  if (!key || (!key.startsWith("sb_secret_") && jwtRole(key) !== "service_role")) {
    throw new Error("Set SUPABASE_SERVICE_ROLE_KEY to the server secret or legacy service_role key.");
  }
  return { url: project.url, key };
}

export function supabaseAuthMessage(error: { code?: string; status?: number; name?: string; message: string }, fallback: string) {
  if (/invalid api key|no api key/i.test(error.message)) {
    return "Supabase rejected the API key. Use the publishable key from the same project as the configured URL.";
  }
  if (error.name === "AuthRetryableFetchError" || error.status === 0 || (error.status ?? 0) >= 500) {
    return "Supabase Auth is temporarily unavailable. Check the project URL and project status.";
  }
  if (error.code === "email_not_confirmed") return "Confirm your email before signing in.";
  if (error.status === 429) return "Too many authentication requests. Wait a moment and try again.";
  return fallback;
}
