import type { SupabaseClient } from "@supabase/supabase-js";

import { verifyAdminRequest } from "@/lib/admin/server-auth";
import { ACCOUNT_ADMIN_ROLES } from "@/lib/rbac/roles";
import { decryptValue, encryptValue, encryptionStatus } from "@/lib/integrations/crypto";
import { OAUTH_PROVIDERS, refreshAccessToken } from "@/lib/integrations/oauth";
import { ALL_FIELDS, OVERRIDABLE_KEYS, type KeyState, type OAuthProviderId } from "@/lib/integrations/registry";
import { getIntegrationValues, INTEGRATION_SETTINGS_TABLE } from "@/lib/integrations/runtime";

// Shared by the /api/admin/integrations/* routes. Server only.

/** Owners and admins: the only roles that can see or change integrations. */
export const INTEGRATION_MANAGER_ROLES: readonly string[] = ACCOUNT_ADMIN_ROLES;
export const INTEGRATION_CONNECTIONS_TABLE = "integration_connections";

export function verifyIntegrationManager(request: Request) {
  return verifyAdminRequest(request, INTEGRATION_MANAGER_ROLES);
}

/**
 * One row in activity_logs (Settings -> Audit log). Key names only, never
 * values. Best effort: a failed audit write doesn't undo the change.
 */
export async function auditIntegration(
  db: SupabaseClient,
  actorId: string,
  action: string,
  details: Record<string, unknown>,
  entityId: string | null = null,
) {
  try {
    await db.from("activity_logs").insert({ actor_id: actorId, action, entity_type: "integration", entity_id: entityId, details });
  } catch {
    /* audit is best effort */
  }
}

const isMissingTable = (message: string | undefined) => Boolean(message && /does not exist|schema cache|relation .* not found/i.test(message));

/** Where every registry key's value comes from, with hints for the UI. Never returns a secret. */
export async function readKeyStates(db: SupabaseClient) {
  const { data, error } = await db.from(INTEGRATION_SETTINGS_TABLE).select("key, ciphertext, hint, updated_at");
  const tableReady = !error;
  const rows = (data ?? []) as { key: string; ciphertext: string; hint: string | null; updated_at: string }[];
  const canDecrypt = encryptionStatus() === "ok";
  const state: Record<string, KeyState> = {};
  for (const field of ALL_FIELDS) {
    const row = OVERRIDABLE_KEYS.has(field.key) ? rows.find((r) => r.key === field.key) : undefined;
    let unreadable = false;
    if (row) {
      try {
        if (!canDecrypt) throw new Error("no key");
        decryptValue(row.ciphertext);
      } catch {
        unreadable = true;
      }
    }
    const envValue = (process.env[field.key] || "").trim();
    if (row && !unreadable) {
      state[field.key] = { source: "dashboard", hint: row.hint, updatedAt: row.updated_at };
    } else {
      state[field.key] = {
        source: envValue ? "coolify" : null,
        // Non-secret Coolify values (IDs, addresses, hosts) are shown; secrets never are.
        hint: envValue && !field.secret ? envValue.slice(0, 200) : null,
        updatedAt: row?.updated_at ?? null,
        ...(row ? { unreadable: true } : {}),
      };
    }
  }
  return { state, tableReady, tableError: tableReady ? null : isMissingTable(error?.message) ? "missing" : "error" };
}

export type ConnectionRow = {
  id: string;
  provider: OAuthProviderId;
  account_email: string | null;
  account_id: string | null;
  scopes: string[] | null;
  status: string;
  last_error: string | null;
  expires_at: string | null;
  connected_by: string | null;
  created_at: string;
  updated_at: string;
};

export const CONNECTION_PUBLIC_COLS = "id, provider, account_email, account_id, scopes, status, last_error, expires_at, connected_by, created_at, updated_at";

export async function listConnections(db: SupabaseClient): Promise<ConnectionRow[]> {
  const { data, error } = await db.from(INTEGRATION_CONNECTIONS_TABLE).select(CONNECTION_PUBLIC_COLS);
  if (error) return [];
  return (data ?? []) as ConnectionRow[];
}

/**
 * A working access token for the business's Google or Microsoft connection,
 * refreshed when it's about to expire. For future Gmail / Drive / Outlook
 * features; returns null when nothing is connected or the grant was revoked.
 */
export async function getConnectionAccessToken(db: SupabaseClient, provider: OAuthProviderId): Promise<string | null> {
  const { data } = await db
    .from(INTEGRATION_CONNECTIONS_TABLE)
    .select("id, access_token, refresh_token, expires_at, status")
    .eq("provider", provider)
    .maybeSingle();
  const row = data as { id: string; access_token: string | null; refresh_token: string | null; expires_at: string | null; status: string } | null;
  if (!row || row.status !== "active") return null;
  try {
    if (row.access_token && row.expires_at && Date.parse(row.expires_at) - Date.now() > 90_000) return decryptValue(row.access_token);
    if (!row.refresh_token) return null;
    const config = OAUTH_PROVIDERS[provider];
    const keys = await getIntegrationValues(config.clientIdKey, config.clientSecretKey);
    const clientId = keys[config.clientIdKey];
    const clientSecret = keys[config.clientSecretKey];
    if (!clientId || !clientSecret) return null;
    const t = await refreshAccessToken(provider, { refreshToken: decryptValue(row.refresh_token), clientId, clientSecret });
    await db
      .from(INTEGRATION_CONNECTIONS_TABLE)
      .update({
        access_token: encryptValue(t.access_token),
        expires_at: new Date(Date.now() + (t.expires_in ?? 3600) * 1000).toISOString(),
        ...(t.refresh_token ? { refresh_token: encryptValue(t.refresh_token) } : {}),
        status: "active",
        last_error: null,
      })
      .eq("id", row.id);
    return t.access_token;
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    if (code.startsWith("invalid_grant")) {
      await db.from(INTEGRATION_CONNECTIONS_TABLE).update({ status: "error", last_error: "Access was removed or expired. Connect again." }).eq("id", row.id);
    }
    return null;
  }
}
