import { NextResponse } from "next/server";

import { jsonError } from "@/lib/admin/server-auth";
import { encryptValue, encryptionStatus, hintFor } from "@/lib/integrations/crypto";
import { OAUTH_PROVIDERS, redirectUri, siteOrigin } from "@/lib/integrations/oauth";
import { ENCRYPTION_ENV, fieldByKey, serviceById, serviceOfKey, SERVICES } from "@/lib/integrations/registry";
import { invalidateIntegrationCache, INTEGRATION_SETTINGS_TABLE } from "@/lib/integrations/runtime";
import { auditIntegration, listConnections, readKeyStates, verifyIntegrationManager } from "@/lib/integrations/server";
import { hasProviderTest } from "@/lib/integrations/tests";

// Admin -> Settings -> Integrations (owners and admins only).
// GET: where every key's value comes from (saved here / Coolify / not set),
// masked hints, OAuth connections and redirect URIs. Never returns a secret.
export async function GET(request: Request) {
  const verified = await verifyIntegrationManager(request);
  if (verified.error) return verified.error;
  const [{ state, tableReady, tableError }, connections] = await Promise.all([
    readKeyStates(verified.adminClient),
    listConnections(verified.adminClient),
  ]);
  return NextResponse.json({
    encryption: encryptionStatus(),
    encryptionEnv: ENCRYPTION_ENV,
    tableReady,
    tableError,
    keys: state,
    connections,
    testable: SERVICES.filter((s) => hasProviderTest(s.id)).map((s) => s.id),
    oauth: Object.fromEntries(
      Object.values(OAUTH_PROVIDERS).map((p) => [p.id, { redirectUri: redirectUri(p.id), scopes: p.scopeLabels }]),
    ),
    // Bookings -> Google Calendar sync uses the same OAuth client with its own redirect URI.
    // (lib/calendar/google.ts builds it from NEXT_PUBLIC_APP_URL.)
    calendarRedirectUri: `${siteOrigin({ NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL })}/api/admin/calendar/callback`,
  });
}

// PUT { serviceId, values: { KEY: "value" } }: save the filled-in fields of one
// service, encrypted. Blank fields are left as they are. In use within a minute.
export async function PUT(request: Request) {
  const verified = await verifyIntegrationManager(request);
  if (verified.error) return verified.error;
  const status = encryptionStatus();
  if (status !== "ok") {
    return jsonError(
      status === "missing"
        ? `Saving keys here needs ${ENCRYPTION_ENV} set in Coolify.`
        : `${ENCRYPTION_ENV} in Coolify isn't 32 bytes (base64 or hex). Fix it before saving keys here.`,
      409,
    );
  }

  const body = (await request.json().catch(() => null)) as { serviceId?: unknown; values?: unknown } | null;
  const service = typeof body?.serviceId === "string" ? serviceById(body.serviceId) : undefined;
  if (!service) return jsonError("Unknown service.", 400);
  const values = body?.values && typeof body.values === "object" ? (body.values as Record<string, unknown>) : {};

  const rows: { key: string; ciphertext: string; hint: string; updated_by: string; updated_at: string }[] = [];
  const now = new Date().toISOString();
  for (const [key, raw] of Object.entries(values)) {
    if (typeof raw !== "string" || !raw.trim()) continue;
    const field = service.fields.find((f) => f.key === key);
    if (!field) return jsonError(`${key} isn't part of ${service.name}.`, 400);
    if (field.envOnly) return jsonError(`${field.label} can only be set in Coolify.`, 400);
    const value = raw.trim();
    if (value.length > 4000) return jsonError(`${field.label} is too long.`, 400);
    if (field.pattern && !field.pattern.test(value)) return jsonError(`${field.label} doesn't look right (e.g. ${field.placeholder ?? "check the format"}).`, 400);
    rows.push({ key, ciphertext: encryptValue(value), hint: hintFor(value, Boolean(field.secret)), updated_by: verified.actorId, updated_at: now });
  }
  if (!rows.length) return jsonError("Nothing to save. Fill in at least one field.", 400);

  const { error } = await verified.adminClient.from(INTEGRATION_SETTINGS_TABLE).upsert(rows, { onConflict: "key" });
  if (error) return jsonError(/does not exist|schema cache/i.test(error.message) ? "The integration_settings table isn't set up yet (migration 20261231000002)." : "Couldn't save. Try again.", 500);

  invalidateIntegrationCache();
  await auditIntegration(verified.adminClient, verified.actorId, "integration_keys_saved", { service: service.id, keys: rows.map((r) => r.key) });
  return NextResponse.json({ ok: `${service.name} saved. In use within a minute.` });
}

// DELETE ?key=NAME: remove a value saved here; Coolify's value (if any) is used again.
export async function DELETE(request: Request) {
  const verified = await verifyIntegrationManager(request);
  if (verified.error) return verified.error;
  const key = new URL(request.url).searchParams.get("key") ?? "";
  const field = fieldByKey(key);
  if (!field) return jsonError("Unknown setting.", 400);
  const { error } = await verified.adminClient.from(INTEGRATION_SETTINGS_TABLE).delete().eq("key", key);
  if (error) return jsonError("Couldn't clear it. Try again.", 500);
  invalidateIntegrationCache();
  await auditIntegration(verified.adminClient, verified.actorId, "integration_key_cleared", { service: serviceOfKey(key)?.id ?? null, keys: [key] });
  return NextResponse.json({ ok: "Cleared. Coolify's value is used if it has one." });
}
