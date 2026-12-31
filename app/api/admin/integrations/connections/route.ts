import { NextResponse } from "next/server";

import { jsonError } from "@/lib/admin/server-auth";
import { decryptValue } from "@/lib/integrations/crypto";
import { isOAuthProvider, revokeGrant } from "@/lib/integrations/oauth";
import { auditIntegration, INTEGRATION_CONNECTIONS_TABLE, verifyIntegrationManager } from "@/lib/integrations/server";

// DELETE ?provider=google|microsoft: disconnect the business's Google or
// Microsoft account (owners and admins). Asks Google to forget the grant
// (best effort), then deletes the stored tokens.
export async function DELETE(request: Request) {
  const verified = await verifyIntegrationManager(request);
  if (verified.error) return verified.error;
  const provider = new URL(request.url).searchParams.get("provider") ?? "";
  if (!isOAuthProvider(provider)) return jsonError("Unknown provider.", 400);

  const db = verified.adminClient;
  const { data } = await db.from(INTEGRATION_CONNECTIONS_TABLE).select("id, account_email, refresh_token, access_token").eq("provider", provider).maybeSingle();
  if (!data) return NextResponse.json({ ok: "Already disconnected." });

  let token: string | null = null;
  try {
    token = data.refresh_token ? decryptValue(data.refresh_token) : data.access_token ? decryptValue(data.access_token) : null;
  } catch {
    token = null;
  }
  await revokeGrant(provider, token);

  const { error } = await db.from(INTEGRATION_CONNECTIONS_TABLE).delete().eq("id", data.id);
  if (error) return jsonError("Couldn't disconnect. Try again.", 500);
  await auditIntegration(db, verified.actorId, "integration_disconnected", { provider, account: data.account_email }, data.id);
  return NextResponse.json({ ok: "Disconnected." });
}
