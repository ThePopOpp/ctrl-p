// Server-only: everything the homepage (/) shows, from the
// live catalog. Nothing here is invented: product names, photos and "from"
// prices are the shop's own (lib/products/slot-resolver), the price builder
// gets the same retail matrices the product pages use (never cost), Wall
// Studio designs and their per-sq-ft prices come from ws_products, the design
// templates and styles from the designer's library (as on /templates), the
// brand showcase photos from the database, and reviews are the
// shop's published ones. Any piece that fails to load comes back empty and its
// section hides or falls back, so the page still renders.

import { loadHomeCatalog, type HomeCategory, type HomeProduct } from "@/lib/home/home-catalog";
import { HOME_PICKS, buildLibraryPicks, loadHomeLibrary, type LibraryPicks } from "@/lib/design/library-gallery";
import type { GalleryShowcase } from "@/lib/design/templates-gallery";
import { normalizeSurfaces } from "@/lib/designer/designer-products";
import { garmentColors, type GarmentColor } from "@/lib/products/garment-colors";
import { loadRetailMatrix } from "@/lib/products/pricing-server";
import { adminDb } from "@/lib/products/queries";
import { loadPublicProductsById } from "@/lib/products/slot-resolver";
import type { RetailMatrix } from "@/lib/pricing/product-price";
import { loadBusinessReviews } from "@/lib/reviews/public";
import type { PublicReview } from "@/lib/reviews/review-input";
import { loadStudioCatalog } from "@/lib/wall-studio/server";
import { wallScene, type V2WallDesign } from "@/lib/home/wall-scene";

export { wallScene, type V2WallDesign };

export type V2Product = {
  slug: string;
  name: string;
  href: string;
  /** Opens the online designer on this product, when the product has a design surface. */
  designHref: string | null;
  image: string | null;
  /** Retail "from" unit price, or null when the product has none. */
  price: number | null;
};

export type V2Popular = HomeProduct & { designHref: string | null };

/** The catalog product a builder tab sells: "Add to cart" puts this product in the cart. */
export type V2BuilderProduct = { id: string; name: string; sku: string };

export type V2Builder = {
  tee: { slug: string; matrix: RetailMatrix; colors: GarmentColor[]; product: V2BuilderProduct | null } | null;
  sign: { slug: string; matrix: RetailMatrix; product: V2BuilderProduct | null } | null;
  banner: { slug: string; matrix: RetailMatrix; product: V2BuilderProduct | null } | null;
};

export type HomeV2Data = {
  categories: HomeCategory[];
  popular: V2Popular[];
  /** Products by slug: hero slides, occasions. */
  products: Record<string, V2Product>;
  builder: V2Builder;
  wall: V2WallDesign[];
  /** A few templates and styles from the designer's library, with SVG previews. */
  library: LibraryPicks;
  showcase: GalleryShowcase[];
  reviews: PublicReview[];
};

/** Hero slideshow, in order (the vehicle-wrap slide is a fixed service slide). */
export const HERO_SLUGS = ["yard-signs", "business-cards", "vinyl-banners", "custom-t-shirts"] as const;

/** "I'm getting ready for…" picks. Merchandising only: names/photos/prices are live. */
export const OCCASIONS: { key: string; label: string; slugs: string[]; cta: { label: string; href: string } }[] = [
  { key: "grand-opening", label: "A grand opening", slugs: ["event-tents", "flags", "vinyl-banners"], cta: { label: "Shop displays & tents", href: "/shop?category=displays" } },
  { key: "open-house", label: "An open house", slugs: ["real-estate-post-signs", "yard-signs", "business-cards"], cta: { label: "Shop signs", href: "/shop?category=signage" } },
  { key: "trade-show", label: "A trade show", slugs: ["step-repeat-banner", "freestanding-seg-displays", "tablecloths"], cta: { label: "Shop displays", href: "/shop?category=displays" } },
  { key: "new-crew", label: "A new crew", slugs: ["car-door-magnets", "custom-t-shirts", "custom-hats"], cta: { label: "Shop apparel & merch", href: "/shop?category=custom-merch" } },
  { key: "storefront", label: "A busy storefront", slugs: ["a-frame-signs", "perforated-window-film", "teardrop-flags"], cta: { label: "Shop window graphics", href: "/shop?category=window-graphics" } },
];

const BUILDER_SLUGS = { tee: "custom-t-shirts", sign: "yard-signs", banner: "vinyl-banners" } as const;

/** The Wall Art tile, which the shared homepage catalog doesn't carry. */
const WALL_ART_TILE = { key: "wall-art", title: "Wall Art", categories: ["wall-art", "canvas"], href: "/shop?category=wall-art", cover: ["wall-art", "canvas-prints"] };

const designerHref = (slug: string) => `/designer.html?product=${encodeURIComponent(slug)}`;

type Row = { id: string; slug: string; name: string | null; sku: string | null; category: string | null; status: string | null; designer_surfaces: unknown; attributes: unknown };

async function settle<T>(p: Promise<T>, fallback: T, label: string): Promise<T> {
  try {
    return await p;
  } catch (e) {
    console.error(`Home v2: ${label} failed to load:`, e instanceof Error ? e.message : e);
    return fallback;
  }
}

type BuilderProducts = Partial<Record<(typeof BUILDER_SLUGS)[keyof typeof BUILDER_SLUGS], V2BuilderProduct>>;

async function loadProducts(): Promise<{ products: Record<string, V2Product>; designable: Set<string>; wallArt: HomeCategory | null; teeColors: GarmentColor[]; builderProducts: BuilderProducts }> {
  const db = adminDb();
  const { data, error } = await db
    .from("products")
    .select("id, slug, name, sku, category, status, designer_surfaces, attributes")
    .eq("active", true)
    .is("deleted_at", null);
  if (error) throw new Error(error.message);
  const rows = ((data ?? []) as Row[]).filter((r) => !r.status || r.status === "active");
  const bySlug = new Map(rows.map((r) => [r.slug, r]));
  const designable = new Set(rows.filter((r) => normalizeSurfaces(r.designer_surfaces).length).map((r) => r.slug));

  const wanted = new Set<string>([...HERO_SLUGS, ...OCCASIONS.flatMap((o) => o.slugs), ...WALL_ART_TILE.cover]);
  const ids = [...wanted].map((s) => bySlug.get(s)?.id).filter((id): id is string => !!id);
  const cards = await loadPublicProductsById(ids, db);

  const products: Record<string, V2Product> = {};
  for (const slug of wanted) {
    const row = bySlug.get(slug);
    const card = row ? cards.get(row.id) : undefined;
    if (!row || !card) continue;
    products[slug] = {
      slug,
      name: card.title,
      href: `/shop/${slug}`,
      designHref: designable.has(slug) ? designerHref(slug) : null,
      image: card.featuredImage?.url ?? null,
      price: card.startingAtRetail ?? card.variants[0]?.unitRetail ?? null,
    };
  }

  const wallArtCount = rows.filter((r) => WALL_ART_TILE.categories.includes(r.category ?? "")).length;
  const wallArtCover = WALL_ART_TILE.cover.map((s) => products[s]).find((p) => p?.image);
  const wallArt: HomeCategory | null = wallArtCount
    ? { key: WALL_ART_TILE.key, title: WALL_ART_TILE.title, desc: `${wallArtCount} product${wallArtCount === 1 ? "" : "s"}`, href: WALL_ART_TILE.href, image: wallArtCover?.image ?? null, count: wallArtCount }
    : null;

  const teeColors = garmentColors(bySlug.get(BUILDER_SLUGS.tee)?.attributes);
  // Active products only (rows above), so a line added from the builder passes checkout.
  const builderProducts: BuilderProducts = {};
  for (const slug of Object.values(BUILDER_SLUGS)) {
    const row = bySlug.get(slug);
    if (row?.id) builderProducts[slug] = { id: row.id, name: row.name || slug, sku: row.sku || slug };
  }
  return { products, designable, wallArt, teeColors, builderProducts };
}

async function loadBuilder(teeColors: GarmentColor[], products: BuilderProducts): Promise<V2Builder> {
  const db = adminDb();
  const [tee, sign, banner] = await Promise.all(
    [BUILDER_SLUGS.tee, BUILDER_SLUGS.sign, BUILDER_SLUGS.banner].map((slug) => settle(loadRetailMatrix(db, slug), null, `${slug} pricing`)),
  );
  return {
    tee: tee && tee.lines.length ? { slug: BUILDER_SLUGS.tee, matrix: tee, colors: teeColors, product: products[BUILDER_SLUGS.tee] ?? null } : null,
    sign: sign && sign.lines.length ? { slug: BUILDER_SLUGS.sign, matrix: sign, product: products[BUILDER_SLUGS.sign] ?? null } : null,
    banner: banner && banner.lines.length ? { slug: BUILDER_SLUGS.banner, matrix: banner, product: products[BUILDER_SLUGS.banner] ?? null } : null,
  };
}

/** Three showcase photos of different kinds of product, branded ones first. */
function pickShowcase(items: GalleryShowcase[]): GalleryShowcase[] {
  const family = (slug: string) => slug.replace(/-standard-sizes$/, "").split("-").pop() ?? slug;
  const out: GalleryShowcase[] = [];
  for (const s of [...items].sort((a, b) => Number(!!b.brand_name) - Number(!!a.brand_name))) {
    if (out.some((o) => family(o.product_slug) === family(s.product_slug))) continue;
    out.push(s);
    if (out.length === 3) break;
  }
  return out;
}

export async function loadHomeV2(): Promise<HomeV2Data> {
  const [catalog, extra, studio, gallery, reviews] = await Promise.all([
    loadHomeCatalog(),
    settle(loadProducts(), { products: {}, designable: new Set<string>(), wallArt: null, teeColors: [], builderProducts: {} }, "products"),
    settle(loadStudioCatalog().then((c) => c.products), [], "Wall Studio"),
    settle(loadHomeLibrary(), { ...buildLibraryPicks(HOME_PICKS, []), showcase: [] }, "design library"),
    loadBusinessReviews(),
  ]);
  const builder = await settle(loadBuilder(extra.teeColors, extra.builderProducts), { tee: null, sign: null, banner: null }, "price builder");

  const wall = wallScene(studio);

  return {
    categories: extra.wallArt ? [...catalog.categories, extra.wallArt] : catalog.categories,
    popular: catalog.products.map((p) => ({ ...p, designHref: extra.designable.has(p.slug) ? designerHref(p.slug) : null })),
    products: extra.products,
    builder,
    wall,
    library: { cards: gallery.cards, fontUrls: gallery.fontUrls, counts: gallery.counts },
    showcase: pickShowcase(gallery.showcase),
    reviews,
  };
}
