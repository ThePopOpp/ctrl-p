// A product's showcase: the client brand + design style printed on its sample
// photo. GET returns the row (or null) plus the brand and style choices;
// PUT saves { brand_kit_id, style_id, headline?, subline? } and marks it as
// chosen by staff, so scripts/plan-showcase.mjs keeps it.

import { NextResponse } from "next/server";

import { jsonError, verifyAdminRequest } from "@/lib/admin/server-auth";
import { DESIGN_EDITOR_ROLES, isUuid, validateShowcaseInput } from "@/lib/design/design-input";

const BRAND_CHOICES = "id, slug, name, logo_url, palette, kinds, styles, samples, tagline, active";
const STYLE_CHOICES = "id, slug, name, kinds, artwork_only, preview_url, active";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await verifyAdminRequest(request, DESIGN_EDITOR_ROLES);
  if (auth.error) return auth.error;
  const db = auth.adminClient;
  const { id } = await context.params;
  if (!isUuid(id)) return jsonError("Product not found.", 404);

  const [row, brands, styles] = await Promise.all([
    db.from("product_showcase").select("*").eq("product_id", id).maybeSingle(),
    db.from("brand_kits").select(BRAND_CHOICES).order("sort").order("name"),
    db.from("design_styles").select(STYLE_CHOICES).order("sort").order("name"),
  ]);
  if (row.error) return jsonError(row.error.message, 500);
  return NextResponse.json({ showcase: row.data ?? null, brands: brands.data ?? [], styles: styles.data ?? [] });
}

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await verifyAdminRequest(request, DESIGN_EDITOR_ROLES);
  if (auth.error) return auth.error;
  const db = auth.adminClient;
  const { id } = await context.params;
  if (!isUuid(id)) return jsonError("Product not found.", 404);

  const checked = validateShowcaseInput(await request.json().catch(() => null));
  if (!checked.ok) return jsonError(checked.error);

  const product = await db.from("products").select("id").eq("id", id).maybeSingle();
  if (product.error) return jsonError(product.error.message, 500);
  if (!product.data) return jsonError("Product not found.", 404);

  const result = await db
    .from("product_showcase")
    .upsert({ product_id: id, ...checked.values }, { onConflict: "product_id" })
    .select("*")
    .single();
  if (result.error) return jsonError(result.error.message, 400);
  return NextResponse.json({ showcase: result.data });
}
