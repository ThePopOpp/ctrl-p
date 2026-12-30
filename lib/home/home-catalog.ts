// Server-only: the homepage's "Shop by category" tiles and "Popular products"
// cards, from the live catalog. Images are each product's own photo (products
// image_url / photo_gallery), prices the same retail "from" prices the shop
// shows (lib/products/slot-resolver), and counts are real.
//
// Staff steer it from the admin: mark products Featured to put them first in
// Popular products, and change a product's photo to change its tile. Any
// failure (no env, network) returns empty lists and the homepage falls back
// to its built-in icons.

import { adminDb } from "@/lib/products/queries";
import { loadPublicProductsById } from "@/lib/products/slot-resolver";
import type { PublicCard } from "@/lib/products/types";

export type HomeCategory = {
  key: string;
  title: string;
  desc: string;
  href: string;
  image: string | null;
  count: number;
};

export type HomeProduct = {
  slug: string;
  name: string;
  category: string;
  href: string;
  image: string | null;
  price: string | null;
  filter: string;
  badge: "New" | "Featured" | null;
};

/** Tiles, in order. `cover`: the product whose photo the tile uses (first that's live). */
const TILES: { key: string; title: string; categories: string[]; detail: string; href: string; cover: string[] }[] = [
  { key: "signs", title: "Signs", categories: ["rigid-signs", "signage", "real-estate", "yard-signs"], detail: "Acrylic · Aluminum · Coroplast", href: "/shop?category=signage", cover: ["a-frame-signs", "yard-signs", "aluminum-composite-signs"] },
  { key: "banners", title: "Banners", categories: ["banners", "banner-stands"], detail: "Vinyl · Mesh · Fabric · Retractable", href: "/shop?category=banners", cover: ["vinyl-banners", "mesh-banners", "13oz-banners"] },
  { key: "cards", title: "Business Cards", categories: ["print"], detail: "Standard · Die-cut · Ultra thick", href: "/shop?category=print", cover: ["business-cards", "die-cut-business-cards"] },
  { key: "flags", title: "Flags", categories: ["flags"], detail: "Feather · Teardrop", href: "/shop?category=flags", cover: ["flags", "teardrop-flags"] },
  { key: "displays", title: "Displays & Tents", categories: ["displays", "tents", "table-covers"], detail: "Event tents · Tabletop · Fabric", href: "/shop?category=displays", cover: ["retractable-banner-stands", "event-tents", "tension-fabric-display"] },
  { key: "apparel", title: "Apparel & Merch", categories: ["custom-merch"], detail: "T-shirts · Hats · Bottles", href: "/shop?category=custom-merch", cover: ["custom-t-shirts", "custom-hats", "tundra-bike-bottle"] },
  { key: "windows", title: "Window Graphics", categories: ["window-graphics"], detail: "Perforated · Cling · Opaque", href: "/shop?category=window-graphics", cover: ["perforated-window-film", "clear-window-clings", "opaque-window-graphics"] },
];

/** Popular products when nothing is marked Featured, with their filter tab. */
const DEFAULT_POPULAR: { slug: string; filter: string }[] = [
  { slug: "yard-signs", filter: "Signs" },
  { slug: "a-frame-signs", filter: "Signs" },
  { slug: "vinyl-banners", filter: "Banners" },
  { slug: "retractable-banner-stands", filter: "Banners" },
  { slug: "business-cards", filter: "Cards" },
  { slug: "die-cut-business-cards", filter: "Cards" },
  { slug: "custom-t-shirts", filter: "Apparel" },
  { slug: "custom-hats", filter: "Apparel" },
];

const FILTER_BY_CATEGORY: Record<string, string> = {
  "rigid-signs": "Signs", signage: "Signs", "real-estate": "Signs", "yard-signs": "Signs",
  banners: "Banners", "banner-stands": "Banners", displays: "Banners", flags: "Banners",
  print: "Cards", "custom-merch": "Apparel",
};

const NEW_DAYS = 30;
const money = (n: number) => `$${n.toFixed(2).replace(/\.00$/, "")}`;

type Row = { id: string; slug: string; category: string | null; featured: boolean | null; created_at: string | null; status: string | null };

export async function loadHomeCatalog(): Promise<{ categories: HomeCategory[]; products: HomeProduct[] }> {
  try {
    const db = adminDb();
    const { data, error } = await db
      .from("products")
      .select("id, slug, category, featured, created_at, status")
      .eq("active", true)
      .is("deleted_at", null);
    if (error) throw new Error(error.message);
    const rows = ((data ?? []) as Row[]).filter((r) => !r.status || r.status === "active");
    const bySlug = new Map(rows.map((r) => [r.slug, r]));

    const featured = rows.filter((r) => r.featured).slice(0, 8);
    const popular = featured.length
      ? featured.map((r) => ({ row: r, filter: FILTER_BY_CATEGORY[r.category ?? ""] ?? "More" }))
      : DEFAULT_POPULAR.map((p) => ({ row: bySlug.get(p.slug), filter: p.filter })).filter((p): p is { row: Row; filter: string } => !!p.row);

    const coverRows = TILES.map((t) => t.cover.map((s) => bySlug.get(s)).find(Boolean) ?? rows.find((r) => t.categories.includes(r.category ?? "")));
    const cards = await loadPublicProductsById([...coverRows.filter((r): r is Row => !!r).map((r) => r.id), ...popular.map((p) => p.row.id)], db);
    const image = (c: PublicCard | undefined) => c?.featuredImage?.url ?? null;

    const categories: HomeCategory[] = TILES.map((t, i) => {
      const count = rows.filter((r) => t.categories.includes(r.category ?? "")).length;
      return {
        key: t.key,
        title: t.title,
        desc: count ? `${count} product${count === 1 ? "" : "s"} · ${t.detail}` : t.detail,
        href: t.href,
        image: image(coverRows[i] ? cards.get(coverRows[i]!.id) : undefined),
        count,
      };
    }).filter((c) => c.count > 0);

    const now = Date.now();
    const products: HomeProduct[] = popular.flatMap(({ row, filter }) => {
      const card = cards.get(row.id);
      if (!card) return [];
      const price = card.variants[0]?.unitRetail ?? null;
      const isNew = row.created_at ? now - new Date(row.created_at).getTime() < NEW_DAYS * 86_400_000 : false;
      return [{
        slug: card.slug ?? row.slug,
        name: card.title,
        category: card.category?.name ?? "",
        href: `/shop/${card.slug ?? row.slug}`,
        image: image(card),
        price: price !== null ? `From ${money(price)}` : null,
        filter,
        badge: row.featured && featured.length ? "Featured" : isNew ? "New" : null,
      }];
    });

    return { categories, products };
  } catch (e) {
    console.error("Homepage catalog failed to load:", e instanceof Error ? e.message : e);
    return { categories: [], products: [] };
  }
}
