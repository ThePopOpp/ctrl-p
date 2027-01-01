// Update one brand kit. Body: only the fields to change (name, tagline, industry,
// description, palette, fonts, phone, website, address, accent_family, styles,
// kinds, samples, active, sort).

import { NextResponse } from "next/server";

import { jsonError, verifyAdminRequest } from "@/lib/admin/server-auth";
import { DESIGN_EDITOR_ROLES, isUuid, validateBrandPatch } from "@/lib/design/design-input";
import { BRAND_COLUMNS } from "@/lib/design/showcase-server";

// Timestamps for the admin lists (calendar view, "Updated" column).
const STAMPS = "created_at, updated_at";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await verifyAdminRequest(request, DESIGN_EDITOR_ROLES);
  if (auth.error) return auth.error;
  const { id } = await context.params;
  if (!isUuid(id)) return jsonError("Brand kit not found.", 404);

  const body = await request.json().catch(() => null);
  const styles = await auth.adminClient.from("design_styles").select("slug");
  if (styles.error) return jsonError(styles.error.message, 500);
  const checked = validateBrandPatch(body, (styles.data ?? []).map((s) => s.slug as string));
  if (!checked.ok) return jsonError(checked.error);

  const result = await auth.adminClient.from("brand_kits").update(checked.values).eq("id", id).select(`${BRAND_COLUMNS}, ${STAMPS}`).maybeSingle();
  if (result.error) return jsonError(result.error.message, 400);
  if (!result.data) return jsonError("Brand kit not found.", 404);
  return NextResponse.json({ brand: result.data });
}
