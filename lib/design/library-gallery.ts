// Server-only: the /templates page. Every design in the designer's Templates and
// Styles libraries (public/designer/library/*.json), drawn as an SVG preview and
// linked to a fitting product in the designer, plus the showcase photo strip.

import stylesLibrary from "../../public/designer/library/styles.json";
import templatesLibrary from "../../public/designer/library/templates.json";
import { productKind } from "@/lib/ai/design-prompts";
import { normalizeSurfaces } from "@/lib/designer/designer-products";
import { designPreviewSvg, previewFontUrls, type PreviewDesign } from "@/lib/designer/design-preview";
import { foldSearch } from "@/lib/design/library-search";
import { galleryDb, loadGalleryProducts, loadShowcaseStrip, type GalleryProduct, type GalleryShowcase } from "@/lib/design/templates-gallery";

export type LibraryKind = "templates" | "styles";
export type LibraryDesign = PreviewDesign & { id: string; category: string; tags?: string[] };
type Library = { categories: { id: string; name: string }[]; designs: LibraryDesign[] };

export type LibraryCard = { id: string; kind: LibraryKind; name: string; category: string; categoryName: string; tags: string[]; ar: number; bg: string | null; svg: string; href: string; search: string };
export type LibraryCategory = { id: string; name: string; count: number };
export type LibraryGallery = {
  cards: LibraryCard[];
  categories: Record<LibraryKind, LibraryCategory[]>;
  fontUrls: string[];
  showcase: GalleryShowcase[];
};

const LIBRARIES: Record<LibraryKind, Library> = {
  templates: templatesLibrary as unknown as Library,
  styles: stylesLibrary as unknown as Library,
};

/** Product kinds a design suits, best first: by its shape, and business cards by category. */
export function designKinds(kind: LibraryKind, d: Pick<LibraryDesign, "ar" | "category">): string[] {
  if (kind === "styles") return d.ar >= 2 ? ["hat", "apparel"] : ["apparel", "hat"];
  if (d.category === "business-cards") return ["card", "sign"];
  if (d.ar >= 1.9) return ["banner", "sign"];
  if (d.ar >= 1.6 && d.ar < 1.9) return ["card", "sign"];
  if (d.ar < 0.9) return ["poster", "sign"];
  return ["sign"];
}

type Candidate = { slug: string; kind: string; ar: number; featured: boolean; name: string };

export function designerCandidates(products: GalleryProduct[]): Candidate[] {
  const out: Candidate[] = [];
  for (const p of products) {
    const surface = normalizeSurfaces(p.designer_surfaces)[0];
    const kind = surface ? productKind({ category: p.category, productName: p.name }) : null;
    if (surface && kind) out.push({ slug: p.slug, kind, ar: surface.width / surface.height, featured: !!p.featured, name: p.name });
  }
  return out;
}

// The everyday product of each kind, so a design opens on a yard sign rather than a bollard sign.
export const PREFERRED_PRODUCTS: Record<string, string[]> = {
  sign: ["yard-signs", "rigid-signs", "aluminum-sign", "real-estate-post-signs", "foam-board-signs"],
  banner: ["15oz-blockout-banners", "vinyl-banners", "banners"],
  poster: ["photo-gloss-posters", "blockout-posters"],
  card: ["business-cards"],
  apparel: ["custom-t-shirts"],
  hat: ["custom-hats"],
};

/**
 * The product a design opens on: the first suitable kind we sell (its everyday
 * products if we have them), then the closest shape (featured, then name, on ties).
 */
export function pickProduct(kinds: string[], ar: number, candidates: Candidate[]): string | null {
  // Shapes within ~5% count as a tie, settled by the preferred order, then featured, then name.
  const score = (c: Candidate) => Math.round(Math.abs(Math.log(c.ar / ar)) * 20);
  const rank = (c: Candidate) => {
    const i = PREFERRED_PRODUCTS[c.kind]?.indexOf(c.slug) ?? -1;
    return i < 0 ? 99 : i;
  };
  const better = (a: Candidate, b: Candidate) => score(a) - score(b) || rank(a) - rank(b) || Number(b.featured) - Number(a.featured) || a.name.localeCompare(b.name);
  for (const kind of kinds) {
    const list = candidates.filter((c) => c.kind === kind);
    const preferred = list.filter((c) => rank(c) < 99);
    if (list.length) return (preferred.length ? preferred : list).sort(better)[0].slug;
  }
  return candidates.length ? [...candidates].sort(better)[0].slug : null;
}

/** Lowercase words a card is found by (matched by the page's filter as substrings). */
export function searchText(parts: string[]): string {
  return foldSearch(parts.join(" "));
}

export function designerHref(kind: LibraryKind, id: string, productSlug: string | null): string {
  const params = new URLSearchParams();
  if (productSlug) params.set("product", productSlug);
  params.set(kind === "templates" ? "template" : "style", id);
  return `/designer.html?${params.toString()}`;
}

type Candidates = ReturnType<typeof designerCandidates>;

function libraryCard(kind: LibraryKind, d: LibraryDesign, candidates: Candidates): LibraryCard {
  const categoryName = LIBRARIES[kind].categories.find((c) => c.id === d.category)?.name ?? d.category;
  return {
    id: d.id,
    kind,
    name: d.name,
    category: d.category,
    categoryName,
    tags: d.tags ?? [],
    ar: d.ar,
    bg: d.bg ?? null,
    svg: designPreviewSvg(d, `${kind[0]}-${d.id}`),
    href: designerHref(kind, d.id, pickProduct(designKinds(kind, d), d.ar, candidates)),
    search: searchText([d.name, categoryName, ...(d.tags ?? [])]),
  };
}

/** Cards and filters for /templates. Products come from the database; designs from the bundled library files. */
export function buildLibraryGallery(products: GalleryProduct[]): Omit<LibraryGallery, "showcase"> {
  const candidates = designerCandidates(products);
  const cards: LibraryCard[] = [];
  const categories = {} as Record<LibraryKind, LibraryCategory[]>;
  for (const kind of ["templates", "styles"] as LibraryKind[]) {
    const lib = LIBRARIES[kind];
    categories[kind] = lib.categories.map((c) => ({ id: c.id, name: c.name, count: lib.designs.filter((d) => d.category === c.id).length })).filter((c) => c.count > 0);
    for (const d of lib.designs) cards.push(libraryCard(kind, d, candidates));
  }
  return { cards, categories, fontUrls: previewFontUrls([...LIBRARIES.templates.designs, ...LIBRARIES.styles.designs]) };
}

export async function loadLibraryGallery(): Promise<LibraryGallery> {
  const db = galleryDb();
  if (!db) return { ...buildLibraryGallery([]), showcase: [] };
  const products = await loadGalleryProducts(db);
  const showcase = await loadShowcaseStrip(db, products).catch(() => []);
  return { ...buildLibraryGallery(products), showcase };
}

/** The homepage's picks: a few templates and styles that show the range (ids missing from the library are skipped). */
export const HOME_PICKS: [LibraryKind, string][] = [
  ["templates", "re-for-sale-classic"],
  ["styles", "west-sheriff-star"],
  ["templates", "rs-pizza-night-sign"],
  ["styles", "vint-heritage-badge"],
  ["templates", "business-cards-dark-luxury"],
  ["styles", "varsity-university-bar"],
  ["templates", "rt-big-sale-banner"],
  ["styles", "retro-sunburst"],
];

export type LibraryPicks = { cards: LibraryCard[]; fontUrls: string[]; counts: Record<LibraryKind, number> };

export function buildLibraryPicks(picks: [LibraryKind, string][], products: GalleryProduct[]): LibraryPicks {
  const candidates = designerCandidates(products);
  const designs = picks.flatMap(([kind, id]) => {
    const d = LIBRARIES[kind].designs.find((x) => x.id === id);
    return d ? [{ kind, d }] : [];
  });
  return {
    cards: designs.map(({ kind, d }) => libraryCard(kind, d, candidates)),
    fontUrls: previewFontUrls(designs.map(({ d }) => d)),
    counts: { templates: LIBRARIES.templates.designs.length, styles: LIBRARIES.styles.designs.length },
  };
}

/** Homepage: the picked designs and the showcase photo strip, with one products query. */
export async function loadHomeLibrary(): Promise<LibraryPicks & { showcase: GalleryShowcase[] }> {
  const db = galleryDb();
  if (!db) return { ...buildLibraryPicks(HOME_PICKS, []), showcase: [] };
  const products = await loadGalleryProducts(db);
  const showcase = await loadShowcaseStrip(db, products).catch(() => []);
  return { ...buildLibraryPicks(HOME_PICKS, products), showcase };
}
