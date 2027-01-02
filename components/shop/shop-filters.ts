// Shop listing filters: pure helpers shared by the sidebar, the mobile drawer
// and the grid (components/shop/shop-page.tsx).
//
// Every filter lives in the URL so a filtered view can be linked and survives
// a reload: ?q=&type=design,quote&avail=in_stock&mat=vinyl&max=250&sort=price_asc&view=list&page=2
// The category is the route (/shop/category/<key>), not a query param.

import { activeSale } from "@/lib/pricing/product-price";
import { isQuoteOnly } from "@/lib/products/quote-only";
import { categoryLabel, inCategory, shopCategory, type CategoryFilter } from "@/components/shop/shop-categories";
import { featuredOrder, type RankableProduct } from "@/components/shop/shop-ranking";

export type ShopProduct = RankableProduct & {
  sku: string;
  slug: string;
  tagline: string | null;
  base_price: number | string | null;
  sale_price: number | string | null;
  sale_pct?: number | string | null;
  sale_starts_at?: string | null;
  sale_ends_at?: string | null;
  pricing_method?: string | null;
  materials?: unknown;
  customizer_enabled?: boolean | null;
  attributes?: unknown;
};

export const SORT_OPTIONS = [
  { value: "featured", label: "Featured" },
  { value: "price_asc", label: "Price: Low to High" },
  { value: "price_desc", label: "Price: High to Low" },
  { value: "name_asc", label: "Name A–Z" },
] as const;
export type SortKey = (typeof SORT_OPTIONS)[number]["value"];

export const VIEW_MODES = ["grid", "list", "table"] as const;
export type ViewMode = (typeof VIEW_MODES)[number];

export const AVAIL_OPTIONS = [
  { value: "in_stock", label: "In stock" },
  { value: "same_day", label: "Same-day pickup" },
  { value: "made_to_order", label: "Made to order" },
];

/** Priced from a size/material matrix: base_price is the "from" price (set by the 4over import). */
export function isConfigurable(product: Pick<ShopProduct, "pricing_method">) {
  return !!product.pricing_method && product.pricing_method !== "flat";
}

/** The flat price after any sale in force now (same rules as the product page and checkout). */
export function displayPrice(product: ShopProduct, now?: Date) {
  const base = Number(product.base_price || 0);
  const sale = activeSale(
    { id: product.id, pricing_method: null, markup_pct: null, rounding_rule: null, base_price: base, sale_price: product.sale_price ?? null, sale_pct: product.sale_pct ?? null, sale_starts_at: product.sale_starts_at ?? null, sale_ends_at: product.sale_ends_at ?? null },
    now,
  );
  if (!sale) return base;
  if (sale.kind === "pct") return Number((base * (1 - sale.pct / 100)).toFixed(2));
  return isConfigurable(product) ? base : sale.price;
}

/** "Product type" filters: how a product is bought, across every category. */
export const PRODUCT_TYPES: { value: string; label: string; test: (p: ShopProduct) => boolean }[] = [
  { value: "design", label: "Design it online", test: (p) => !!p.customizer_enabled },
  { value: "custom-size", label: "Custom sizes", test: (p) => p.pricing_method === "sq_in" },
  { value: "ready", label: "Priced online", test: (p) => !isQuoteOnly(p.attributes) },
  { value: "quote", label: "Custom quote", test: (p) => isQuoteOnly(p.attributes) },
  { value: "sale", label: "On sale", test: (p) => displayPrice(p) < Number(p.base_price ?? 0) },
  { value: "best", label: "Best sellers", test: (p) => !!p.featured },
];

// Physical material keywords — used to distinguish material types from quality tiers
const PHYSICAL_MATERIALS = new Set([
  "vinyl", "mesh", "fabric", "gatorboard", "coroplast",
  "aluminum", "acrylic", "wood", "foam", "canvas", "cardstock", "paper", "polyester",
]);

export function extractMaterials(product: Pick<ShopProduct, "materials">): string[] {
  const m = product.materials;
  if (!m) return [];
  let keys: string[] = [];
  if (typeof m === "string") {
    try {
      const parsed = JSON.parse(m);
      keys = Array.isArray(parsed) ? parsed.map(String) : Object.keys(parsed);
    } catch {
      keys = [m];
    }
  } else if (Array.isArray(m)) {
    keys = m.map((i) => (typeof i === "string" ? i : (i as Record<string, string>)?.name ?? "")).filter(Boolean);
  } else if (typeof m === "object") {
    keys = Object.keys(m as Record<string, unknown>);
  }
  return keys.map((k) => k.toLowerCase()).filter((k) => PHYSICAL_MATERIALS.has(k));
}

export type ShopFilters = {
  q: string;
  types: string[];
  avail: string[];
  materials: string[];
  maxPrice: number | null;
  sort: SortKey;
  view: ViewMode;
  page: number;
};

export const DEFAULT_FILTERS: ShopFilters = { q: "", types: [], avail: [], materials: [], maxPrice: null, sort: "featured", view: "grid", page: 1 };

type ParamSource = { get(key: string): string | null };

const list = (v: string | null) => [...new Set((v ?? "").split(",").map((s) => s.trim()).filter(Boolean))];

/** Read the filters from the URL (unknown values are dropped). */
export function parseShopFilters(params: ParamSource): ShopFilters {
  const sort = params.get("sort");
  const view = params.get("view");
  const max = Number(params.get("max"));
  const page = Math.floor(Number(params.get("page")));
  return {
    q: (params.get("q") ?? "").trim(),
    types: list(params.get("type")).filter((t) => PRODUCT_TYPES.some((o) => o.value === t)),
    avail: list(params.get("avail")).filter((a) => AVAIL_OPTIONS.some((o) => o.value === a)),
    materials: list(params.get("mat")).map((m) => m.toLowerCase()).filter((m) => PHYSICAL_MATERIALS.has(m)),
    maxPrice: params.get("max") !== null && Number.isFinite(max) && max >= 0 ? max : null,
    sort: SORT_OPTIONS.some((o) => o.value === sort) ? (sort as SortKey) : "featured",
    view: VIEW_MODES.includes(view as ViewMode) ? (view as ViewMode) : "grid",
    page: Number.isFinite(page) && page > 1 ? page : 1,
  };
}

/** The query string for a set of filters ("" when everything is default). No leading "?". */
export function shopFilterQuery(f: Partial<ShopFilters>): string {
  const sp = new URLSearchParams();
  if (f.q?.trim()) sp.set("q", f.q.trim());
  if (f.types?.length) sp.set("type", f.types.join(","));
  if (f.avail?.length) sp.set("avail", f.avail.join(","));
  if (f.materials?.length) sp.set("mat", f.materials.join(","));
  if (f.maxPrice !== null && f.maxPrice !== undefined) sp.set("max", String(f.maxPrice));
  if (f.sort && f.sort !== "featured") sp.set("sort", f.sort);
  if (f.view && f.view !== "grid") sp.set("view", f.view);
  if (f.page && f.page > 1) sp.set("page", String(f.page));
  return sp.toString();
}

/** How many filters (not counting sort, view and page) are on. */
export function activeFilterCount(f: ShopFilters): number {
  return (f.q ? 1 : 0) + f.types.length + f.avail.length + f.materials.length + (f.maxPrice !== null ? 1 : 0);
}

function matchesSearch(p: ShopProduct, q: string) {
  const needle = q.toLowerCase();
  return (
    p.name.toLowerCase().includes(needle) ||
    (p.tagline ?? "").toLowerCase().includes(needle) ||
    p.sku.toLowerCase().includes(needle) ||
    categoryLabel(shopCategory(p.category)).toLowerCase().includes(needle)
  );
}

/** Products in the category that pass every filter (unsorted). Types combine with OR, like the other checkbox groups. */
export function applyShopFilters<T extends ShopProduct>(products: T[], category: Pick<CategoryFilter, "categories">, f: ShopFilters): T[] {
  const types = PRODUCT_TYPES.filter((t) => f.types.includes(t.value));
  return products.filter((p) => {
    if (!inCategory(category, p.category)) return false;
    if (f.q && !matchesSearch(p, f.q)) return false;
    if (types.length && !types.some((t) => t.test(p))) return false;
    if (f.avail.length && !f.avail.includes(p.stock_status ?? "in_stock")) return false;
    if (f.maxPrice !== null && displayPrice(p) > f.maxPrice) return false;
    if (f.materials.length && !extractMaterials(p).some((m) => f.materials.includes(m))) return false;
    return true;
  });
}

export function sortProducts<T extends ShopProduct>(products: T[], sort: SortKey): T[] {
  // Featured: photos first, categories taking turns, accessories last (shop-ranking.ts).
  if (sort === "featured") return featuredOrder(products);
  const arr = [...products];
  if (sort === "price_asc") arr.sort((a, b) => displayPrice(a) - displayPrice(b));
  else if (sort === "price_desc") arr.sort((a, b) => displayPrice(b) - displayPrice(a));
  else if (sort === "name_asc") arr.sort((a, b) => a.name.localeCompare(b.name));
  return arr;
}

export type Facets = {
  types: { value: string; label: string; count: number }[];
  avail: { value: string; label: string; count: number }[];
  materials: { value: string; count: number }[];
  maxPrice: number;
};

/** Option counts for the sidebar, over the products in the current category. Empty type options are left out. */
export function shopFacets(products: ShopProduct[]): Facets {
  const materialCounts = new Map<string, number>();
  for (const p of products) for (const m of new Set(extractMaterials(p))) materialCounts.set(m, (materialCounts.get(m) ?? 0) + 1);
  const top = products.length ? Math.max(...products.map((p) => displayPrice(p))) : 0;
  return {
    types: PRODUCT_TYPES.map((t) => ({ value: t.value, label: t.label, count: products.filter(t.test).length })).filter((t) => t.count > 0),
    avail: AVAIL_OPTIONS.map((o) => ({ ...o, count: products.filter((p) => (p.stock_status ?? "in_stock") === o.value).length })),
    materials: [...materialCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([value, count]) => ({ value, count })),
    maxPrice: Math.max(100, Math.ceil(top / 100) * 100),
  };
}
