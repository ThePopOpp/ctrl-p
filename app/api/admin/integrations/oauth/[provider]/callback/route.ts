import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";

import { getServerSupabaseConfig } from "@/lib/admin/server-auth";
import { encryptValue } from "@/lib/integrations/crypto";
import { exchangeCode, fetchAccount, isOAuthProvider, OAUTH_PROVIDERS, readAuthState, siteOrigin, STATE_COOKIE, STATE_COOKIE_PATH } from "@/lib/integrations/oauth";
import { getIntegrationValues } from "@/lib/integrations/runtime";
import { auditIntegration, INTEGRATION_CONNECTIONS_TABLE, INTEGRATION_MANAGER_ROLES } from "@/lib/integrations/server";

// Google / Microsoft send the admin back here after the consent screen. The
// signed cookie from the start route proves who started it (re-checked as an
// active owner or admin), the state matches and carries the PKCE verifier.
// The code is swapped for tokens, which are stored encrypted; then back to
// Settings -> Integrations.
export async function GET(request: NextRequest, context: { params: Promise<{ provider: string }> }) {
  const { provider } = await context.params;
  const origin = siteOrigin();
  const group = provider === "microsoft" ? "microsoft" : "google";
  const back = (query: string) => {
    const res = NextResponse.redirect(new URL(`/admin/settings?tab=integrations&group=${group}&${query}`, origin));
    res.cookies.set(STATE_COOKIE, "", { path: STATE_COOKIE_PATH, maxAge: 0 });
    return res;
  };
  if (!isOAuthProvider(provider)) return back("oauth_error=unknown_provider");

  const params = request.nextUrl.searchParams;
  if (params.get("error")) return back(`oauth_error=${provider}_denied`);
  const code = params.get("code");
  const saved = readAuthState(request.cookies.get(STATE_COOKIE)?.value, provider, params.get("state"));
  if (!code || !saved) return back(`oauth_error=${provider}_state`);

  const config = getServerSupabaseConfig();
  if (config.error) return back(`oauth_error=${provider}_failed`);
  const db = createClient(config.supabaseUrl, config.serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });

  // The person who started this must still be an active owner or admin.
  const { data: actor } = await db.from("users").select("id, role, status, deleted_at").eq("id", saved.actorId).maybeSingle();
  if (!actor || !INTEGRATION_MANAGER_ROLES.includes(actor.role) || actor.status !== "active" || actor.deleted_at) {
    return back(`oauth_error=${provider}_forbidden`);
  }

  try {
    const keys = OAUTH_PROVIDERS[provider];
    const creds = await getIntegrationValues(keys.clientIdKey, keys.clientSecretKey);
    const clientId = creds[keys.clientIdKey];
    const clientSecret = creds[keys.clientSecretKey];
    if (!clientId || !clientSecret) return back(`oauth_error=${provider}_not_configured`);

    const tokens = await exchangeCode(provider, { code, verifier: saved.verifier, clientId, clientSecret });
    const account = await fetchAccount(provider, tokens.access_token);

    const { data: existing } = await db.from(INTEGRATION_CONNECTIONS_TABLE).select("id, account_id").eq("provider", provider).maybeSingle();
    const sameAccount = Boolean(existing && account.id && existing.account_id === account.id);
    if (!tokens.refresh_token && !sameAccount) throw new Error("no_refresh_token");

    const row = {
      provider,
      account_email: account.email,
      account_id: account.id,
      scopes: (tokens.scope ?? keys.scopes.join(" ")).split(" ").filter(Boolean).slice(0, 30),
      access_token: encryptValue(tokens.access_token),
      expires_at: new Date(Date.now() + (tokens.expires_in ?? 3600) * 1000).toISOString(),
      ...(tokens.refresh_token ? { refresh_token: encryptValue(tokens.refresh_token) } : {}),
      status: "active",
      last_error: null,
      connected_by: saved.actorId,
    };
    const write = existing
      ? await db.from(INTEGRATION_CONNECTIONS_TABLE).update(row).eq("id", existing.id)
      : await db.from(INTEGRATION_CONNECTIONS_TABLE).insert(row);
    if (write.error) throw new Error(write.error.message);

    await auditIntegration(db, saved.actorId, "integration_connected", { provider, account: account.email, scopes: row.scopes });
    return back(`connected=${provider}`);
  } catch (error) {
    console.error(`[integrations] ${provider} connect failed:`, error instanceof Error ? error.message.slice(0, 120) : "unknown error");
    return back(`oauth_error=${provider}_failed`);
  }
}
