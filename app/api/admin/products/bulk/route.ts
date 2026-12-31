import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";

import { jsonError, verifyAdminRequest } from "@/lib/admin/server-auth";
import { PRODUCT_STATUSES, type ProductStatus } from "@/lib/products/admin-types";
import { FINANCE_ROLES, roleIn } from "@/lib/rbac/roles";

// Bulk actions from the products workspace's quick-action bar (and its board
// drag-and-drop). Staff only. Every action answers per product, so the UI can
// say "Archived 4, 1 failed: …", and every change is logged to activity_logs.
// Price-affecting changes (markup, sale) are also written to
// product_price_history with source 'bulk'.

const STAFF_ROLES = ["super_admin", "admin", "employee", "staff", "production_manager"];
const ACTIONS = ["status", "category", "markup", "sale", "end_sale", "designer", "duplicate", "archive", "delete"] as const;
type BulkAction = (typeof ACTIONS)[number];
/** Price-moving actions: FINANCE_ROLES only. */
const PRICE_ACTIONS: readonly BulkAction[] = ["markup", "sale", "end_sale"];
const MAX_IDS = 500;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Result = { id: string; ok: boolean; error?: string; mode?: "hard" | "soft"; new_id?: string; name?: string };
type ProductRow = {
  id: string;
  sku: string;
  slug: string;
  name: string;
  status: ProductStatus;
  markup_pct: number | string | null;
  sale_pct: number | string | null;
  sale_price: number | string | null;
  sale_starts_at: string | null;
  sale_ends_at: string | null;
};

const SUMMARY_COLUMNS = "id, sku, slug, name, status, markup_pct, sale_pct, sale_price, sale_starts_at, sale_ends_at";

function parseDate(value: unknown, label: string): string | null {
  if (value === null || value === undefined || value === "") return null;
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) throw new Error(`${label} isn't a valid date.`);
  return date.toISOString();
}

type Validated =
  | { action: "status"; value: ProductStatus }
  | { action: "category"; value: string }
  | { action: "markup"; value: number }
  | { action: "sale"; value: { pct: number; starts_at: string | null; ends_at: string | null } }
  | { action: "designer"; value: boolean }
  | { action: "end_sale" | "duplicate" | "archive" | "delete"; value: null };

function validate(action: BulkAction, raw: unknown): Validated {
  switch (action) {
    case "status": {
      const value = String(raw ?? "");
      if (!PRODUCT_STATUSES.includes(value as ProductStatus)) throw new Error(`Status must be one of ${PRODUCT_STATUSES.join(", ")}.`);
      return { action, value: value as ProductStatus };
    }
    case "category": {
      const value = String(raw ?? "").trim().replace(/\s+/g, " ");
      if (!value) throw new Error("Category can't be empty.");
      if (value.length > 80) throw new Error("Category must be 80 characters or fewer.");
      return { action, value };
    }
    case "markup": {
      const value = Number(raw);
      if (raw === "" || raw === null || raw === undefined || !Number.isFinite(value)) throw new Error("Markup must be a number.");
      if (value < 0 || value > 500) throw new Error("Markup must be between 0% and 500%.");
      return { action, value: Math.round(value * 100) / 100 };
    }
    case "sale": {
      const input = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
      const pct = Number(input.pct);
      if (!Number.isFinite(pct) || pct <= 0 || pct >= 100) throw new Error("Sale % off must be more than 0 and less than 100.");
      const starts = parseDate(input.starts_at, "Sale start");
      const ends = parseDate(input.ends_at, "Sale end");
      if (starts && ends && new Date(ends) <= new Date(starts)) throw new Error("The sale must end after it starts.");
      if (ends && new Date(ends).getTime() <= Date.now()) throw new Error("The sale end is already in the past.");
      return { action, value: { pct: Math.round(pct * 100) / 100, starts_at: starts, ends_at: ends } };
    }
    case "designer": {
      if (typeof raw !== "boolean") throw new Error("Designer value must be true or false.");
      return { action, value: raw };
    }
    default:
      return { action, value: null };
  }
}

export async function POST(request: Request) {
  const verified = await verifyAdminRequest(request, STAFF_ROLES);
  if (verified.error) return verified.error;
  const { adminClient: db, actorId } = verified;

  const body = (await request.json().catch(() => null)) as { ids?: unknown; action?: unknown; value?: unknown } | null;  if (!body || typeof body !== "object") return jsonError("A JSON body with ids and action is required.");

  const action = String(body.action ?? "") as BulkAction;
  if (!ACTIONS.includes(action)) return jsonError(`Unknown action. Use one of: ${ACTIONS.join(", ")}.`);
  if (PRICE_ACTIONS.includes(action) && !roleIn(verified.actor.role, FINANCE_ROLES)) {
    return jsonError("Only owners and admins can change markup or sale prices.", 403);
  }

  const ids = Array.isArray(body.ids) ? [...new Set(body.ids.map((id) => String(id)))] : [];
  if (!ids.length) return jsonError("Pick at least one product.");
  if (ids.length > MAX_IDS) return jsonError(`At most ${MAX_IDS} products at a time.`);
  if (ids.some((id) => !UUID.test(id))) return jsonError("Every id must be a product id.");

  let input: Validated;
  try {
    input = validate(action, body.value);
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "That value isn't valid.");
  }

  const loaded = await db.from("products").select(SUMMARY_COLUMNS).in("id", ids);
  if (loaded.error) return jsonError(loaded.error.message, 400);
  const products = new Map(((loaded.data ?? []) as unknown as ProductRow[]).map((row) => [row.id, row]));
  const missing: Result[] = ids.filter((id) => !products.has(id)).map((id) => ({ id, ok: false, error: "Product not found." }));
  const found = ids.filter((id) => products.has(id));

  let results: Result[] = [];
  try {
    switch (input.action) {
      case "status":
        results = await setStatus(db, found, input.value);
        break;
      case "archive":
        results = await setStatus(db, found, "archived");
        break;
      case "category":
        results = await update(db, found, { category: input.value });
        break;
      case "designer":
        results = await update(db, found, { customizer_enabled: input.value });
        break;
      case "markup":
        results = await update(db, found, { markup_pct: input.value });
        await logPrices(db, actorId, found, products, results, (p) => ({ old: { markup_pct: num(p.markup_pct) }, next: { markup_pct: input.value } }), "Bulk markup change");
        break;
      case "sale": {
        const { pct, starts_at, ends_at } = input.value;
        // sale_price would win over sale_pct, so a %-off sale clears it.
        const patch = { sale_pct: pct, sale_starts_at: starts_at, sale_ends_at: ends_at, sale_price: null };
        results = await update(db, found, patch);
        await logPrices(db, actorId, found, products, results, (p) => ({ old: saleOf(p), next: patch }), `Bulk sale: ${pct}% off`);
        break;
      }
      case "end_sale": {
        const patch = { sale_pct: null, sale_starts_at: null, sale_ends_at: null, sale_price: null };
        results = await update(db, found, patch);
        await logPrices(db, actorId, found, products, results, (p) => ({ old: saleOf(p), next: patch }), "Bulk sale ended");
        break;
      }
      case "duplicate":
        results = [];
        for (const id of found) results.push(await duplicate(db, id));
        break;
      case "delete":
        results = await remove(db, found);
        break;
    }
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "The bulk change failed.", 500);
  }

  for (const result of results) {
    const product = products.get(result.id);
    if (product) result.name = product.name;
  }

  // One activity row per product that changed.
  const logs = results
    .filter((r) => r.ok)
    .map((r) => ({
      actor_id: actorId,
      action: `products_bulk_${action}`,
      entity_type: "product",
      entity_id: r.id,
      details: {
        sku: products.get(r.id)?.sku ?? null,
        name: products.get(r.id)?.name ?? null,
        value: input.value,
        ...(r.mode ? { mode: r.mode } : {}),
        ...(r.new_id ? { new_id: r.new_id } : {}),
        batch_size: found.length,
      },
    }));
  if (logs.length) await db.from("activity_logs").insert(logs);

  const all = [...results, ...missing];
  return NextResponse.json({
    action,
    results: all,
    ok_count: all.filter((r) => r.ok).length,
    failed_count: all.filter((r) => !r.ok).length,
  });
}

const num = (value: unknown) => (value === null || value === undefined || value === "" ? null : Number(value));
const saleOf = (p: ProductRow) => ({ sale_pct: num(p.sale_pct), sale_price: num(p.sale_price), sale_starts_at: p.sale_starts_at, sale_ends_at: p.sale_ends_at });

/** One update for every id; ids the database didn't return are reported as failed. */
async function update(db: SupabaseClient, ids: string[], patch: Record<string, unknown>): Promise<Result[]> {
  if (!ids.length) return [];
  const result = await db.from("products").update(patch).in("id", ids).select("id");
  if (result.error) return ids.map((id) => ({ id, ok: false, error: result.error.message }));
  const done = new Set((result.data ?? []).map((row: { id: string }) => row.id));
  return ids.map((id) => (done.has(id) ? { id, ok: true } : { id, ok: false, error: "Not updated." }));
}

function setStatus(db: SupabaseClient, ids: string[], status: ProductStatus) {
  return update(db, ids, {
    status,
    active: status === "active",
    archived_at: status === "archived" ? new Date().toISOString() : null,
  });
}

async function logPrices(
  db: SupabaseClient,
  actorId: string,
  ids: string[],
  products: Map<string, ProductRow>,
  results: Result[],
  change: (p: ProductRow) => { old: Record<string, unknown>; next: Record<string, unknown> },
  note: string,
) {
  const ok = new Set(results.filter((r) => r.ok).map((r) => r.id));
  const rows = ids
    .filter((id) => ok.has(id) && products.has(id))
    .map((id) => {
      const { old, next } = change(products.get(id)!);
      return { product_id: id, source: "bulk", old_values: old, new_values: next, note, changed_by: actorId };
    });
  if (!rows.length) return;
  const inserted = await db.from("product_price_history").insert(rows);
  if (inserted.error) console.error("[products/bulk] price history not recorded:", inserted.error.message);
}

// ─── Duplicate ────────────────────────────────────────────────────────────────

// Columns that must not be copied onto a new product.
const NOT_COPIED = ["id", "created_at", "updated_at", "archived_at", "deleted_at", "woo_product_id", "woo_permalink", "woo_last_synced_at"];

async function freeHandle(db: SupabaseClient, sku: string, slug: string) {
  const candidates = Array.from({ length: 25 }, (_, i) => (i === 0 ? "-copy" : `-copy-${i + 1}`));
  const skus = candidates.map((s) => `${sku}${s}`);
  const slugs = candidates.map((s) => `${slug}${s}`);
  const [takenSkus, takenSlugs] = await Promise.all([
    db.from("products").select("sku").in("sku", skus),
    db.from("products").select("slug").in("slug", slugs),
  ]);
  if (takenSkus.error) throw new Error(takenSkus.error.message);
  if (takenSlugs.error) throw new Error(takenSlugs.error.message);
  const usedSku = new Set((takenSkus.data ?? []).map((r: { sku: string }) => r.sku));
  const usedSlug = new Set((takenSlugs.data ?? []).map((r: { slug: string }) => r.slug));
  const index = candidates.findIndex((_, i) => !usedSku.has(skus[i]) && !usedSlug.has(slugs[i]));
  if (index < 0) throw new Error("Too many copies already exist; rename one first.");
  return { sku: skus[index], slug: slugs[index] };
}

async function duplicate(db: SupabaseClient, id: string): Promise<Result> {
  try {
    const original = await db.from("products").select("*").eq("id", id).single();
    if (original.error || !original.data) return { id, ok: false, error: original.error?.message ?? "Product not found." };
    const source = original.data as Record<string, unknown>;
    const { sku, slug } = await freeHandle(db, String(source.sku ?? ""), String(source.slug ?? ""));

    const copy: Record<string, unknown> = { ...source };
    for (const column of NOT_COPIED) delete copy[column];
    Object.assign(copy, {
      sku,
      slug,
      name: `${String(source.name ?? "Product")} (copy)`,
      status: "draft",
      active: false,
      featured: false,
      ...("woo_sync_enabled" in source ? { woo_sync_enabled: false } : {}),
      ...("woo_sync_status" in source ? { woo_sync_status: "not_synced" } : {}),
    });

    const inserted = await db.from("products").insert(copy).select("id").single();
    if (inserted.error || !inserted.data) return { id, ok: false, error: inserted.error?.message ?? "Couldn't create the copy." };
    const newId = (inserted.data as { id: string }).id;

    // Vendor cost lines come along (wholesale matrix for 4over-style products).
    const lines = await db.from("product_vendor_prices").select("*").eq("product_id", id);
    if (lines.error) {
      return { id, ok: true, new_id: newId, error: `Copied, but vendor price lines weren't: ${lines.error.message}` };
    }
    if (lines.data?.length) {
      const rows = (lines.data as Record<string, unknown>[]).map((line) => {
        const next: Record<string, unknown> = { ...line, product_id: newId };
        delete next.id;
        delete next.created_at;
        return next;
      });
      const copied = await db.from("product_vendor_prices").insert(rows);
      if (copied.error) return { id, ok: true, new_id: newId, error: `Copied, but vendor price lines weren't: ${copied.error.message}` };
    }
    return { id, ok: true, new_id: newId };
  } catch (error) {
    return { id, ok: false, error: error instanceof Error ? error.message : "Couldn't duplicate." };
  }
}

// ─── Delete ───────────────────────────────────────────────────────────────────

// Products on past orders are soft-deleted (kept for order history, hidden from
// the shop and the workspace); the rest are removed for good. A hard delete
// that another table still blocks falls back to a soft delete.
async function remove(db: SupabaseClient, ids: string[]): Promise<Result[]> {
  if (!ids.length) return [];
  const referenced = await db.from("order_items").select("product_id").in("product_id", ids);
  if (referenced.error) throw new Error(referenced.error.message);
  const onOrders = new Set((referenced.data ?? []).map((row: { product_id: string | null }) => row.product_id).filter(Boolean) as string[]);

  const now = new Date().toISOString();
  const soft = (list: string[]) => update(db, list, { deleted_at: now, status: "archived", active: false, archived_at: now });

  const results: Result[] = (await soft(ids.filter((id) => onOrders.has(id)))).map((r) => ({ ...r, mode: "soft" as const }));
  for (const id of ids.filter((x) => !onOrders.has(x))) {
    const deleted = await db.from("products").delete().eq("id", id).select("id");
    if (!deleted.error && deleted.data?.length) {
      results.push({ id, ok: true, mode: "hard" });
      continue;
    }
    if (deleted.error?.code === "23503") {
      const [fallback] = await soft([id]);
      results.push({ ...fallback, mode: "soft" });
      continue;
    }
    results.push({ id, ok: false, error: deleted.error?.message ?? "Not deleted." });
  }
  return results;
}
