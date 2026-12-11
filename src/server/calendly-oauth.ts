import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { settings } from "@/lib/config";
import { uuid } from "@/lib/schemas";
import { UserError } from "./db";

export const calendlyOAuthScopes = ["users:read", "event_types:read", "scheduled_events:read", "webhooks:read", "webhooks:write"] as const;
export const calendlySettingsPath = "/studio/assessments/calendly";
export const calendlyOAuthCookie = "bundlekit_calendly_oauth";
export const calendlyStateMaxAge = 600;
export const calendlyOAuthCookiePath = "/api/calendly/oauth";

export type CalendlyOAuthConfig = {
  clientId: string;
  clientSecret: string;
  signingKey: string;
  encryptionKey: Buffer;
  origin: string;
  redirectUri: string;
};

export function calendlyOAuthConfig(): CalendlyOAuthConfig | null {
  const clientId = process.env.CALENDLY_OAUTH_CLIENT_ID?.trim();
  const clientSecret = process.env.CALENDLY_OAUTH_CLIENT_SECRET?.trim();
  const signingKey = process.env.CALENDLY_OAUTH_WEBHOOK_SIGNING_KEY?.trim();
  const encodedKey = process.env.CALENDLY_TOKEN_ENCRYPTION_KEY?.trim();
  if (!clientId || !clientSecret || !signingKey || !encodedKey || !/^[\w-]{43}$/.test(encodedKey)) return null;
  const encryptionKey = Buffer.from(encodedKey, "base64url");
  if (encryptionKey.length !== 32) return null;

  try {
    const app = new URL(settings.appUrl);
    const local = !process.env.VERCEL && app.protocol === "http:" && app.hostname === "localhost";
    if ((app.protocol !== "https:" && !local) || app.username || app.password) return null;
    return { clientId, clientSecret, signingKey, encryptionKey, origin: app.origin,
      redirectUri: new URL("/api/calendly/oauth/callback", app.origin).href };
  } catch {
    return null;
  }
}

export function sealCalendlySecret(value: string, config: CalendlyOAuthConfig, purpose: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", config.encryptionKey, iv);
  cipher.setAAD(Buffer.from(purpose, "utf8"));
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), ciphertext.toString("base64url")].join(".");
}

export function openCalendlySecret(value: string, config: CalendlyOAuthConfig, purpose: string) {
  const [version, nonce, tag, ciphertext, ...extra] = value.split(".");
  if (version !== "v1" || !nonce || !tag || !ciphertext || extra.length) throw new Error("Invalid Calendly credential.");
  const iv = Buffer.from(nonce, "base64url");
  const authTag = Buffer.from(tag, "base64url");
  if (iv.length !== 12 || authTag.length !== 16) throw new Error("Invalid Calendly credential.");
  const decipher = createDecipheriv("aes-256-gcm", config.encryptionKey, iv);
  decipher.setAAD(Buffer.from(purpose, "utf8"));
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, "base64url")), decipher.final()]).toString("utf8");
}

const stateSchema = z.object({ user: uuid, state: z.string().length(43), verifier: z.string().length(43), expiresAt: z.number() });
const statePurpose = "bundlekit:calendly:oauth-state";

export function startCalendlyOAuth(user: string, config: CalendlyOAuthConfig, now = Date.now()) {
  const state = randomBytes(32).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  const cookie = sealCalendlySecret(JSON.stringify({ user, state, verifier, expiresAt: now + calendlyStateMaxAge * 1000 }), config, statePurpose);
  const authorize = new URL("https://auth.calendly.com/oauth/authorize");
  authorize.search = new URLSearchParams({ client_id: config.clientId, response_type: "code", redirect_uri: config.redirectUri,
    scope: calendlyOAuthScopes.join(" "), state, code_challenge_method: "S256",
    code_challenge: createHash("sha256").update(verifier, "ascii").digest("base64url") }).toString();
  return { authorize, cookie };
}

export function calendlyOAuthVerifier(cookie: string | undefined, state: string | null, user: string, config: CalendlyOAuthConfig, now = Date.now()) {
  if (!cookie || !state || !/^[\w-]{43}$/.test(state)) return null;
  try {
    const saved = stateSchema.parse(JSON.parse(openCalendlySecret(cookie, config, statePurpose)));
    if (saved.user !== user || saved.expiresAt <= now || !timingSafeEqual(Buffer.from(saved.state), Buffer.from(state))) return null;
    return saved.verifier;
  } catch {
    return null;
  }
}

export class CalendlyReconnectRequired extends UserError {
  constructor() { super("Calendly access expired. Reconnect your account to update booking events."); }
}

const tokenSchema = z.object({
  access_token: z.string().min(1), refresh_token: z.string().min(1), expires_in: z.number().int().positive(), scope: z.string().optional(),
});

export type CalendlyTokens = z.infer<typeof tokenSchema>;

function calendlyAuthRequest(path: string, config: CalendlyOAuthConfig, grant: Record<string, string>) {
  const credentials = Buffer.from(`${config.clientId}:${config.clientSecret}`, "utf8").toString("base64");
  return fetch(`https://auth.calendly.com${path}`, {
    method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10_000),
    headers: { Authorization: `Basic ${credentials}`, "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams(grant),
  });
}

async function calendlyTokenRequest(config: CalendlyOAuthConfig, grant: Record<string, string>) {
  const response = await calendlyAuthRequest("/oauth/token", config, { ...grant, client_id: config.clientId });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = z.object({ error: z.string() }).safeParse(payload);
    if (grant.grant_type === "refresh_token" && error.data?.error === "invalid_grant") throw new CalendlyReconnectRequired();
    throw new UserError("Calendly could not authorize this connection. Try connecting again.");
  }
  const tokens = tokenSchema.parse(payload);
  const granted = tokens.scope?.split(/\s+/);
  if (granted && !granted.includes("default") && calendlyOAuthScopes.some((scope) => !granted.includes(scope))) {
    throw new UserError("Approve all of the requested Calendly permissions to connect booking tracking.");
  }
  return tokens;
}

export function exchangeCalendlyCode(config: CalendlyOAuthConfig, code: string, verifier: string) {
  return calendlyTokenRequest(config, { grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: config.redirectUri });
}

export function refreshCalendlyTokens(config: CalendlyOAuthConfig, refreshToken: string) {
  return calendlyTokenRequest(config, { grant_type: "refresh_token", refresh_token: refreshToken });
}

export function revokeCalendlyToken(config: CalendlyOAuthConfig, refreshToken: string) {
  return calendlyAuthRequest("/oauth/revoke", config, { token: refreshToken, client_id: config.clientId, client_secret: config.clientSecret });
}
