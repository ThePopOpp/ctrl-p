// Update one design style. Body: only the fields to change (name, look, uses,
// palette, type_direction, prompt_recipe, kinds, fields, active, artwork_only, sort).

import { NextResponse } from "next/server";

import { jsonError, verifyAdminRequest } from "@/lib/admin/server-auth";
import { DESIGN_EDITOR_ROLES, isUuid, validateStylePatch } from "@/lib/design/design-input";
import { STYLE_COLUMNS } from "@/lib/design/showcase-server";

// Timestamps for the admin lists (calendar view, "Updated" column).
const STAMPS = "created_at, updated_at";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await verifyAdminRequest(request, DESIGN_EDITOR_ROLES);
  if (auth.error) return auth.error;
  const { id } = await context.params;
  if (!isUuid(id)) return jsonError("Style not found.", 404);

  const body = await request.json().catch(() => null);
  const checked = validateStylePatch(body);
  if (!checked.ok) return jsonError(checked.error);

  const result = await auth.adminClient.from("design_styles").update(checked.values).eq("id", id).select(`${STYLE_COLUMNS}, ${STAMPS}`).maybeSingle();
  if (result.error) return jsonError(result.error.message, 400);
  if (!result.data) return jsonError("Style not found.", 404);
  return NextResponse.json({ style: result.data });
}
