// "Featured" order for the shop listing (components/shop/shop-page.tsx).
//
// Only a handful of products are flagged `featured`, and 150+ of the 220 active
// products (mostly the B2Sign import: hardware, booths, tent walls) have no
// photo yet. Sorting on `featured` alone left the old name order, so page 1
// was "10ft … (Hardware Only)" cards with no pictures. This ranks, in order:
//
//   1. featured products with a photo
//   2. other products with a photo
//   3. products without a photo
//   4. hardware, replacement parts and shop supplies without a photo
//
// Inside each band the categories take turns (round-robin in department
// order), so a page shows a mix of signs, banners, displays, flags … instead of
// twelve of one kind. Pure and deterministic: the same catalog always gives
// the same pages.

import { DEPARTMENTS, shopCategory } from "@/components/shop/shop-categories";

export type RankableProduct = {
  id: string;
  name: string;
  category: string;
  featured?: boolean | null;
  stock_status?: string | null;
  image_url?: string | null;
  photo_gallery?: unknown;
};

/** Accessories: useful, but they should not lead the catalog. */
const ACCESSORY_CATEGORIES = new Set(["hardware", "supplies"]);

/** Category → position, in department order (Signs, Banners, Displays …, Hardware last). */
const CATEGORY_ORDER = new Map<string, number>(
  DEPARTMENTS.flatMap((d) => d.categories).map((c, i) => [c, i] as const),
);

function urlOf(entry: unknown): string | null {
  if (typeof entry === "string") return entry.trim() || null;
  if (entry && typeof entry === "object") {
    const o = entry as Record<string, unknown>;
    const v = o.url ?? o.src;
    return typeof v === "string" && v.trim() ? v.trim() : null;
  }
  return null;
}

/** The card photo: the featured image, else the first gallery photo. */
export function productPhoto(p: Pick<RankableProduct, "image_url" | "photo_gallery">): string | null {
  const featured = urlOf(p.image_url);
  if (featured) return featured;
  const g = p.photo_gallery;
  if (!g) return null;
  if (typeof g === "string") return urlOf(g);
  if (Array.isArray(g)) {
    for (const entry of g) {
      const u = urlOf(entry);
      if (u) return u;
    }
    return null;
  }
  if (typeof g === "object") {
    const direct = urlOf(g);
    if (direct) return direct;
    for (const v of Object.values(g as Record<string, unknown>)) {
      const u = Array.isArray(v) ? urlOf(v[0]) : urlOf(v);
      if (u) return u;
    }
  }
  return null;
}

function band(p: RankableProduct): number {
  const photo = !!productPhoto(p);
  if (photo) return p.featured ? 0 : 1;
  return ACCESSORY_CATEGORIES.has(p.category) ? 3 : 2;
}

const categoryRank = (c: string) => CATEGORY_ORDER.get(c) ?? CATEGORY_ORDER.size;

/** Within one category: featured, in stock, then name. */
function withinCategory(a: RankableProduct, b: RankableProduct) {
  return (
    Number(!!b.featured) - Number(!!a.featured) ||
    Number(a.stock_status === "out_of_stock") - Number(b.stock_status === "out_of_stock") ||
    a.name.localeCompare(b.name)
  );
}

/** Round-robin across categories: one from each category, then the next round. */
function interleave(list: RankableProduct[]): RankableProduct[] {
  const byCategory = new Map<string, RankableProduct[]>();
  for (const p of list) {
    // Merged categories ("yard-signs" → "rigid-signs") take turns as one.
    const key = shopCategory(p.category);
    byCategory.set(key, [...(byCategory.get(key) ?? []), p]);
  }
  const queues = [...byCategory.entries()]
    .sort(([a], [b]) => categoryRank(a) - categoryRank(b) || a.localeCompare(b))
    .map(([, items]) => items.sort(withinCategory));
  const out: RankableProduct[] = [];
  for (let round = 0; out.length < list.length; round++) {
    for (const q of queues) if (round < q.length) out.push(q[round]);
  }
  return out;
}

/** The shop's "Featured" sort. Returns a new array; the input is not changed. */
export function featuredOrder<T extends RankableProduct>(products: T[]): T[] {
  const bands: T[][] = [[], [], [], []];
  for (const p of products) bands[band(p)].push(p);
  return bands.flatMap((b) => interleave(b) as T[]);
}
