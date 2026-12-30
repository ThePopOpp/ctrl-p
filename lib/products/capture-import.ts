// Extension capture → a DRAFT row in `products`.
//
// The CTRL+P Chrome extension reviews a captured vendor page (lib/capture
// buildDraft) and posts the same body it used to send to POST /api/cards. This
// maps that body onto a products insert in the same shape the AI URL importer
// creates (lib/products/ai-import.ts) and shares its sku/slug, image-copy and
// insert steps.
//
//   · Captured costs become product_vendor_prices lines (run sizes), so retail
//     is computed from markup and "cost age" works like any vendor import.
//   · The vendor's own description is kept for reference in meta.capture only;
//     it is never written to a customer-facing column.
//   · The category's pricing tier (if any) supplies the starting markup.

import type { SupabaseClient } from "@supabase/supabase-js";

import { retailFromCost } from "@/lib/pricing/product-price";
import type { RoundingRule } from "@/lib/pricing/types";
import { insertDraftProduct, reserveProductHandle, saveProductImages, slugify, vendorFromUrl } from "@/lib/products/ai-import";
import { isRoundingRule } from "@/lib/products/markup-presets";

/** The body the extension posts (unchanged from the old /api/cards contract). */
export type CaptureSaveBody = {
  title?: string;
  subtitle?: string | null;
  captured_description?: string | null;
  spec_table?: Record<string, string> | null;
  vendor_sku?: string | null;
  category_id?: string | null;
  lead_time_days?: number | null;
  source_url?: string | null;
  capture_id?: string | null;
  markup_pct?: number | null;
  rounding_rule?: string | null;
  variants?: Array<{
    label?: string | null;
    quantity?: number | null;
    spec?: Record<string, string> | null;
    unit_cost: number;
    is_default?: boolean;
  }> | null;
  images?: Array<{ storage_path: string; alt_text?: string | null; image_source?: string | null; is_primary?: boolean }> | null;
};

export const DEFAULT_CAPTURE_MARKUP = { markup_pct: 75, rounding_rule: "charm_99" as RoundingRule };

export type CaptureVariant = { label: string | null; quantity: number; unitCost: number; spec: Record<string, string>; isDefault: boolean };

const clean = (v: unknown, max = 4000): string | null => {
  const t = typeof v === "string" ? v.trim() : "";
  return t ? t.slice(0, max) : null;
};

const round = (n: number, places: number) => Math.round(n * 10 ** places) / 10 ** places;

/** Valid captured cost rows: finite, non-negative, quantity ≥ 1, exactly one default. */
export function captureVariants(body: CaptureSaveBody): CaptureVariant[] {
  const rows = (body.variants ?? [])
    .filter((v) => v && Number.isFinite(Number(v.unit_cost)) && Number(v.unit_cost) >= 0)
    .slice(0, 200)
    .map((v) => ({
      label: clean(v.label, 200),
      quantity: Math.max(1, Math.round(Number(v.quantity) || 1)),
      unitCost: round(Number(v.unit_cost), 4),
      spec: Object.fromEntries(Object.entries(v.spec ?? {}).filter(([k, val]) => k.trim() && String(val ?? "").trim()).map(([k, val]) => [k.trim(), String(val).trim()])),
      isDefault: Boolean(v.is_default),
    }));
  const defaultIndex = Math.max(0, rows.findIndex((r) => r.isDefault));
  return rows.map((r, i) => ({ ...r, isDefault: i === defaultIndex }));
}

/** "Stock: 16pt · Finish: Gloss" from a variant spec. */
export function specText(spec: Record<string, string>): string | null {
  const parts = Object.entries(spec).map(([k, v]) => `${k}: ${v}`);
  return parts.length ? parts.join(" · ").slice(0, 500) : null;
}

/**
 * Captured variants as product_vendor_prices rows. Each is a run: `quantity`
 * pieces at `unit_cost` each (the card builder's per-unit contract), so
 * run_total = unit_cost × quantity. The spec becomes the stock label so two
 * options at the same quantity stay distinct.
 */
export function captureVendorPriceRows(
  variants: CaptureVariant[],
  ctx: { productId: string; vendor: string; vendorSku: string | null; importedAt: string },
): Record<string, unknown>[] {
  return variants.map((v, i) => ({
    product_id: ctx.productId,
    vendor: ctx.vendor,
    vendor_sku: ctx.vendorSku,
    vendor_product_name: v.label,
    stock: Object.values(v.spec).join(" / ").slice(0, 200) || null,
    other_specs: specText(v.spec),
    pricing_method: "run_size",
    run_qty: v.quantity,
    run_total: round(v.unitCost * v.quantity, 2),
    price_each: v.unitCost,
    qty_from: v.quantity,
    qty_to: v.quantity,
    turnaround: [],
    addons: [],
    sort_order: i,
    imported_at: ctx.importedAt,
  }));
}

export type CaptureProductContext = {
  sku: string;
  slug: string;
  category: string | null;
  markup: { markup_pct: number; rounding_rule: RoundingRule };
  imageUrls: string[];
  importedAt: string;
  actorId: string;
};

/**
 * Map a reviewed capture onto a products insert. Pure: no I/O. Same draft
 * shape as normalizeAiProduct (status draft, inactive, import_sources, meta).
 */
export function captureToProductRow(body: CaptureSaveBody, ctx: CaptureProductContext): { row: Record<string, unknown>; variants: CaptureVariant[] } {
  const name = (clean(body.title, 200) ?? "Captured product").slice(0, 200);
  const url = clean(body.source_url, 2000) ?? "";
  const variants = captureVariants(body);
  const def = variants.find((v) => v.isDefault) ?? null;

  // One price at quantity 1: a flat product priced from cost. Anything else is
  // a run-size product priced from its vendor lines.
  const flat = variants.length <= 1 && (!def || def.quantity === 1);
  const baseCost = def ? round(def.unitCost, 2) : 0;
  const basePrice = flat && def && def.unitCost > 0 ? retailFromCost(def.unitCost, ctx.markup.markup_pct, ctx.markup.rounding_rule) : null;

  const specifications = Object.entries(body.spec_table ?? {})
    .filter(([k, v]) => k.trim() && String(v ?? "").trim())
    .slice(0, 60)
    .map(([label, value]) => ({ label: label.trim(), value: String(value).trim() }));

  const leadDays = Number(body.lead_time_days);
  const imageNotes = (body.images ?? []).filter((i) => i?.storage_path).map((i) => ({ source: i.storage_path, alt: clean(i.alt_text, 200), image_source: "scraped_reference" }));

  const row: Record<string, unknown> = {
    name,
    sku: ctx.sku,
    slug: ctx.slug,
    status: "draft",
    active: false,
    category: ctx.category ?? "uncategorized",
    tagline: clean(body.subtitle, 200),
    // Customer-facing copy must be written by us; the vendor's text stays in meta.
    short_description: null,
    description: null,
    specifications,
    image_url: ctx.imageUrls[0] ?? null,
    photo_gallery: ctx.imageUrls,
    vendor: vendorFromUrl(url),
    vendor_sku: clean(body.vendor_sku, 120),
    vendor_product_url: url || null,
    pricing_method: flat ? "flat" : "run_size",
    markup_pct: ctx.markup.markup_pct,
    rounding_rule: ctx.markup.rounding_rule,
    base_cost: baseCost,
    base_price: basePrice,
    customizer_enabled: false,
    import_sources: [{ type: "extension_capture", url, imported_at: ctx.importedAt, capture_id: body.capture_id ?? null }],
    meta: {
      capture: {
        capture_id: body.capture_id ?? null,
        captured_by: ctx.actorId,
        captured_at: ctx.importedAt,
        captured_description: clean(body.captured_description, 20_000),
        lead_time_days: Number.isFinite(leadDays) && leadDays > 0 ? Math.round(leadDays) : null,
        images: imageNotes,
      },
    },
  };

  return { row, variants };
}

export type CaptureImportResult = {
  product_id: string;
  sku: string;
  editor_path: string;
  warnings: string[];
};

/** The whole save: category + tier lookup, handle, images, insert, vendor lines, history, log. */
export async function runCaptureImport(opts: { db: SupabaseClient; actorId: string; body: CaptureSaveBody }): Promise<CaptureImportResult> {
  const { db, actorId, body } = opts;
  const warnings: string[] = [];
  const importedAt = new Date().toISOString();

  // Category (product_categories id from the extension) → slug + its tier's markup.
  let category: string | null = null;
  let markup = { ...DEFAULT_CAPTURE_MARKUP };
  if (body.category_id) {
    const { data: cat } = await db.from("product_categories").select("slug, tier_id").eq("id", body.category_id).maybeSingle();
    const c = cat as { slug: string | null; tier_id: string | null } | null;
    category = c?.slug ?? null;
    if (c?.tier_id) {
      const { data: tier } = await db.from("pricing_tiers").select("default_markup_pct, rounding_rule").eq("id", c.tier_id).maybeSingle();
      const t = tier as { default_markup_pct: number | string; rounding_rule: string } | null;
      if (t && Number.isFinite(Number(t.default_markup_pct))) {
        markup = { markup_pct: Number(t.default_markup_pct), rounding_rule: isRoundingRule(t.rounding_rule) ? t.rounding_rule : "charm_99" };
      }
    }
  }
  if (isRoundingRule(body.rounding_rule)) markup.rounding_rule = body.rounding_rule;
  if (body.markup_pct !== null && body.markup_pct !== undefined && Number.isFinite(Number(body.markup_pct))) markup.markup_pct = Number(body.markup_pct);

  const base = slugify(body.title ?? "") || "captured-product";
  const sku = await reserveProductHandle(db, base);

  const sources = (body.images ?? [])
    .slice()
    .sort((a, b) => Number(Boolean(b.is_primary)) - Number(Boolean(a.is_primary)))
    .map((i) => i.storage_path)
    .filter((s): s is string => typeof s === "string" && /^https?:\/\//i.test(s));
  const saved = await saveProductImages(db, sku, sources);
  warnings.push(...saved.warnings);

  const { row, variants } = captureToProductRow(body, { sku, slug: sku, category, markup, imageUrls: saved.imageUrls, importedAt, actorId });
  const { id: productId, sku: finalSku } = await insertDraftProduct(db, row, base);

  if (variants.length) {
    const lines = captureVendorPriceRows(variants, { productId, vendor: String(row.vendor), vendorSku: (row.vendor_sku as string | null) ?? null, importedAt });
    const vendorInsert = await db.from("product_vendor_prices").insert(lines);
    if (vendorInsert.error) warnings.push(`The captured costs couldn't be saved as vendor price lines: ${vendorInsert.error.message}`);

    await db.from("product_price_history").insert({
      product_id: productId,
      source: "import",
      old_values: {},
      new_values: { base_cost: row.base_cost, base_price: row.base_price, vendor_lines: lines.length },
      note: `Captured with the CTRL+P extension from ${row.vendor_product_url ?? "a vendor page"}`,
      changed_by: actorId,
    });
  }

  if (body.capture_id) {
    // Keep the audit trail: point the capture at what it became.
    const { data: cap } = await db.from("product_captures").select("draft").eq("id", body.capture_id).maybeSingle();
    if (cap) {
      const draft = ((cap as { draft: Record<string, unknown> | null }).draft ?? {}) as Record<string, unknown>;
      await db.from("product_captures").update({ draft: { ...draft, saved_product_id: productId } }).eq("id", body.capture_id);
    }
  }

  await db.from("activity_logs").insert({
    actor_id: actorId,
    action: "product_captured",
    entity_type: "product",
    entity_id: productId,
    details: { url: row.vendor_product_url, sku: finalSku, capture_id: body.capture_id ?? null, images: saved.imageUrls.length, cost_lines: variants.length, warnings },
  });

  return { product_id: productId, sku: finalSku, editor_path: `/admin/products/${productId}`, warnings };
}
