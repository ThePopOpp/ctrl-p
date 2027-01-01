import { createHash, randomBytes } from "node:crypto";

import { signPayload, verifySignedPayload } from "@/lib/integrations/crypto";
import type { OAuthProviderId } from "@/lib/integrations/registry";

// Connect Google / Connect Microsoft in Admin -> Settings -> Integrations:
// the OAuth web flow with PKCE. The start route (an owner or admin, checked
// with their session) puts the state, PKCE verifier and their user id in a
// signed, http-only, 10-minute cookie; the callback checks it, swaps the code
// for tokens and stores them encrypted in integration_connections (one
// connection per provider for the business). Server only.

export type OAuthProviderConfig = {
  id: OAuthProviderId;
  name: string;
  clientIdKey: string;
  clientSecretKey: string;
  authorizeUrl: string;
  tokenUrl: string;
  scopes: string[];
  /** What the scopes allow, for the UI. */
  scopeLabels: string[];
  extraAuthParams: Record<string, string>;
  /**
   * Scopes asked for only when a feature needs them (buildAuthStart's
   * `extras`), so Connect Google doesn't ask everyone for everything.
   * include_granted_scopes keeps what was granted before.
   */
  optionalScopes?: Record<string, { scopes: string[]; label: string }>;
};

/** Google Business Profile (reviews and replies). */
export const GOOGLE_BUSINESS_SCOPE = "https://www.googleapis.com/auth/business.manage";

export const OAUTH_PROVIDERS: Record<OAuthProviderId, OAuthProviderConfig> = {
  google: {
    id: "google",
    name: "Google",
    // Shared with Bookings -> Google Calendar sync (same OAuth client, its own redirect URI).
    clientIdKey: "GOOGLE_CALENDAR_CLIENT_ID",
    clientSecretKey: "GOOGLE_CALENDAR_CLIENT_SECRET",
    authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
    scopes: [
      "openid",
      "email",
      "profile",
      "https://www.googleapis.com/auth/calendar.events",
      "https://www.googleapis.com/auth/gmail.send",
      "https://www.googleapis.com/auth/drive.file",
    ],
    scopeLabels: ["Calendar events", "Send Gmail", "Drive files Ctrl+P creates"],
    extraAuthParams: { access_type: "offline", prompt: "consent", include_granted_scopes: "true" },
    optionalScopes: {
      reviews: { scopes: [GOOGLE_BUSINESS_SCOPE], label: "Business Profile reviews" },
    },
  },
  microsoft: {
    id: "microsoft",
    name: "Microsoft",
    clientIdKey: "MICROSOFT_CLIENT_ID",
    clientSecretKey: "MICROSOFT_CLIENT_SECRET",
    authorizeUrl: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
    tokenUrl: "https://login.microsoftonline.com/common/oauth2/v2.0/token",
    scopes: ["openid", "email", "profile", "offline_access", "User.Read", "Calendars.ReadWrite", "Mail.Send", "Files.ReadWrite"],
    scopeLabels: ["Outlook calendar", "Send Outlook mail", "OneDrive files"],
    extraAuthParams: { prompt: "select_account" },
  },
};

export const isOAuthProvider = (value: string): value is OAuthProviderId => value === "google" || value === "microsoft";

export const STATE_COOKIE = "ctrlp_integrations_oauth";
export const STATE_COOKIE_PATH = "/api/admin/integrations/oauth";
const STATE_TTL_MS = 10 * 60 * 1000;

/** The public site origin (behind Coolify's proxy the request URL is internal). */
export function siteOrigin(env: Record<string, string | undefined> = process.env) {
  return (env.PUBLIC_APP_URL || env.NEXT_PUBLIC_APP_URL || "https://controlp.io").replace(/\/+$/, "");
}

export function redirectUri(provider: OAuthProviderId, origin = siteOrigin()) {
  return `${origin}/api/admin/integrations/oauth/${provider}/callback`;
}

const b64url = (buffer: Buffer) => buffer.toString("base64url");

export type OAuthState = { state: string; verifier: string; actorId: string; provider: OAuthProviderId; exp: number };

/** The provider's scopes plus any optional sets named in `extras` (unknown names are ignored). */
export function scopesFor(provider: OAuthProviderId, extras: readonly string[] = []): string[] {
  const config = OAUTH_PROVIDERS[provider];
  const out = [...config.scopes];
  for (const name of extras) {
    for (const scope of config.optionalScopes?.[name]?.scopes ?? []) if (!out.includes(scope)) out.push(scope);
  }
  return out;
}

/** Whether a stored connection's granted scopes include `scope`. */
export function hasGrantedScope(granted: readonly string[] | null | undefined, scope: string): boolean {
  return Boolean(granted?.includes(scope));
}

/** The consent URL plus the signed cookie value the callback checks. */
export function buildAuthStart(
  provider: OAuthProviderId,
  clientId: string,
  actorId: string,
  options: { origin?: string; now?: number; encryptionKey?: string; extras?: string[] } = {},
) {
  const config = OAUTH_PROVIDERS[provider];
  const scopes = scopesFor(provider, options.extras);
  const state = b64url(randomBytes(24));
  const verifier = b64url(randomBytes(48));
  const challenge = b64url(createHash("sha256").update(verifier).digest());
  const url = new URL(config.authorizeUrl);
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri(provider, options.origin),
    response_type: "code",
    scope: scopes.join(" "),
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
    ...config.extraAuthParams,
  }).toString();
  const payload: OAuthState = { state, verifier, actorId, provider, exp: (options.now ?? Date.now()) + STATE_TTL_MS };
  return { url: url.toString(), cookie: signPayload(JSON.stringify(payload), options.encryptionKey) };
}

/** The cookie's contents if it's ours, unexpired, for this provider and matches the returned state. */
export function readAuthState(
  cookie: string | undefined,
  provider: OAuthProviderId,
  returnedState: string | null,
  options: { now?: number; encryptionKey?: string } = {},
): OAuthState | null {
  if (!cookie || !returnedState) return null;
  const json = verifySignedPayload(cookie, options.encryptionKey);
  if (!json) return null;
  let parsed: OAuthState;
  try {
    parsed = JSON.parse(json) as OAuthState;
  } catch {
    return null;
  }
  if (parsed.provider !== provider || parsed.state !== returnedState || !parsed.verifier || !parsed.actorId) return null;
  if (!(parsed.exp > (options.now ?? Date.now()))) return null;
  return parsed;
}

export type TokenSet = { access_token: string; refresh_token?: string; expires_in?: number; scope?: string };
type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const USER_AGENT = "ctrlp-integrations/1.0";

export class OAuthError extends Error {
  constructor(readonly code: string, detail?: string) {
    super(detail ? `${code}: ${detail}` : code);
  }
}

async function tokenRequest(provider: OAuthProviderId, body: Record<string, string>, fetchImpl: FetchLike): Promise<TokenSet> {
  const res = await fetchImpl(OAUTH_PROVIDERS[provider].tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json", "User-Agent": USER_AGENT },
    body: new URLSearchParams(body).toString(),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.json().catch(() => ({}))) as TokenSet & { error?: string; error_description?: string };
  if (!res.ok || !json.access_token) throw new OAuthError(json.error || `http_${res.status}`);
  return json;
}

export function exchangeCode(
  provider: OAuthProviderId,
  input: { code: string; verifier: string; clientId: string; clientSecret: string; origin?: string },
  fetchImpl: FetchLike = fetch,
) {
  return tokenRequest(provider, {
    grant_type: "authorization_code",
    code: input.code,
    code_verifier: input.verifier,
    client_id: input.clientId,
    client_secret: input.clientSecret,
    redirect_uri: redirectUri(provider, input.origin),
  }, fetchImpl);
}

export function refreshAccessToken(
  provider: OAuthProviderId,
  input: { refreshToken: string; clientId: string; clientSecret: string },
  fetchImpl: FetchLike = fetch,
) {
  return tokenRequest(provider, {
    grant_type: "refresh_token",
    refresh_token: input.refreshToken,
    client_id: input.clientId,
    client_secret: input.clientSecret,
    ...(provider === "microsoft" ? { scope: OAUTH_PROVIDERS.microsoft.scopes.join(" ") } : {}),
  }, fetchImpl);
}

/** The connected account's id and email, shown back to the admin who connected it. */
export async function fetchAccount(provider: OAuthProviderId, accessToken: string, fetchImpl: FetchLike = fetch) {
  const url = provider === "google" ? "https://openidconnect.googleapis.com/v1/userinfo" : "https://graph.microsoft.com/v1.0/me?$select=id,mail,userPrincipalName";
  const res = await fetchImpl(url, {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json", "User-Agent": USER_AGENT },
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  const info = (await res.json().catch(() => ({}))) as { sub?: string; email?: string; id?: string; mail?: string | null; userPrincipalName?: string };
  if (!res.ok) return { id: null, email: null };
  return provider === "google"
    ? { id: info.sub ?? null, email: info.email ?? null }
    : { id: info.id ?? null, email: info.mail || info.userPrincipalName || null };
}

/** Best effort: ask Google to forget the grant. Microsoft has no token revoke endpoint for this flow. */
export async function revokeGrant(provider: OAuthProviderId, token: string | null, fetchImpl: FetchLike = fetch) {
  if (provider !== "google" || !token) return;
  try {
    await fetchImpl(`https://oauth2.googleapis.com/revoke`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": USER_AGENT },
      body: new URLSearchParams({ token }).toString(),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    /* disconnecting still deletes our copy */
  }
}
