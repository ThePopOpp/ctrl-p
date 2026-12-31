import { NextResponse } from "next/server";

import { jsonError } from "@/lib/admin/server-auth";
import { encryptionStatus } from "@/lib/integrations/crypto";
import { buildAuthStart, isOAuthProvider, OAUTH_PROVIDERS, STATE_COOKIE, STATE_COOKIE_PATH } from "@/lib/integrations/oauth";
import { ENCRYPTION_ENV } from "@/lib/integrations/registry";
import { getIntegrationValue } from "@/lib/integrations/runtime";
import { verifyIntegrationManager } from "@/lib/integrations/server";

// POST: Connect Google / Connect Microsoft (owners and admins). Returns the
// provider's consent URL for the browser to open, and sets a signed,
// http-only, 10-minute cookie (state, PKCE verifier, who started it) that the
// callback checks.
export async function POST(request: Request, context: { params: Promise<{ provider: string }> }) {
  const { provider } = await context.params;
  if (!isOAuthProvider(provider)) return jsonError("Unknown provider.", 404);
  const verified = await verifyIntegrationManager(request);
  if (verified.error) return verified.error;
  if (encryptionStatus() !== "ok") return jsonError(`Connecting needs ${ENCRYPTION_ENV} set in Coolify (tokens are stored encrypted).`, 409);

  const config = OAUTH_PROVIDERS[provider];
  const clientId = await getIntegrationValue(config.clientIdKey);
  const clientSecret = await getIntegrationValue(config.clientSecretKey);
  if (!clientId || !clientSecret) return jsonError(`Set ${config.clientIdKey} and ${config.clientSecretKey} first.`, 409);

  const { url, cookie } = buildAuthStart(provider, clientId, verified.actorId);
  const res = NextResponse.json({ url });
  res.cookies.set(STATE_COOKIE, cookie, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: STATE_COOKIE_PATH,
    maxAge: 600,
  });
  return res;
}
