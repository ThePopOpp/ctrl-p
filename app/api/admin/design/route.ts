// Design library for staff: every brand kit and design style (active or not),
// with how many products each one appears on as the showcase.

import { NextResponse } from "next/server";

import { jsonError, verifyAdminRequest } from "@/lib/admin/server-auth";
import { DESIGN_EDITOR_ROLES } from "@/lib/design/design-input";
import { BRAND_COLUMNS, STYLE_COLUMNS } from "@/lib/design/showcase-server";

// Timestamps for the admin lists (calendar view, "Updated" column).
const STAMPS = "created_at, updated_at";

// GET: { brands, styles, usage: { brands: {id: count}, styles: {id: count} } }
export async function GET(request: Request) {
  const auth = await verifyAdminRequest(request, DESIGN_EDITOR_ROLES);
  if (auth.error) return auth.error;
  const db = auth.adminClient;

  const [brands, styles, showcase] = await Promise.all([
    db.from("brand_kits").select(`${BRAND_COLUMNS}, ${STAMPS}`).order("sort").order("name"),
    db.from("design_styles").select(`${STYLE_COLUMNS}, ${STAMPS}`).order("sort").order("name"),
    db.from("product_showcase").select("brand_kit_id, style_id"),
  ]);
  if (brands.error) return jsonError(brands.error.message, 500);
  if (styles.error) return jsonError(styles.error.message, 500);

  const count = (key: "brand_kit_id" | "style_id") => {
    const out: Record<string, number> = {};
    for (const row of (showcase.data ?? []) as { brand_kit_id: string | null; style_id: string | null }[]) {
      const id = row[key];
      if (id) out[id] = (out[id] ?? 0) + 1;
    }
    return out;
  };

  return NextResponse.json({ brands: brands.data ?? [], styles: styles.data ?? [], usage: { brands: count("brand_kit_id"), styles: count("style_id") } });
}
