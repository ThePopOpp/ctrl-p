import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { ADMIN_PRODUCT_COLUMNS, PRODUCT_STATUSES } from "@/lib/products/admin-types";
import { ROUNDING_RULES } from "@/lib/pricing/types";
import { FINANCE_ROLES, roleIn } from "@/lib/rbac/roles";

function env(name: string) {
  return process.env[name] || "";
}

function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

function getSupabaseEnv() {
  const supabaseUrl = env("NEXT_PUBLIC_SUPABASE_URL");
  const publishableKey = env("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  const serviceRoleKey = env("SUPABASE_SERVICE_ROLE_KEY");

  if (!supabaseUrl || !publishableKey) {
    return { error: jsonError("Supabase public environment variables are not configured.", 500) };
  }

  if (!serviceRoleKey) {
    return { error: jsonError("SUPABASE_SERVICE_ROLE_KEY is required on the server to manage products.", 501) };
  }

  return { supabaseUrl, publishableKey, serviceRoleKey };
}

async function verifyAdmin(request: Request, supabaseUrl: string, publishableKey: string) {
  const authHeader = request.headers.get("authorization") || "";
  const accessToken = authHeader.replace(/^Bearer\s+/i, "");

  if (!accessToken) {
    return { error: jsonError("Missing admin session token.", 401) };
  }

  const userClient = createClient(supabaseUrl, publishableKey, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });

  const authResult = await userClient.auth.getUser(accessToken);
  const actorId = authResult.data.user?.id;

  if (authResult.error || !actorId) {
    return { error: jsonError("Invalid admin session.", 401) };
  }

  const actorResult = await userClient
    .from("users")
    .select("id, role, status, deleted_at")
    .eq("id", actorId)
    .maybeSingle();

  if (actorResult.error || !actorResult.data) {
    return { error: jsonError("Could not verify admin profile.", 403) };
  }

  const actor = actorResult.data;
  if (!["super_admin", "admin", "employee", "staff", "production_manager"].includes(actor.role) || actor.status !== "active" || actor.deleted_at) {
    return { error: jsonError("Only active staff or admins can manage products.", 403) };
  }

  return { actorId, role: String(actor.role) };
}

// ─── Payload ────────────────────────────────────────────────────────────────
//
// POST builds a whole row (with defaults). PATCH writes ONLY the keys present
// in the body, so a client that omits a field (image_url once got wiped this
// way) can never null it out.

class PayloadError extends Error {}

function cleanSlug(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const has = (body: Record<string, unknown>, key: string) => Object.prototype.hasOwnProperty.call(body, key) && body[key] !== undefined;
const blank = (value: unknown) => value === null || value === undefined || (typeof value === "string" && value.trim() === "");

function textOrNull(value: unknown) {
  return blank(value) ? null : String(value).trim();
}

function numberOrNull(value: unknown, label: string) {
  if (blank(value)) return null;
  const n = Number(typeof value === "string" ? value.replace(/[$,]/g, "") : value);
  if (!Number.isFinite(n)) throw new PayloadError(`${label} must be a number.`);
  return n;
}

function isoOrNull(value: unknown, label: string) {
  if (blank(value)) return null;
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) throw new PayloadError(`${label} must be a date.`);
  return date.toISOString();
}

function stringList(value: unknown) {
  if (blank(value)) return [];
  if (typeof value === "string") return value.split(",").map((item) => item.trim()).filter(Boolean);
  if (Array.isArray(value)) return [...new Set(value.map((item) => String(item).trim()).filter(Boolean))];
  throw new PayloadError("Expected a list.");
}

const TEXT_NULLABLE = [
  "tagline", "description", "short_description", "product_type", "tax_class", "coupon_code", "video_url", "shipping_class",
  "seo_title", "seo_description", "vendor_sku", "vendor_product_url", "mockup_base_image_url", "image_url", "designer_key",
  "woo_product_id", "woo_permalink",
];
const NUMBER_NULLABLE: Record<string, string> = {
  base_price: "Price",
  sale_price: "Sale price",
  weight_lbs: "Weight",
  dimension_length_in: "Length",
  dimension_width_in: "Width",
  dimension_height_in: "Height",
};
const BOOLEANS = ["featured", "customizer_enabled", "woo_sync_enabled"];
// jsonb NOT NULL columns and their empty value. Any JSON shape is accepted:
// the editor preserves shapes it doesn't recognize.
const JSON_COLUMNS: Record<string, "[]" | "{}"> = {
  photo_gallery: "[]", gallery: "[]", faqs: "[]", tips: "[]", attributes: "[]", similar_products: "[]", linked_products: "[]",
  template_files: "[]", import_sources: "[]", sizes: "[]", materials: "[]", print_options: "[]", finishing_options: "[]",
  quantity_tiers: "[]", turnaround_times: "[]", shipping_options: "[]", price_rules: "[]", designer_surfaces: "[]",
  personalization_schema: "[]", product_assets: "[]", features: "[]", accessories: "[]",
  specifications: "{}", file_upload_requirements: "{}", designer_template: "{}", designer_constraints: "{}",
  proofing_settings: "{}", production_requirements: "{}",
};
const LIST_COLUMNS = ["tags", "brands", "alternate_skus"];
const VENDORS = ["in_house", "4over", "b2sign"];
const PRICING_METHODS = ["flat", "sq_in", "fixed", "run_size"];

/** Normalize the keys present in `body`. `mode` "create" also fills defaults and requires name/sku. */
function productPayload(body: Record<string, unknown>, mode: "create" | "update") {
  const out: Record<string, unknown> = {};

  if (mode === "create" || has(body, "name")) {
    const name = String(body.name ?? "").trim();
    if (!name) throw new PayloadError("Product name is required.");
    out.name = name;
  }
  if (mode === "create" || has(body, "sku")) {
    const sku = String(body.sku ?? "").trim();
    if (!sku) throw new PayloadError("SKU is required.");
    out.sku = sku;
  }
  if (mode === "create" || has(body, "slug")) {
    const slug = cleanSlug(String(body.slug || body.name || body.sku || ""));
    if (!slug) throw new PayloadError("Slug is required.");
    out.slug = slug;
  }
  if (mode === "create" || has(body, "category")) {
    // category is NOT NULL; drafts without one are filed under "uncategorized".
    out.category = String(body.category ?? "").trim() || "uncategorized";
  }

  if (mode === "create" || has(body, "status")) {
    const status = String(body.status || (mode === "create" ? "draft" : ""));
    if (!(PRODUCT_STATUSES as readonly string[]).includes(status)) throw new PayloadError("Status must be draft, active or archived.");
    out.status = status;
    // Only active products are public (the shop filters on `active`).
    out.active = status === "active";
    out.archived_at = status === "archived" ? new Date().toISOString() : null;
  }

  for (const key of TEXT_NULLABLE) if (has(body, key)) out[key] = textOrNull(body[key]);
  for (const [key, label] of Object.entries(NUMBER_NULLABLE)) {
    if (!has(body, key)) continue;
    const n = numberOrNull(body[key], label);
    if (n !== null && n < 0) throw new PayloadError(`${label} can't be negative.`);
    out[key] = n;
  }
  for (const key of BOOLEANS) if (has(body, key)) out[key] = Boolean(body[key]);
  for (const [key, empty] of Object.entries(JSON_COLUMNS)) {
    if (has(body, key)) out[key] = body[key] === null ? (empty === "[]" ? [] : {}) : body[key];
  }
  for (const key of LIST_COLUMNS) if (has(body, key)) out[key] = stringList(body[key]);

  if (has(body, "meta")) out.meta = body.meta;
  if (has(body, "base_cost") || mode === "create") {
    const cost = numberOrNull(body.base_cost, "Cost") ?? 0;
    if (cost < 0) throw new PayloadError("Cost can't be negative.");
    out.base_cost = cost;
  }
  if (has(body, "sort_order")) out.sort_order = Math.round(numberOrNull(body.sort_order, "Sort order") ?? 0);
  if (has(body, "related_product_ids")) out.related_product_ids = stringList(body.related_product_ids);

  if (mode === "create" || has(body, "vendor")) {
    const vendor = String(body.vendor || "in_house");
    if (!VENDORS.includes(vendor)) throw new PayloadError("Vendor must be in_house, 4over or b2sign.");
    out.vendor = vendor;
  }
  if (mode === "create" || has(body, "stock_status")) out.stock_status = String(body.stock_status || "in_stock");
  if (mode === "create" || has(body, "tax_status")) out.tax_status = String(body.tax_status || "taxable");
  if (has(body, "woo_sync_status")) out.woo_sync_status = String(body.woo_sync_status || "not_synced");

  // Pricing
  if (mode === "create" || has(body, "markup_pct")) {
    const markup = numberOrNull(body.markup_pct, "Markup") ?? 75;
    if (markup < 0 || markup > 500) throw new PayloadError("Markup must be between 0% and 500%.");
    out.markup_pct = markup;
  }
  if (mode === "create" || has(body, "rounding_rule")) {
    const rule = String(body.rounding_rule || "charm_99");
    if (!(ROUNDING_RULES as readonly string[]).includes(rule)) throw new PayloadError(`Rounding must be one of ${ROUNDING_RULES.join(", ")}.`);
    out.rounding_rule = rule;
  }
  if (mode === "create" || has(body, "pricing_method")) {
    const method = String(body.pricing_method || "flat");
    if (!PRICING_METHODS.includes(method)) throw new PayloadError("Pricing method must be flat, sq_in, fixed or run_size.");
    out.pricing_method = method;
  }
  if (has(body, "sale_pct")) {
    const pct = numberOrNull(body.sale_pct, "Sale percent");
    // 0 means "no sale"; the column only allows 0 < pct < 100.
    if (pct !== null && (pct < 0 || pct >= 100)) throw new PayloadError("Sale percent must be between 0 and 99.99.");
    out.sale_pct = pct === 0 ? null : pct;
  }
  if (has(body, "sale_starts_at")) out.sale_starts_at = isoOrNull(body.sale_starts_at, "Sale start");
  if (has(body, "sale_ends_at")) out.sale_ends_at = isoOrNull(body.sale_ends_at, "Sale end");

  return out;
}

/** Sale window check against the merged (stored + incoming) values. */
function checkSaleWindow(next: Record<string, unknown>, current: Record<string, unknown> | null) {
  const starts = (has(next, "sale_starts_at") ? next.sale_starts_at : current?.sale_starts_at) as string | null | undefined;
  const ends = (has(next, "sale_ends_at") ? next.sale_ends_at : current?.sale_ends_at) as string | null | undefined;
  if (starts && ends && new Date(ends) <= new Date(starts)) throw new PayloadError("The sale has to end after it starts.");
}

function friendlyDbError(message: string) {
  if (/products_slug_key|duplicate key.*slug/i.test(message)) return "Another product already uses that web address (slug).";
  if (/products_sku_key|duplicate key.*sku/i.test(message)) return "Another product already uses that SKU.";
  if (/sale_pct/i.test(message) && /check/i.test(message)) return "Sale percent must be between 0 and 99.99.";
  return message;
}

// Fields whose change is logged to product_price_history.
const PRICE_KEYS = ["base_price", "base_cost", "sale_price", "sale_pct", "sale_starts_at", "sale_ends_at", "markup_pct", "rounding_rule", "pricing_method"];

function samePriceValue(key: string, a: unknown, b: unknown) {
  const empty = (v: unknown) => v === null || v === undefined || v === "";
  if (empty(a) || empty(b)) return empty(a) && empty(b);
  if (key.endsWith("_at")) return Date.parse(String(a)) === Date.parse(String(b));
  if (key === "rounding_rule" || key === "pricing_method") return String(a) === String(b);
  return Number(a) === Number(b);
}

async function logPriceChange(db: SupabaseClient, productId: string, actorId: string, before: Record<string, unknown>, after: Record<string, unknown>) {
  const oldValues: Record<string, unknown> = {};
  const newValues: Record<string, unknown> = {};
  for (const key of PRICE_KEYS) {
    if (!has(after, key)) continue;
    if (samePriceValue(key, before[key], after[key])) continue;
    oldValues[key] = before[key] ?? null;
    newValues[key] = after[key] ?? null;
  }
  if (!Object.keys(newValues).length) return;
  // Best effort: a missing history table must not fail the save.
  await db.from("product_price_history").insert({
    product_id: productId,
    source: "manual",
    old_values: oldValues,
    new_values: newValues,
    changed_by: actorId,
  });
}

// Full product list for the admin workspace. Selects ADMIN_PRODUCT_COLUMNS so
// no field (image_url!) is dropped on the way to the editor. Filtering, search
// and sorting happen client-side: the catalog is a few hundred rows.
export async function GET(request: Request) {
  const config = getSupabaseEnv();
  if (config.error) return config.error;

  const verified = await verifyAdmin(request, config.supabaseUrl, config.publishableKey);
  if (verified.error) return verified.error;

  const url = new URL(request.url);
  const includeDeleted = url.searchParams.get("include_deleted") === "true";

  const adminClient = createClient(config.supabaseUrl, config.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const rows: Record<string, unknown>[] = [];
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    let query = adminClient
      .from("products")
      .select(ADMIN_PRODUCT_COLUMNS)
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true })
      .range(from, from + pageSize - 1);
    if (!includeDeleted) query = query.is("deleted_at", null);
    const page = await query;
    if (page.error) return jsonError(page.error.message, 400);
    rows.push(...((page.data ?? []) as unknown as Record<string, unknown>[]));
    if (!page.data || page.data.length < pageSize) break;
  }

  return NextResponse.json({ products: rows });
}

export async function POST(request: Request) {
  const config = getSupabaseEnv();
  if (config.error) return config.error;

  const verified = await verifyAdmin(request, config.supabaseUrl, config.publishableKey);
  if (verified.error) return verified.error;

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return jsonError("Product payload is required.");

  let payload: Record<string, unknown>;
  try {
    payload = productPayload(body as Record<string, unknown>, "create");
    checkSaleWindow(payload, null);
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Product payload is invalid.");
  }

  const adminClient = createClient(config.supabaseUrl, config.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const result = await adminClient
    .from("products")
    .insert(payload)
    .select(ADMIN_PRODUCT_COLUMNS)
    .single();

  if (result.error) return jsonError(friendlyDbError(result.error.message), 400);
  const product = result.data as unknown as Record<string, unknown> & { id: string };

  await adminClient.from("activity_logs").insert({
    actor_id: verified.actorId,
    action: "product_created",
    entity_type: "product",
    entity_id: product.id,
    details: { sku: payload.sku, slug: payload.slug, customizer_enabled: payload.customizer_enabled ?? false },
  });

  return NextResponse.json({ product });
}

export async function PATCH(request: Request) {
  const config = getSupabaseEnv();
  if (config.error) return config.error;

  const verified = await verifyAdmin(request, config.supabaseUrl, config.publishableKey);
  if (verified.error) return verified.error;

  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || typeof body !== "object" || Array.isArray(body)) return jsonError("Product payload is required.");

  const productId = String(body.id || "");
  if (!productId) return jsonError("Product id is required.");

  const adminClient = createClient(config.supabaseUrl, config.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const current = await adminClient.from("products").select(ADMIN_PRODUCT_COLUMNS).eq("id", productId).maybeSingle();
  if (current.error) return jsonError(current.error.message, 400);
  if (!current.data) return jsonError("Product not found.", 404);
  const before = current.data as unknown as Record<string, unknown>;

  let payload: Record<string, unknown>;
  try {
    payload = productPayload(body, "update");
    checkSaleWindow(payload, before);
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Product payload is invalid.");
  }

  // An unchanged status must not restamp archived_at.
  if (has(payload, "status") && payload.status === before.status) {
    delete payload.archived_at;
  }

  // Prices and markup are FINANCE_ROLES only; other edits stay open to catalog staff.
  const priceChanged = PRICE_KEYS.some((key) => has(payload, key) && !samePriceValue(key, payload[key], before[key]));
  if (priceChanged && !roleIn(verified.role, FINANCE_ROLES)) {
    return jsonError("Only owners and admins can change prices or markup.", 403);
  }

  if (!Object.keys(payload).length) return NextResponse.json({ product: before });

  const result = await adminClient
    .from("products")
    .update(payload)
    .eq("id", productId)
    .select(ADMIN_PRODUCT_COLUMNS)
    .single();

  if (result.error) return jsonError(friendlyDbError(result.error.message), 400);

  await logPriceChange(adminClient, productId, verified.actorId, before, payload);

  await adminClient.from("activity_logs").insert({
    actor_id: verified.actorId,
    action: "product_updated",
    entity_type: "product",
    entity_id: productId,
    details: { sku: result.data ? (result.data as unknown as Record<string, unknown>).sku : null, fields: Object.keys(payload) },
  });

  return NextResponse.json({ product: result.data });
}
