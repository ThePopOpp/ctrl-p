// Server-only: resolve a storefront slot whose placements may point at
// products (card_placements.product_id) or legacy product cards (card_id).
//
// Backward compatible: until 20261230000003_placements_products is applied
// there is no product_id column, every row is a card placement, and this hands
// straight to the original resolveSlotForRender. Afterwards, products are read
// with the service role and shaped by publicCardFromProduct, which only ever
// carries retail. Cards still resolve through the publishable-key client, so
// card RLS and column grants keep applying to them.

import type { SupabaseClient } from "@supabase/supabase-js";

import { fromPrice, type PricingProduct } from "@/lib/pricing/product-price";
import { loadPricing } from "@/lib/products/pricing-server";
import {
  PRODUCT_PRICING_COLUMNS,
  PUBLIC_PRODUCT_COLUMNS,
  isProductLive,
  placementTarget,
  publicCardFromProduct,
  type ProductPlacementRow,
  type PublicProductRow,
} from "@/lib/products/product-placements";
import { adminDb, loadPublicCardBySlug, loadSlotByKey, publicDb, resolveSlotForRender } from "@/lib/products/queries";
import { resolvePlacement } from "@/lib/products/shape";
import type { PlacementRow, PublicCard, ResolvedPlacement } from "@/lib/products/types";

/** Public products by id, in PublicCard shape, with a retail "from" price. Inactive/deleted are dropped. */
export async function loadPublicProductsById(
  ids: string[],
  db: SupabaseClient = adminDb(),
  opts: { includeInactive?: boolean } = {},
): Promise<Map<string, PublicCard>> {
  const out = new Map<string, PublicCard>();
  const unique = [...new Set(ids)].filter(Boolean);
  if (!unique.length) return out;

  const [{ data, error }, cats] = await Promise.all([
    db.from("products").select(PUBLIC_PRODUCT_COLUMNS).in("id", unique),
    db.from("product_categories").select("slug, name"),
  ]);
  if (error) throw new Error(error.message);
  // includeInactive is for the staff preview only; the storefront never passes it.
  const rows = ((data ?? []) as unknown as PublicProductRow[]).filter((r) => opts.includeInactive || isProductLive(r));
  const categoryNames = new Map(((cats.data ?? []) as Array<{ slug: string; name: string }>).map((c) => [c.slug, c.name]));

  // Matrix-priced products need their vendor lines turned into a retail "from"
  // price. Cost stays server-side: only the computed number leaves here.
  const matrixIds = rows.filter((r) => r.pricing_method && r.pricing_method !== "flat").map((r) => r.id);
  const fromPrices = new Map<string, number | null>();
  if (matrixIds.length) {
    try {
      const { data: pricingRows } = await db.from("products").select(PRODUCT_PRICING_COLUMNS).in("id", matrixIds);
      const pricing = await loadPricing(db, (pricingRows ?? []) as unknown as PricingProduct[]);
      for (const [id, m] of pricing) fromPrices.set(id, fromPrice(m.retail));
    } catch {
      // No vendor lines (or table) yet: fall back to base_price.
    }
  }

  for (const row of rows) {
    out.set(row.id, publicCardFromProduct(row, { fromPrice: fromPrices.get(row.id) ?? null, categoryName: row.category ? categoryNames.get(row.category) ?? null : null }));
  }
  return out;
}

/** One public product by slug in PublicCard shape, or null. */
export async function loadPublicProductBySlug(slug: string, db: SupabaseClient = adminDb()): Promise<PublicCard | null> {
  const { data, error } = await db.from("products").select("id").eq("slug", slug).eq("active", true).is("deleted_at", null).maybeSingle();
  if (error || !data) return null;
  const id = (data as { id: string }).id;
  return (await loadPublicProductsById([id], db)).get(id) ?? null;
}

/**
 * Resolve a public slot: active placements inside their window, whose product
 * is live or whose card is published, overrides applied, in sort order, capped
 * at the slot's max_items. Empty slots come back empty.
 */
export async function resolveSlotPlacements(slotKey: string, contextId?: string | null): Promise<ResolvedPlacement[]> {
  let admin: SupabaseClient;
  try {
    admin = adminDb();
  } catch {
    // No service role configured: the card-only public path still works.
    return resolveSlotForRender(slotKey, contextId ?? null, publicDb());
  }

  const slot = await loadSlotByKey(admin, slotKey);
  if (!slot || !slot.is_active || slot.audience !== "public") return [];

  let query = admin.from("card_placements").select("*").eq("slot_id", slot.id).eq("is_active", true).order("sort_order");
  query = contextId ? query.eq("context_id", contextId) : query.is("context_id", null);
  const { data, error } = await query;
  if (error) throw new Error(error.message);

  const rows = (data ?? []) as ProductPlacementRow[];
  // Before the migration (or with only card rows) the original path is exact.
  if (!rows.some((r) => r.product_id)) return resolveSlotForRender(slotKey, contextId ?? null, publicDb());

  const nowIso = new Date().toISOString();
  const live = rows.filter((p) => (!p.starts_at || p.starts_at <= nowIso) && (!p.ends_at || p.ends_at > nowIso));

  const productIds = live.map((r) => placementTarget(r)).filter((t) => t?.kind === "product").map((t) => t!.id);
  const cardIds = live.map((r) => placementTarget(r)).filter((t) => t?.kind === "card").map((t) => t!.id);

  const [products, cards] = await Promise.all([loadPublicProductsById(productIds, admin), loadPublishedCards(admin, cardIds)]);

  const resolved: ResolvedPlacement[] = [];
  for (const row of live) {
    const target = placementTarget(row);
    const card = target ? (target.kind === "product" ? products.get(target.id) : cards.get(target.id)) : undefined;
    if (!card) continue;
    resolved.push(resolvePlacement(asPlacementRow(row), card));
  }
  return resolved.sort((a, b) => a.sortOrder - b.sortOrder).slice(0, slot.max_items);
}

/** Published legacy cards through the publishable-key client (RLS + column grants apply). */
async function loadPublishedCards(admin: SupabaseClient, ids: string[]): Promise<Map<string, PublicCard>> {
  const out = new Map<string, PublicCard>();
  if (!ids.length) return out;
  const { data } = await admin.from("product_cards").select("id, slug").in("id", ids).eq("status", "published");
  let pub: SupabaseClient;
  try {
    pub = publicDb();
  } catch {
    return out;
  }
  for (const row of (data ?? []) as Array<{ id: string; slug: string | null }>) {
    if (!row.slug) continue;
    const card = await loadPublicCardBySlug(pub, row.slug).catch(() => null);
    if (card) out.set(row.id, card);
  }
  return out;
}

function asPlacementRow(row: ProductPlacementRow): PlacementRow {
  // Product placements never carry card-table overrides.
  return row.product_id ? { ...row, card_id: row.card_id ?? row.product_id, image_override_id: null, variant_id: null } : (row as PlacementRow);
}

/** Live products for the public list, in PublicCard shape, in catalog order. */
export async function loadPublicProducts(filters: { categorySlug?: string; search?: string; limit?: number; offset?: number } = {}): Promise<PublicCard[]> {
  const db = adminDb();
  const limit = Math.min(100, Math.max(1, Math.round(filters.limit ?? 48) || 48));
  const offset = Math.max(0, Math.round(filters.offset ?? 0) || 0);

  let query = db
    .from("products")
    .select("id")
    .eq("active", true)
    .is("deleted_at", null)
    .order("featured", { ascending: false })
    .order("name", { ascending: true })
    .range(offset, offset + limit - 1);
  if (filters.categorySlug) query = query.eq("category", filters.categorySlug);
  const term = filters.search?.trim().replace(/[%_,()]/g, " ").trim();
  if (term) query = query.ilike("name", `%${term}%`);

  const { data, error } = await query;
  if (error) throw new Error(error.message);
  const ids = ((data ?? []) as Array<{ id: string }>).map((r) => r.id);
  const byId = await loadPublicProductsById(ids, db);
  return ids.map((id) => byId.get(id)).filter((p): p is PublicCard => Boolean(p));
}
