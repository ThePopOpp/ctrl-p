// Server side of the site search: the live catalog in a light, retail-safe
// shape, cached in memory for a minute, and the ranking over it.

import { createClient } from "@supabase/supabase-js";

import {
  ACCESSORY_CATEGORIES,
  categoryLabel,
  matchPages,
  rankProduct,
  searchTab,
  searchWords,
  tabForCategory,
  type ProductHit,
  type SearchTabId,
  type SitePage,
} from "@/lib/site-search";

export type CatalogRow = {
  slug: string;
  name: string;
  category: string | null;
  tagline: string | null;
  short_description: string | null;
  image_url: string | null;
  photo_gallery: unknown;
  featured: boolean | null;
};

/** Public columns only. Never add cost, markup or vendor fields here. */
export const SEARCH_COLUMNS = "slug, name, category, tagline, short_description, image_url, photo_gallery, featured";

const TTL_MS = 60_000;
let cache: { at: number; rows: CatalogRow[] } | null = null;

export async function loadSearchCatalog(now = Date.now()): Promise<CatalogRow[]> {
  if (cache && now - cache.at < TTL_MS) return cache.rows;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase is not configured.");
  const db = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data, error } = await db
    .from("products")
    .select(SEARCH_COLUMNS)
    .eq("active", true)
    .is("deleted_at", null)
    .not("slug", "is", null)
    .order("featured", { ascending: false })
    .order("name", { ascending: true })
    .limit(2000);
  if (error) throw new Error(error.message);
  cache = { at: now, rows: (data ?? []) as CatalogRow[] };
  return cache.rows;
}

function firstImage(row: CatalogRow): string | null {
  if (row.image_url) return row.image_url;
  if (Array.isArray(row.photo_gallery)) {
    const first = row.photo_gallery[0] as unknown;
    if (typeof first === "string") return first;
    if (first && typeof first === "object" && typeof (first as { url?: unknown }).url === "string") return (first as { url: string }).url;
  }
  return null;
}

export function toHit(row: CatalogRow): ProductHit {
  return { slug: row.slug, name: row.name, category: row.category, tagline: row.tagline, image: firstImage(row) };
}

export type CategoryCount = { slug: string; label: string; count: number; tab: SearchTabId };

export type SearchResult = {
  products: ProductHit[];
  /** How many products matched (before the limit). */
  total: number;
  /** Categories in this tab with their product counts (matching ones when a query is given). */
  categories: CategoryCount[];
  pages: SitePage[];
};

export function searchCatalog(rows: CatalogRow[], query: string, tabId: SearchTabId, limit = 8): SearchResult {
  const tab = searchTab(tabId);
  const words = searchWords(query);
  const inTab = tab.id === "help" ? [] : tab.categories.length ? rows.filter((row) => tab.categories.includes(row.category ?? "")) : rows;

  const ranked = words.length
    ? inTab
        .map((row, index) => ({ row, index, score: rankProduct(row, words) }))
        .filter((hit) => hit.score > 0)
        .sort((a, b) => b.score - a.score || a.index - b.index)
        .map((hit) => hit.row)
    : inTab;

  const counts = new Map<string, number>();
  for (const row of ranked) if (row.category) counts.set(row.category, (counts.get(row.category) ?? 0) + 1);
  const categories = [...counts.entries()]
    .map(([slug, count]) => ({ slug, label: categoryLabel(slug), count, tab: tabForCategory(slug) }))
    // Accessory categories (hardware, supplies) after the products they go with.
    .sort((a, b) => Number(ACCESSORY_CATEGORIES.has(a.slug)) - Number(ACCESSORY_CATEGORIES.has(b.slug)) || b.count - a.count || a.label.localeCompare(b.label));

  return {
    products: words.length ? ranked.slice(0, limit).map(toHit) : [],
    total: words.length ? ranked.length : 0,
    categories,
    pages: matchPages(query, tab.id),
  };
}

/** Test hook. */
export function clearSearchCache() {
  cache = null;
}

/**
 * Products worth showing the AI for a free-form question: any word may match
 * (a question rarely names a product exactly). Best first.
 */
export function relatedProducts(rows: CatalogRow[], question: string, limit = 15): CatalogRow[] {
  const words = searchWords(question, 10);
  if (!words.length) return rows.filter((row) => row.featured).slice(0, limit);
  return rows
    .map((row, index) => ({ row, index, score: words.reduce((sum, word) => sum + rankProduct(row, [word]), 0) }))
    .filter((hit) => hit.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, limit)
    .map((hit) => hit.row);
}
