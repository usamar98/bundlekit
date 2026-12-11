import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { uuid } from "@/lib/schemas";
import {
  calendlyEventSchema, calendlyEventUri, ensureCalendlyWebhook, getCalendlyProfile, listCalendlyEvents, removeCalendlyWebhook,
} from "./assessment-calendar";
import { isAssessmentMigrationMissing } from "./assessments";
import {
  CalendlyReconnectRequired, openCalendlySecret, refreshCalendlyTokens, revokeCalendlyToken, sealCalendlySecret,
  type CalendlyOAuthConfig, type CalendlyTokens,
} from "./calendly-oauth";
import { db, UserError, verifyData } from "./db";

const connectionFields = "id, display_name, events, subscription_uri";
type ConnectionSummary = { id: string; display_name: string; events: unknown; subscription_uri: string | null };
type ConnectionIdentity = { user_id: string; calendly_user: string; calendly_organization: string };
type CredentialFields = { access_token: string | null; refresh_token: string | null; expires_at: string | null };
type Connection = ConnectionIdentity & CredentialFields & { id: string; subscription_uri: string | null; lease_id: string };
export type CalendlyAccount = { id: string; name: string; tracking: boolean; events: z.infer<typeof calendlyEventSchema>[] };

export async function getCalendlyAccounts(user: string) {
  const result = await db().from("calendly_connections").select(connectionFields)
    .eq("user_id", user).is("disconnected_at", null).order("display_name").returns<ConnectionSummary[]>();
  if (isAssessmentMigrationMissing(result.error)) return { migrationReady: false, accounts: [] as CalendlyAccount[] };
  const accounts: CalendlyAccount[] = (verifyData(result) ?? []).map(({ id, display_name, events, subscription_uri }) => ({
    id, name: display_name, tracking: Boolean(subscription_uri), events: z.array(calendlyEventSchema).parse(events),
  }));
  return { migrationReady: true, accounts };
}

export async function findCalendlyEvent(user: string, value: string) {
  const [id, uri] = z.tuple([uuid, calendlyEventUri]).parse(value.split("|"));
  const { accounts } = await getCalendlyAccounts(user);
  const event = accounts.find((account) => account.id === id && account.tracking)?.events.find((event) => event.uri === uri);
  return event ? { id, event } : null;
}

function credentialPurpose(connection: ConnectionIdentity, kind: "access" | "refresh") {
  return JSON.stringify(["bundlekit", "calendly", connection.user_id, connection.calendly_user, connection.calendly_organization, kind]);
}

function encryptedTokens(connection: ConnectionIdentity, tokens: CalendlyTokens, config: CalendlyOAuthConfig) {
  return {
    access_token: sealCalendlySecret(tokens.access_token, config, credentialPurpose(connection, "access")),
    refresh_token: sealCalendlySecret(tokens.refresh_token, config, credentialPurpose(connection, "refresh")),
    expires_at: new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
  };
}

export async function authorizeCalendlyAccount(user: string, tokens: CalendlyTokens, config: CalendlyOAuthConfig) {
  const profile = await getCalendlyProfile(tokens.access_token, "Calendly could not load the account. Approve user read access and try again.");
  const identity = { user_id: user, calendly_user: profile.uri, calendly_organization: profile.current_organization };
  const credentials = encryptedTokens(identity, tokens, config);
  const id = verifyData(await db().rpc("bk_save_calendly_authorization", {
    p_user: user, p_calendly_user: identity.calendly_user, p_organization: identity.calendly_organization,
    p_name: profile.name?.trim() || "Calendly account", p_access: credentials.access_token,
    p_refresh: credentials.refresh_token, p_expires: credentials.expires_at,
  })) as string | null;
  if (!id) throw new UserError("This Calendly account is being updated. Try connecting again in a moment.");
  await syncCalendlyAccount(user, id, config);
}

function leasedRow(client: SupabaseClient, connection: Connection, values: Partial<CredentialFields> & Record<string, unknown>) {
  return client.from("calendly_connections").update(values)
    .eq("id", connection.id).eq("user_id", connection.user_id).eq("lease_id", connection.lease_id);
}

async function updateLeasedRow(client: SupabaseClient, connection: Connection, values: Partial<CredentialFields> & Record<string, unknown>) {
  const saved = verifyData(await leasedRow(client, connection, values).select("id").maybeSingle());
  if (!saved) throw new UserError("The Calendly connection changed. Refresh the page and try again.");
}

async function withConnectionLease<T>(user: string, id: string, operation: (client: SupabaseClient, connection: Connection) => Promise<T>) {
  const client = db();
  const now = new Date();
  const leaseId = randomUUID();
  // A Calendly refresh token can be used once. Hold a database lease across remote calls and token storage.
  const connection = verifyData(await client.from("calendly_connections")
    .update({ lease_id: leaseId, lease_until: new Date(now.getTime() + 120_000).toISOString() })
    .eq("id", id).eq("user_id", user).is("disconnected_at", null).or(`lease_until.is.null,lease_until.lt.${now.toISOString()}`)
    .select("id, user_id, calendly_user, calendly_organization, access_token, refresh_token, expires_at, subscription_uri, lease_id")
    .maybeSingle<Connection>());
  if (!connection) throw new UserError("This Calendly account is unavailable or being updated. Refresh the page and try again.");
  try {
    return await operation(client, connection);
  } finally {
    const { error } = await leasedRow(client, connection, { lease_id: null, lease_until: null });
    if (error) console.error("[calendly] Connection lease release failed", error.code);
  }
}

function decryptToken(connection: Connection, kind: "access" | "refresh", config: CalendlyOAuthConfig) {
  const stored = connection[`${kind}_token`];
  if (!stored) throw new CalendlyReconnectRequired();
  try { return openCalendlySecret(stored, config, credentialPurpose(connection, kind)); }
  catch { throw new CalendlyReconnectRequired(); }
}

async function accessToken(client: SupabaseClient, connection: Connection, config: CalendlyOAuthConfig) {
  if (Date.parse(connection.expires_at ?? "") > Date.now() + 60_000) return decryptToken(connection, "access", config);
  const tokens = await refreshCalendlyTokens(config, decryptToken(connection, "refresh", config));
  await updateLeasedRow(client, connection, encryptedTokens(connection, tokens, config));
  return tokens.access_token;
}

export async function syncCalendlyAccount(user: string, id: string, config: CalendlyOAuthConfig) {
  await withConnectionLease(user, id, async (client, connection) => {
    const token = await accessToken(client, connection, config);
    const callback = new URL(`/api/calendly/bookings/${id}`, config.origin);
    const [events, subscription] = await Promise.allSettled([
      listCalendlyEvents(token, connection.calendly_user),
      ensureCalendlyWebhook(token, { uri: connection.calendly_user, current_organization: connection.calendly_organization }, callback),
    ]);
    if (subscription.status === "rejected") throw subscription.reason;
    await updateLeasedRow(client, connection, { subscription_uri: subscription.value,
      ...(events.status === "fulfilled" ? { events: events.value } : {}) });
    if (events.status === "rejected") throw events.reason;
  });
}

export async function disconnectCalendlyAccount(user: string, id: string, config: CalendlyOAuthConfig | null) {
  return withConnectionLease(user, id, async (client, connection) => {
    await updateLeasedRow(client, connection, { disconnected_at: new Date().toISOString(),
      access_token: null, refresh_token: null, expires_at: null, subscription_uri: null, events: [] });
    if (!config) return false;
    if (connection.subscription_uri) {
      try { await removeCalendlyWebhook(decryptToken(connection, "access", config), connection.subscription_uri); }
      catch { /* The webhook endpoint also removes subscriptions for disconnected accounts. */ }
    }
    try {
      const response = await revokeCalendlyToken(config, decryptToken(connection, "refresh", config));
      return response.ok;
    } catch {
      return false;
    }
  });
}
