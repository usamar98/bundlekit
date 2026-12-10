const connectionUrl = "NEXT_PUBLIC_SUPABASE_URL";
const publishableKey = "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY";
type Environment = Readonly<Record<string, string | undefined>>;

function envValue(env: Environment, name: string) {
  const supplied = env[name]?.trim();
  if (!supplied) return undefined;
  const assignment = name + "=";
  const value = supplied.startsWith(assignment) ? supplied.slice(assignment.length).trim() : supplied;
  const quote = value[0];
  if ((quote === '"' || quote === "'") && value.endsWith(quote)) return value.slice(1, -1).trim() || undefined;
  return value || undefined;
}

function projectUrl(env: Environment) {
  const value = envValue(env, connectionUrl) ?? envValue(env, "SUPABASE_URL");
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
  if (parts.length !== 3 || parts.some((part) => !/^[A-Za-z0-9_-]+$/.test(part))) return undefined;
  try {
    const claims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as { role?: string };
    return claims.role;
  } catch { return undefined; }
}

export function publicSupabaseConfig(env: Environment = process.env) {
  const project = projectUrl(env);
  if (!project.url) return { error: project.error };
  const candidates = [publishableKey, "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_ANON_KEY"]
    .map((name) => envValue(env, name));
  const key = candidates.find((value) => value && (/^sb_publishable_[A-Za-z0-9_-]+$/.test(value) || jwtRole(value) === "anon"));
  if (key) return { url: project.url, key };
  if (!candidates.some(Boolean)) return { error: `Set ${publishableKey} on this deployment and redeploy.` };
  return { error: `Set ${publishableKey} to the publishable or legacy anon key from the same Supabase project.` };
}

export function supabaseServiceKey(env: Environment = process.env) {
  return envValue(env, "SUPABASE_SERVICE_ROLE_KEY") ?? envValue(env, "SUPABASE_SECRET_KEY");
}

export function serviceSupabaseConfig(env: Environment = process.env) {
  const project = projectUrl(env);
  if (!project.url) throw new Error(project.error);
  const key = supabaseServiceKey(env);
  if (!key || (!/^sb_secret_[A-Za-z0-9_-]+$/.test(key) && jwtRole(key) !== "service_role")) {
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
