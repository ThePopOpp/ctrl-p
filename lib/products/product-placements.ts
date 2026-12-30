// Placements that point at `products` (the one catalog) rather than product
// cards. Pure helpers: the public shape of a product as a placement renders it,
// placement validation for products, and row classification. No I/O, so the
// shop routes, the admin routes and the panel share them, and tests cover them.
//
// The public shape reuses PublicCard so <Slot>, <ProductCard> and the
// placement preview render products without change. It carries retail only:
// there is no cost, markup or vendor field on PublicCard, and
// PUBLIC_PRODUCT_COLUMNS never selects one.

import { activeSale, type PricingProduct } from "@/lib/pricing/product-price";
import type { DisplayMode, PlacementRow, PublicCard, PublicImage, PublicVariant, SlotRow } from "@/lib/products/types";

/** Customer-safe product columns. Never add base_cost, markup_pct, vendor*, meta or import_sources. */
export const PUBLIC_PRODUCT_COLUMNS =
  "id, slug, name, category, tagline, short_description, description, image_url, photo_gallery, specifications, base_price, sale_price, sale_pct, sale_starts_at, sale_ends_at, pricing_method, seo_title, seo_description, active, status, deleted_at";

/** Extra (staff-only, server-side) columns pricing needs to compute a retail "from" price. Never returned. */
export const PRODUCT_PRICING_COLUMNS = "id, pricing_method, markup_pct, rounding_rule, base_price, sale_price, sale_pct, sale_starts_at, sale_ends_at";

export type PublicProductRow = {
  id: string;
  slug: string | null;
  name: string;
  category: string | null;
  tagline: string | null;
  short_description: string | null;
  description: string | null;
  image_url: string | null;
  photo_gallery: unknown;
  specifications: unknown;
  base_price: number | string | null;
  sale_price: number | string | null;
  sale_pct: number | string | null;
  sale_starts_at: string | null;
  sale_ends_at: string | null;
  pricing_method: string | null;
  seo_title: string | null;
  seo_description: string | null;
  active: boolean | null;
  status: string | null;
  deleted_at: string | null;
};

export type ProductPlacementRow = Omit<PlacementRow, "card_id"> & { card_id: string | null; product_id?: string | null };

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const cents = (n: number) => Math.round(n * 100) / 100;

/** Live on the storefront: the same rule as the public catalog (/api/products). */
export function isProductLive(product: Pick<PublicProductRow, "active" | "deleted_at">): boolean {
  return Boolean(product.active) && !product.deleted_at;
}

/** Image URLs: image_url first, then photo_gallery (strings or {url|src}), deduped. */
export function productImageUrls(product: Pick<PublicProductRow, "image_url" | "photo_gallery">): string[] {
  const out: string[] = [];
  const add = (v: unknown) => {
    const url = typeof v === "string" ? v : v && typeof v === "object" ? ((v as { url?: unknown; src?: unknown }).url ?? (v as { src?: unknown }).src) : null;
    if (typeof url === "string" && url.trim() && !out.includes(url.trim())) out.push(url.trim());
  };
  add(product.image_url);
  if (Array.isArray(product.photo_gallery)) product.photo_gallery.forEach(add);
  return out;
}

/** specifications ([{label,value}] or {label: value}) as a flat spec table. */
export function productSpecTable(specifications: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (Array.isArray(specifications)) {
    for (const s of specifications) {
      if (s && typeof s === "object") {
        const { label, value } = s as { label?: unknown; value?: unknown };
        if (typeof label === "string" && label.trim() && value !== null && value !== undefined && String(value).trim()) out[label.trim()] = String(value).trim();
      }
    }
  } else if (specifications && typeof specifications === "object") {
    for (const [k, v] of Object.entries(specifications as Record<string, unknown>)) {
      if (k.trim() && v !== null && v !== undefined && String(v).trim()) out[k.trim()] = String(v).trim();
    }
  }
  return out;
}

/** The flat retail price with any sale in force, or null. */
export function productFlatRetail(product: Pick<PublicProductRow, "id" | "base_price" | "sale_price" | "sale_pct" | "sale_starts_at" | "sale_ends_at" | "pricing_method">, now = new Date()): number | null {
  const base = num(product.base_price);
  if (base === null || base <= 0) return null;
  const sale = activeSale(product as PricingProduct, now);
  if (!sale) return cents(base);
  if (sale.kind === "price") return cents(Math.min(base, sale.price));
  return cents(base * (1 - sale.pct / 100));
}

/**
 * A product in the PublicCard shape. `fromPrice` is the server-computed retail
 * "from" price for matrix-priced products (sq_in / fixed / run_size); flat
 * products price from base_price and any live sale.
 */
export function publicCardFromProduct(
  product: PublicProductRow,
  opts: { fromPrice?: number | null; categoryName?: string | null; now?: Date } = {},
): PublicCard {
  const flat = !product.pricing_method || product.pricing_method === "flat";
  const price = flat ? productFlatRetail(product, opts.now) : (opts.fromPrice ?? productFlatRetail(product, opts.now));

  const images: PublicImage[] = productImageUrls(product).map((url, i) => ({
    id: `${product.id}:img:${i}`,
    url,
    caption: null,
    alt: product.name,
    isPrimary: i === 0,
  }));

  const variants: PublicVariant[] =
    price !== null
      ? [{ id: `${product.id}:default`, label: null, quantity: 1, spec: {}, unitRetail: price, extendedRetail: price, isDefault: true }]
      : [];

  const category = product.category
    ? { id: product.category, slug: product.category, name: opts.categoryName ?? titleCase(product.category) }
    : null;

  return {
    id: product.id,
    title: product.name,
    subtitle: product.tagline ?? product.short_description ?? null,
    slug: product.slug,
    description: product.short_description ?? product.description ?? null,
    specTable: productSpecTable(product.specifications),
    priceUnit: "each",
    leadTimeDays: null,
    category,
    images,
    featuredImage: images[0] ?? null,
    variants,
    startingAtRetail: price,
    seoTitle: product.seo_title,
    seoDescription: product.seo_description,
  };
}

function titleCase(slug: string): string {
  return slug.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Which catalog a placement row points at. */
export function placementTarget(row: { card_id?: string | null; product_id?: string | null }): { kind: "product" | "card"; id: string } | null {
  if (row.product_id) return { kind: "product", id: row.product_id };
  if (row.card_id) return { kind: "card", id: row.card_id };
  return null;
}

export type PlacementBlocker = { code: string; message: string };

/** Can this product go into this slot? Mirrors validateAudienceStatus for cards. */
export function productPlacementBlocker(slot: Pick<SlotRow, "label" | "audience" | "is_active">, product: Pick<PublicProductRow, "active" | "deleted_at" | "status">): PlacementBlocker | null {
  if (!slot.is_active) return { code: "slot_inactive", message: `${slot.label} is switched off.` };
  if (product.deleted_at) return { code: "product_deleted", message: "This product is deleted." };
  if (slot.audience === "staff") return null;
  if (!product.active) {
    return {
      code: "product_not_live",
      message: `${slot.label} is a ${slot.audience} surface, so the product must be active (live in the shop) first. It is ${product.status ?? "inactive"}.`,
    };
  }
  return null;
}

/** Fields a product placement may change. Image/variant overrides point at card tables, so they're not offered. */
export const PRODUCT_PLACEMENT_FIELDS = [
  "title_override",
  "subtitle_override",
  "cta_label",
  "cta_href",
  "badge_text",
  "starts_at",
  "ends_at",
  "is_active",
  "sort_order",
  "display_mode",
] as const;

export type ProductPlacementPatch = Partial<{
  title_override: string | null;
  subtitle_override: string | null;
  cta_label: string | null;
  cta_href: string | null;
  badge_text: string | null;
  starts_at: string | null;
  ends_at: string | null;
  is_active: boolean;
  sort_order: number;
  display_mode: DisplayMode;
}>;

/** Keep only the allowed fields, normalising blanks to null. Returns an error for a bad schedule or link. */
export function cleanPlacementPatch(body: Record<string, unknown>): { patch: ProductPlacementPatch } | { error: string } {
  const patch: Record<string, unknown> = {};
  for (const field of PRODUCT_PLACEMENT_FIELDS) {
    if (body[field] === undefined) continue;
    const v = body[field];
    if (field === "is_active") patch[field] = Boolean(v);
    else if (field === "sort_order") {
      const n = num(v);
      if (n === null) return { error: "sort_order must be a number." };
      patch[field] = Math.round(n);
    } else if (field === "starts_at" || field === "ends_at") {
      if (v === null || v === "") patch[field] = null;
      else {
        const t = new Date(String(v));
        if (Number.isNaN(t.getTime())) return { error: `${field === "starts_at" ? "Start" : "End"} date isn't a valid date.` };
        patch[field] = t.toISOString();
      }
    } else {
      const s = typeof v === "string" ? v.trim() : v === null ? "" : String(v);
      patch[field] = s ? s.slice(0, 300) : null;
    }
  }
  const href = patch.cta_href as string | null | undefined;
  if (href && !/^(\/|https?:\/\/)/i.test(href)) return { error: "The link must start with / or https://." };
  if (patch.starts_at && patch.ends_at && String(patch.ends_at) <= String(patch.starts_at)) {
    return { error: "The end of the schedule window must come after its start." };
  }
  return { patch: patch as ProductPlacementPatch };
}

/** Postgres/PostgREST errors meaning card_placements.product_id doesn't exist yet (migration not applied). */
export function isMissingProductIdColumn(error: { message?: string; code?: string } | null | undefined): boolean {
  if (!error) return false;
  const msg = error.message ?? "";
  return (error.code === "42703" || error.code === "PGRST204" || /column/i.test(msg)) && /product_id/i.test(msg);
}

export const PLACEMENTS_MIGRATION_PENDING =
  "Product placements need the 20261230000003_placements_products migration. Apply it, then try again.";
