import { NextResponse } from "next/server";

import { jsonError, verifyAdminRequest } from "@/lib/admin/server-auth";
import { FINANCE_ROLES, roleIn } from "@/lib/rbac/roles";
import { WS_STYLES } from "@/lib/wall-studio/types";

const PRICES_ONLY = "Only admins can change Wall Studio prices.";
const PRODUCT_COLUMNS =
  "id, slug, name, category, price_per_sqft, install_rate_per_sqft, accent_hex, blend_mode, repeat_pattern, style, description, active, created_at";

// GET: all Wall Studio designs + pricing rules (admin management view).
export async function GET(request: Request) {
  const verified = await verifyAdminRequest(request);
  if (verified.error) return verified.error;

  const [products, rules] = await Promise.all([
    verified.adminClient
      .from("ws_products")
      .select(PRODUCT_COLUMNS)
      .order("category", { ascending: true })
      .order("name", { ascending: true }),
    verified.adminClient.from("ws_pricing_rules").select("key, value, updated_at").order("key", { ascending: true }),
  ]);

  if (products.error) return jsonError(products.error.message, 400);
  if (rules.error) return jsonError(rules.error.message, 400);

  return NextResponse.json({ products: products.data ?? [], rules: rules.data ?? [] });
}

// PATCH: update a design ({target:'product'}) or a pricing rule ({target:'rule'}).
// Office staff may edit a design's name, look and active flag; prices
// (per-sq-ft rates and pricing rules) are FINANCE_ROLES only.
export async function PATCH(request: Request) {
  const verified = await verifyAdminRequest(request);
  if (verified.error) return verified.error;

  const body = (await request.json().catch(() => null)) as
    | {
        target?: "product" | "rule";
        // product
        id?: string;
        name?: string;
        price_per_sqft?: number | string;
        install_rate_per_sqft?: number | string;
        accent_hex?: string;
        blend_mode?: string;
        repeat_pattern?: boolean;
        active?: boolean;
        style?: string | null;
        description?: unknown;
        // rule
        key?: string;
        value?: unknown;
      }
    | null;

  const finance = roleIn(verified.actor.role, FINANCE_ROLES);

  if (body?.target === "rule") {
    if (!finance) return jsonError(PRICES_ONLY, 403);
    const key = String(body.key || "").trim();
    if (!key) return jsonError("Rule key is required.");
    if (body.value === undefined) return jsonError("Rule value is required.");
    const result = await verified.adminClient
      .from("ws_pricing_rules")
      .update({ value: body.value, updated_at: new Date().toISOString() })
      .eq("key", key)
      .select("key, value, updated_at")
      .single();
    if (result.error) return jsonError(result.error.message, 400);
    return NextResponse.json({ rule: result.data });
  }

  // default: product
  if (!body?.id) return jsonError("Design id is required.");
  const updates: Record<string, unknown> = {};
  if (typeof body.name === "string" && body.name.trim()) updates.name = body.name.trim();
  if (!finance && (body.price_per_sqft !== undefined || body.install_rate_per_sqft !== undefined)) return jsonError(PRICES_ONLY, 403);
  if (body.price_per_sqft !== undefined) {
    const v = Number(body.price_per_sqft);
    if (!(v >= 0)) return jsonError("price_per_sqft must be a non-negative number.");
    updates.price_per_sqft = v;
  }
  if (body.install_rate_per_sqft !== undefined) {
    const v = Number(body.install_rate_per_sqft);
    if (!(v >= 0)) return jsonError("install_rate_per_sqft must be a non-negative number.");
    updates.install_rate_per_sqft = v;
  }
  if (typeof body.accent_hex === "string" && body.accent_hex.trim()) updates.accent_hex = body.accent_hex.trim();
  if (body.blend_mode) {
    if (!["multiply", "normal"].includes(body.blend_mode)) return jsonError("blend_mode must be 'multiply' or 'normal'.");
    updates.blend_mode = body.blend_mode;
  }
  if (typeof body.repeat_pattern === "boolean") updates.repeat_pattern = body.repeat_pattern;
  if (typeof body.active === "boolean") updates.active = body.active;
  if (body.style !== undefined) {
    if (body.style !== null && !(WS_STYLES as readonly string[]).includes(body.style)) return jsonError(`style must be one of: ${WS_STYLES.join(", ")}.`);
    updates.style = body.style;
  }
  if (body.description !== undefined) {
    if (body.description !== null && typeof body.description !== "string") return jsonError("description must be text.");
    const text = typeof body.description === "string" ? body.description.trim() : "";
    if (text.length > 240) return jsonError("description must be 240 characters or fewer.");
    updates.description = text || null;
  }

  if (!Object.keys(updates).length) return jsonError("No updates provided.");

  const result = await verified.adminClient
    .from("ws_products")
    .update(updates)
    .eq("id", body.id)
    .select(PRODUCT_COLUMNS)
    .single();

  if (result.error) return jsonError(result.error.message, 400);
  return NextResponse.json({ product: result.data });
}
