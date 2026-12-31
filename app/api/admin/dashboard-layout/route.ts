import { NextResponse } from "next/server";

import { normalize } from "@/lib/admin/dashboard/layout";
import { ADMIN_CARD_TYPES } from "@/lib/admin/dashboard/templates";
import { jsonError, verifyAdminRequest } from "@/lib/admin/server-auth";
import { ADMIN_CONSOLE_ROLES } from "@/lib/rbac/roles";

// Your own admin dashboard layout (one row per user in
// admin_dashboard_layouts). Until that table's migration has run, both
// methods answer 200 with stored:false and the dashboard keeps the layout in
// the browser instead.

export const dynamic = "force-dynamic";

const TABLE = "admin_dashboard_layouts";

/** The table isn't there yet (migration not applied). */
function missingTable(error: { code?: string; message?: string } | null) {
  if (!error) return false;
  return error.code === "42P01" || error.code === "PGRST205" || /admin_dashboard_layouts|schema cache|does not exist/i.test(error.message ?? "");
}

export async function GET(request: Request) {
  const verified = await verifyAdminRequest(request, ADMIN_CONSOLE_ROLES);
  if (verified.error) return verified.error;

  const { data, error } = await verified.adminClient.from(TABLE).select("layout, updated_at").eq("user_id", verified.actorId).maybeSingle();
  if (error) {
    if (missingTable(error)) return NextResponse.json({ stored: false, layout: null, reason: "table_missing" });
    return jsonError(error.message, 500);
  }
  const layout = data ? normalize(data.layout, ADMIN_CARD_TYPES) : null;
  return NextResponse.json({ stored: true, layout, updatedAt: data?.updated_at ?? null });
}

export async function PUT(request: Request) {
  const verified = await verifyAdminRequest(request, ADMIN_CONSOLE_ROLES);
  if (verified.error) return verified.error;

  const body = (await request.json().catch(() => null)) as { layout?: unknown } | null;
  const layout = normalize(body?.layout, ADMIN_CARD_TYPES);
  if (!layout) return jsonError("That layout couldn't be read.", 400);
  if (JSON.stringify(layout).length > 200_000) return jsonError("That layout is too large.", 413);

  const updatedAt = new Date().toISOString();
  const { error } = await verified.adminClient
    .from(TABLE)
    .upsert({ user_id: verified.actorId, layout: { ...layout, updatedAt: layout.updatedAt ?? updatedAt }, updated_at: updatedAt }, { onConflict: "user_id" });
  if (error) {
    if (missingTable(error)) return NextResponse.json({ stored: false, reason: "table_missing" });
    return jsonError(error.message, 500);
  }
  return NextResponse.json({ stored: true, updatedAt });
}
