import { NextResponse } from "next/server";

import { jsonError, verifyAdminRequest } from "@/lib/admin/server-auth";
import { DEFAULT_ORG_SETTINGS, ORG_PLACEHOLDER_TOKENS, ORG_SETTINGS_MIGRATION, ORG_SETTINGS_TABLE, validateOrgSettings } from "@/lib/org/fields";
import { invalidateOrgSettingsCache, isMissingTableError, primeOrgSettingsCache, readOrgSettings } from "@/lib/org/settings";
import { ACCOUNT_ADMIN_ROLES, ADMIN_CONSOLE_ROLES, roleIn } from "@/lib/rbac/roles";

// Admin -> Settings -> Organization.
// GET: the saved settings (or the defaults), whether the table exists yet,
// and whether the caller may edit. Any admin console role.
// PUT { settings: {...} }: validate and save. Owners and admins only.

const NOT_CREATED = `The organization_settings table isn't created yet (migration ${ORG_SETTINGS_MIGRATION}).`;
const NOT_READY = `${NOT_CREATED} Showing the defaults until it's applied.`;
const CANT_SAVE = `${NOT_CREATED} Saving is off until it's applied.`;

export async function GET(request: Request) {
  const verified = await verifyAdminRequest(request, ADMIN_CONSOLE_ROLES);
  if (verified.error) return verified.error;
  const read = await readOrgSettings(verified.adminClient);

  let updatedByName: string | null = null;
  if (read.updatedBy) {
    const { data } = await verified.adminClient.from("users").select("full_name, email").eq("id", read.updatedBy).maybeSingle();
    updatedByName = (data as { full_name?: string | null; email?: string | null } | null)?.full_name || (data as { email?: string | null } | null)?.email || null;
  }

  return NextResponse.json({
    settings: read.settings,
    defaults: DEFAULT_ORG_SETTINGS,
    tableReady: read.tableReady,
    tableError: read.tableError,
    notice: read.tableReady ? null : read.tableError === "missing" ? NOT_READY : "Couldn't read the organization settings. Showing the defaults.",
    saved: read.saved,
    updatedAt: read.updatedAt,
    updatedBy: updatedByName,
    canEdit: roleIn(verified.actor.role, ACCOUNT_ADMIN_ROLES),
    placeholders: ORG_PLACEHOLDER_TOKENS,
  });
}

export async function PUT(request: Request) {
  const verified = await verifyAdminRequest(request, ACCOUNT_ADMIN_ROLES);
  if (verified.error) return verified.error;

  const body = (await request.json().catch(() => null)) as { settings?: unknown } | null;
  if (!body || typeof body !== "object" || !body.settings || typeof body.settings !== "object") {
    return jsonError("Send the settings to save.", 400);
  }

  const current = await readOrgSettings(verified.adminClient);
  if (!current.tableReady) {
    return current.tableError === "missing" ? jsonError(CANT_SAVE, 409) : jsonError("Couldn't read the organization settings. Try again.", 500);
  }

  const result = validateOrgSettings(body.settings, current.settings);
  if (!result.ok) {
    const first = Object.values(result.errors)[0] ?? "Check the highlighted fields.";
    return NextResponse.json({ error: first, fieldErrors: result.errors }, { status: 400 });
  }
  if (!result.changed.length && current.saved) return NextResponse.json({ ok: "No changes to save.", settings: result.value });

  const now = new Date().toISOString();
  const { error } = await verified.adminClient
    .from(ORG_SETTINGS_TABLE)
    .upsert({ id: 1, ...result.value, updated_by: verified.actorId, updated_at: now }, { onConflict: "id" });
  if (error) {
    return isMissingTableError(error.message) ? jsonError(CANT_SAVE, 409) : jsonError("Couldn't save. Try again.", 500);
  }

  invalidateOrgSettingsCache();
  primeOrgSettingsCache(result.value);

  // Field names only; values are in the table.
  try {
    await verified.adminClient.from("activity_logs").insert({
      actor_id: verified.actorId,
      action: "organization_settings_updated",
      entity_type: "organization_settings",
      entity_id: null,
      details: { fields: result.changed },
    });
  } catch {
    /* audit is best effort */
  }

  return NextResponse.json({ ok: "Organization settings saved.", settings: result.value, updatedAt: now });
}
