// Shop departments: friendly groups over products.category.
//
// The 4over import filed products under fine-grained categories (rigid-signs,
// yard-signs, real-estate, banner-stands, …) while the site nav and home page
// link to the older broad ones (/shop?category=signage, displays, wall-art).
// Filtering on the raw value made "Signs" show only the 4 products still
// tagged "signage". A department key now covers all of its categories; a raw
// category still works and selects just that category inside its department.
//
// Two raw categories are folded into Rigid Signs on the shop (the owner asked
// for one "Rigid Signs" group instead of separate "Signs" and "Yard Signs"
// chips): products tagged "signage" or "yard-signs" keep that value in the
// database but count, filter and label as "rigid-signs" here. The old
// ?category=yard-signs and /shop/category/yard-signs URLs resolve to Rigid
// Signs, and "signs" is accepted as a name for the Signs department.

export type Department = { key: string; label: string; categories: string[]; blurb: string };

export const DEPARTMENTS: Department[] = [
  {
    key: "signage",
    label: "Signs",
    categories: ["rigid-signs", "real-estate", "a-frames", "magnets", "dry-erase", "reflective-signs", "channel-letters"],
    blurb: "Yard signs, rigid boards, A-frames, magnets and metal signs, priced online and printed fast.",
  },
  { key: "banners", label: "Banners", categories: ["banners"], blurb: "Vinyl, mesh and fabric banners in any size, hemmed and grommeted." },
  {
    key: "displays",
    label: "Displays & Stands",
    categories: ["displays", "banner-stands", "trade-show-booths", "tents", "table-covers"],
    blurb: "Banner stands, booths, tents and table covers that set up in minutes.",
  },
  { key: "flags", label: "Flags", categories: ["flags"], blurb: "Feather, teardrop and rectangle flags that catch the eye from the street." },
  {
    key: "graphics",
    label: "Window, Wall & Floor",
    categories: ["window-graphics", "wall-graphics", "floor-graphics", "vehicle-graphics"],
    blurb: "Window clings, wall murals, floor decals and vehicle graphics for any surface.",
  },
  { key: "wall-art", label: "Wall Art & Posters", categories: ["wall-art", "canvas", "posters", "custom-art"], blurb: "Canvas, posters and custom art printed in rich, lasting color." },
  { key: "print", label: "Business Cards", categories: ["print"], blurb: "Business cards on premium stocks, with finishes that get noticed." },
  { key: "custom-merch", label: "Apparel & Merch", categories: ["custom-merch", "transfers"], blurb: "T-shirts, hats and DTF transfers with your logo or design." },
  { key: "hardware", label: "Hardware & Supplies", categories: ["hardware", "supplies"], blurb: "Replacement hardware, stands and shop supplies for your displays." },
];

/** Raw products.category values shown as another category on the shop. */
export const MERGED_CATEGORIES: Record<string, string> = {
  signage: "rigid-signs",
  "yard-signs": "rigid-signs",
};

/** Old or alternate URL keys → the key the shop uses now. */
export const CATEGORY_ALIASES: Record<string, string> = {
  "yard-signs": "rigid-signs",
  "yard-sign": "rigid-signs",
  signs: "signage",
};

/** The category a product is listed under on the shop ("yard-signs" → "rigid-signs"). */
export function shopCategory(category: string | null | undefined): string {
  const c = category ?? "";
  return MERGED_CATEGORIES[c] ?? c;
}

/** A ?category= / route key, lower-cased, with old names mapped to current ones. "" → "all". */
export function canonicalCategoryKey(param: string | null | undefined): string {
  let p = (param ?? "").trim();
  try {
    p = decodeURIComponent(p);
  } catch {
    // Leave a malformed escape as typed.
  }
  p = p.trim().toLowerCase();
  if (!p) return "all";
  return CATEGORY_ALIASES[p] ?? p;
}

/** The shop URL for a category key. */
export function categoryHref(key: string): string {
  return key === "all" ? "/shop" : `/shop/category/${encodeURIComponent(key)}`;
}

const CATEGORY_LABELS: Record<string, string> = {
  banners: "Banners", signage: "Signs", displays: "Displays", print: "Business Cards", flags: "Flags",
  "wall-art": "Wall Art", "custom-merch": "Custom Merch", "custom-art": "Custom Art", "yard-signs": "Yard Signs",
  "rigid-signs": "Rigid Signs", "banner-stands": "Banner Stands", "window-graphics": "Window Graphics",
  "floor-graphics": "Floor Graphics", "wall-graphics": "Wall Graphics", posters: "Posters", canvas: "Canvas",
  magnets: "Magnets", tents: "Event Tents", "table-covers": "Table Covers", "real-estate": "Real Estate", "a-frames": "A-Frames",
  "dry-erase": "Dry Erase", "reflective-signs": "Reflective Signs", "channel-letters": "Channel Letters & Metal Signs",
  "trade-show-booths": "Trade Show Booths", "vehicle-graphics": "Vehicle Graphics", transfers: "DTF & UV DTF Transfers",
  hardware: "Hardware & Replacement Parts", supplies: "Shop Supplies",
};

const CATEGORY_BLURBS: Record<string, string> = {
  "rigid-signs": "Yard signs, coroplast, foam board, aluminum and A-frame signs, cut to size and ready to stake or hang.",
  "real-estate": "Real estate frames, riders and signs that sell the listing from the curb.",
  "trade-show-booths": "Complete booth kits with printed graphics, ready for your next show.",
  tents: "Branded event tents and walls that stand out at any outdoor venue.",
  "table-covers": "Fitted, stretch and throw table covers printed edge to edge.",
  "banner-stands": "Retractable and fixed banner stands with the print included.",
};

/** "rigid-signs" → "Rigid Signs" (known labels first, then title case). */
export function categoryLabel(category: string | null | undefined): string {
  if (!category) return "Products";
  return CATEGORY_LABELS[category] ?? category.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

/** The department a category belongs to (merged categories count as their target). */
export const departmentOf = (category: string) => {
  const c = shopCategory(category);
  return DEPARTMENTS.find((d) => d.categories.includes(c));
};

export type CategoryNode = { key: string; label: string; count: number; children: { key: string; label: string; count: number }[] };

/**
 * The sidebar's category list: departments that have products, each with its
 * sub-categories (only when 2+ of them have products), then any category no
 * department covers. Counts use the merged categories.
 */
export function categoryTree(productCategories: string[]): CategoryNode[] {
  const counts = new Map<string, number>();
  for (const raw of productCategories) {
    const c = shopCategory(raw);
    if (c) counts.set(c, (counts.get(c) ?? 0) + 1);
  }
  const tree: CategoryNode[] = [];
  for (const d of DEPARTMENTS) {
    const kids = d.categories
      .map((c) => ({ key: c, label: categoryLabel(c), count: counts.get(c) ?? 0 }))
      .filter((c) => c.count > 0);
    const count = kids.reduce((n, c) => n + c.count, 0);
    if (count) tree.push({ key: d.key, label: d.label, count, children: kids.length > 1 ? kids : [] });
  }
  const loose = [...counts.keys()].filter((c) => !departmentOf(c)).sort();
  for (const c of loose) tree.push({ key: c, label: categoryLabel(c), count: counts.get(c) ?? 0, children: [] });
  return tree;
}

export type CategoryFilter = {
  /** The canonical key (what the URL should say). */
  key: string;
  /** The department (or loose category) to highlight. */
  tab: string;
  /** Categories to show; null = everything. */
  categories: string[] | null;
  /** A single category picked inside a department. */
  sub: string | null;
  /** Heading for the page. */
  heading: string;
  /** One-line description for the hero. */
  blurb: string;
};

const ALL_BLURB = "Signs, banners, displays, wall art, business cards and apparel, all priced online and ready to order.";

/** What ?category= means: "all", a department key, or a raw category (old names map to new ones). */
export function resolveCategoryFilter(param: string | null | undefined): CategoryFilter {
  const p = canonicalCategoryKey(param);
  if (p === "all") return { key: "all", tab: "all", categories: null, sub: null, heading: "All products", blurb: ALL_BLURB };
  const dept = DEPARTMENTS.find((d) => d.key === p);
  if (dept) return { key: p, tab: dept.key, categories: dept.categories, sub: null, heading: dept.label, blurb: dept.blurb };
  const heading = categoryLabel(p);
  const blurb = CATEGORY_BLURBS[p] ?? `Custom ${heading.toLowerCase()}, priced online and ready to order.`;
  const parent = departmentOf(p);
  if (parent) return { key: p, tab: parent.key, categories: [p], sub: p, heading, blurb };
  return { key: p, tab: p, categories: [p], sub: null, heading, blurb };
}

/** Does a product's (raw) category fall inside the filter? */
export function inCategory(filter: Pick<CategoryFilter, "categories">, rawCategory: string | null | undefined): boolean {
  return !filter.categories || filter.categories.includes(shopCategory(rawCategory));
}

/** Is this key something the shop can list (a department, a known category, or one products use)? */
export function isShopCategoryKey(key: string, productCategories: string[]): boolean {
  const p = canonicalCategoryKey(key);
  if (p === "all") return true;
  if (DEPARTMENTS.some((d) => d.key === p || d.categories.includes(p))) return true;
  return productCategories.some((c) => shopCategory(c) === p);
}

/**
 * For a /shop/category/<param> request: the key to redirect to when the
 * param is an old name ("yard-signs" → "rigid-signs"), differs only in case,
 * or means everything ("all" → /shop). null = serve it as is.
 */
export function categoryRedirect(param: string): string | null {
  let decoded = param.trim();
  try {
    decoded = decodeURIComponent(decoded).trim();
  } catch {
    // Malformed escape: compare as typed.
  }
  const key = canonicalCategoryKey(param);
  return key === "all" || key !== decoded ? key : null;
}

export type Crumb = { label: string; href?: string };

/** Home › Shop › Department › Sub-category, the last one without a link. */
export function categoryCrumbs(filter: CategoryFilter): Crumb[] {
  const crumbs: Crumb[] = [{ label: "Home", href: "/" }, { label: "Shop", href: "/shop" }];
  if (filter.key === "all") return [crumbs[0], { label: "Shop" }];
  if (filter.sub) {
    const dept = DEPARTMENTS.find((d) => d.key === filter.tab);
    if (dept) crumbs.push({ label: dept.label, href: categoryHref(dept.key) });
  }
  crumbs.push({ label: filter.heading });
  return crumbs;
}
