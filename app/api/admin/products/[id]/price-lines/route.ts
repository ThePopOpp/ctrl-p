import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";

import { jsonError, verifyAdminRequest } from "@/lib/admin/server-auth";

// In-house price lines for one product (product_vendor_prices rows with
// vendor "in_house"): add a size, change a line's cost, remove a line.
// Lines imported from a vendor (4over…) are read-only here: re-import them.
//
// price_each is COST, like every other price line; the editor converts the
// retail price staff type into cost with the product's markup.

const PRODUCT_ROLES = ["super_admin", "admin", "employee", "staff", "production_manager"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IN_HOUSE = "in_house";

type LineInput = {
  fixed_size_label?: unknown;
  stock?: unknown;
  colorspec?: unknown;
  qty_from?: unknown;
  qty_to?: unknown;
  price_each?: unknown;
};

type Parsed = Partial<{ fixed_size_label: string | null; stock: string | null; colorspec: string | null; qty_from: number; qty_to: number | null; price_each: number | null }>;

const text = (v: unknown, max: number) => {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s ? s.slice(0, max) : null;
};

/** Validated fields present in the body; a string is an error message. */
function parseLine(body: LineInput): Parsed | string {
  const out: Parsed = {};
  if ("fixed_size_label" in body) out.fixed_size_label = text(body.fixed_size_label, 80);
  if ("stock" in body) out.stock = text(body.stock, 120);
  if ("colorspec" in body) out.colorspec = text(body.colorspec, 120);
  if ("qty_from" in body) {
    const n = Number(body.qty_from);
    if (!Number.isInteger(n) || n < 1) return "Quantity from must be a whole number of at least 1.";
    out.qty_from = n;
  }
  if ("qty_to" in body) {
    if (body.qty_to === null || body.qty_to === "") out.qty_to = null;
    else {
      const n = Number(body.qty_to);
      if (!Number.isInteger(n) || n < 1) return "Quantity to must be a whole number, or empty for no limit.";
      out.qty_to = n;
    }
  }
  if (out.qty_from !== undefined && out.qty_to !== undefined && out.qty_to !== null && out.qty_to < out.qty_from) return "Quantity to can't be less than quantity from.";
  if ("price_each" in body) {
    if (body.price_each === null || body.price_each === "") out.price_each = null;
    else {
      const n = Number(body.price_each);
      if (!Number.isFinite(n) || n < 0 || n > 100000) return "Enter a price between $0 and $100,000.";
      out.price_each = Math.round(n * 10000) / 10000;
    }
  }
  return out;
}

async function loadLines(db: SupabaseClient, productId: string) {
  return db.from("product_vendor_prices").select("*").eq("product_id", productId).order("sort_order", { ascending: true }).order("id", { ascending: true }).limit(1000);
}

async function context(request: Request, params: Promise<{ id: string }>) {
  const verified = await verifyAdminRequest(request, PRODUCT_ROLES);
  if (verified.error) return { error: verified.error };
  const { id } = await params;
  if (!UUID.test(id)) return { error: jsonError("Product not found.", 404) };
  const db = verified.adminClient;
  const product = await db.from("products").select("id, name, pricing_method").eq("id", id).maybeSingle();
  if (product.error) return { error: jsonError(product.error.message, 400) };
  if (!product.data) return { error: jsonError("Product not found.", 404) };
  return { db, actorId: verified.actorId, product: product.data as { id: string; name: string; pricing_method: string | null } };
}

async function respond(db: SupabaseClient, productId: string) {
  const lines = await loadLines(db, productId);
  if (lines.error) return jsonError(lines.error.message, 400);
  return NextResponse.json({ vendor_prices: lines.data ?? [] });
}

const describe = (l: { fixed_size_label?: string | null; stock?: string | null; colorspec?: string | null; qty_from?: number | null; qty_to?: number | null }) =>
  [l.fixed_size_label, l.stock, l.colorspec, l.qty_from ? `qty ${l.qty_from}${l.qty_to ? `–${l.qty_to}` : "+"}` : null].filter(Boolean).join(" · ") || "line";

async function logHistory(db: SupabaseClient, productId: string, actorId: string, note: string, oldValues: Record<string, unknown>, newValues: Record<string, unknown>) {
  await db.from("product_price_history").insert({ product_id: productId, source: "manual", old_values: oldValues, new_values: newValues, note, changed_by: actorId });
}

// POST: add an in-house fixed-size line. `copy_from` (a line id of this
// product) supplies stock, color spec, turnaround and add-ons.
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const c = await context(request, ctx.params);
  if ("error" in c) return c.error;
  if (c.product.pricing_method !== "fixed") return jsonError("Set the pricing method to Fixed sizes and save before adding sizes.", 400);

  const body = (await request.json().catch(() => ({}))) as LineInput & { copy_from?: unknown };
  const parsed = parseLine(body);
  if (typeof parsed === "string") return jsonError(parsed, 400);
  if (!parsed.fixed_size_label) return jsonError("Enter a size, e.g. 18\" x 24\".", 400);

  const existing = await loadLines(c.db, c.product.id);
  if (existing.error) return jsonError(existing.error.message, 400);
  const rows = (existing.data ?? []) as Record<string, unknown>[];
  const template = typeof body.copy_from === "string" ? rows.find((r) => r.id === body.copy_from) : undefined;
  const sortOrder = rows.reduce((m, r) => Math.max(m, Number(r.sort_order) || 0), 0) + 1;

  const line = {
    product_id: c.product.id,
    vendor: IN_HOUSE,
    vendor_product_name: c.product.name,
    pricing_method: "fixed",
    stock: (template?.stock as string | null) ?? null,
    colorspec: (template?.colorspec as string | null) ?? null,
    turnaround: template?.turnaround ?? [],
    addons: template?.addons ?? [],
    qty_from: 1,
    qty_to: null,
    price_each: null,
    ...parsed,
    sort_order: sortOrder,
    imported_at: new Date().toISOString(),
  };
  const inserted = await c.db.from("product_vendor_prices").insert(line);
  if (inserted.error) return jsonError(inserted.error.message, 400);
  await logHistory(c.db, c.product.id, c.actorId, `Price line added: ${describe(line)}`, {}, { line: describe(line), cost: line.price_each });
  return respond(c.db, c.product.id);
}

// PATCH: change one in-house line. Body: { line_id, ...fields }.
export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const c = await context(request, ctx.params);
  if ("error" in c) return c.error;
  const body = (await request.json().catch(() => ({}))) as LineInput & { line_id?: unknown };
  if (typeof body.line_id !== "string" || !UUID.test(body.line_id)) return jsonError("Missing line_id.", 400);
  const parsed = parseLine(body);
  if (typeof parsed === "string") return jsonError(parsed, 400);
  if (!Object.keys(parsed).length) return jsonError("Nothing to change.", 400);

  const current = await c.db.from("product_vendor_prices").select("*").eq("id", body.line_id).eq("product_id", c.product.id).maybeSingle();
  if (current.error) return jsonError(current.error.message, 400);
  if (!current.data) return jsonError("Price line not found.", 404);
  const before = current.data as Record<string, unknown> & { vendor: string; qty_from: number | null; qty_to: number | null };
  if (before.vendor !== IN_HOUSE) return jsonError("Vendor-imported lines can't be edited here. Re-import the vendor price list instead.", 400);
  const qtyFrom = parsed.qty_from ?? before.qty_from ?? 1;
  const qtyTo = parsed.qty_to !== undefined ? parsed.qty_to : before.qty_to;
  if (qtyTo !== null && qtyTo < qtyFrom) return jsonError("Quantity to can't be less than quantity from.", 400);

  const updated = await c.db.from("product_vendor_prices").update(parsed).eq("id", body.line_id);
  if (updated.error) return jsonError(updated.error.message, 400);
  const oldValues: Record<string, unknown> = {};
  for (const key of Object.keys(parsed)) oldValues[key === "price_each" ? "cost" : key] = before[key] ?? null;
  const newValues: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(parsed)) newValues[key === "price_each" ? "cost" : key] = value;
  await logHistory(c.db, c.product.id, c.actorId, `Price line changed: ${describe({ ...before, ...parsed } as Parameters<typeof describe>[0])}`, oldValues, newValues);
  return respond(c.db, c.product.id);
}

// DELETE ?line=<id>: remove one in-house line.
export async function DELETE(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const c = await context(request, ctx.params);
  if ("error" in c) return c.error;
  const lineId = new URL(request.url).searchParams.get("line") ?? "";
  if (!UUID.test(lineId)) return jsonError("Missing line.", 400);

  const current = await c.db.from("product_vendor_prices").select("*").eq("id", lineId).eq("product_id", c.product.id).maybeSingle();
  if (current.error) return jsonError(current.error.message, 400);
  if (!current.data) return jsonError("Price line not found.", 404);
  const before = current.data as Record<string, unknown> & { vendor: string };
  if (before.vendor !== IN_HOUSE) return jsonError("Vendor-imported lines can't be removed here. Re-import the vendor price list instead.", 400);

  const removed = await c.db.from("product_vendor_prices").delete().eq("id", lineId);
  if (removed.error) return jsonError(removed.error.message, 400);
  await logHistory(c.db, c.product.id, c.actorId, `Price line removed: ${describe(before as Parameters<typeof describe>[0])}`, { line: describe(before as Parameters<typeof describe>[0]), cost: before.price_each ?? null }, {});
  return respond(c.db, c.product.id);
}
