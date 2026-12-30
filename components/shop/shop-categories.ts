// Shop departments: friendly groups over products.category.
//
// The 4over import filed products under fine-grained categories (rigid-signs,
// yard-signs, real-estate, banner-stands, …) while the site nav and home page
// link to the older broad ones (/shop?category=signage, displays, wall-art).
// Filtering on the raw value made "Signs" show only the 4 products still
// tagged "signage". A department key now covers all of its categories; a raw
// category still works and selects just that category inside its department.

export type Department = { key: string; label: string; categories: string[] };

export const DEPARTMENTS: Department[] = [
  { key: "signage", label: "Signs", categories: ["signage", "rigid-signs", "yard-signs", "real-estate", "a-frames", "magnets", "dry-erase", "reflective-signs", "channel-letters"] },
  { key: "banners", label: "Banners", categories: ["banners"] },
  { key: "displays", label: "Displays & Stands", categories: ["displays", "banner-stands", "trade-show-booths", "tents", "table-covers"] },
  { key: "flags", label: "Flags", categories: ["flags"] },
  { key: "graphics", label: "Window, Wall & Floor", categories: ["window-graphics", "wall-graphics", "floor-graphics", "vehicle-graphics"] },
  { key: "wall-art", label: "Wall Art & Posters", categories: ["wall-art", "canvas", "posters", "custom-art"] },
  { key: "print", label: "Business Cards", categories: ["print"] },
  { key: "custom-merch", label: "Apparel & Merch", categories: ["custom-merch", "transfers"] },
  { key: "hardware", label: "Hardware & Supplies", categories: ["hardware", "supplies"] },
];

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

/** "rigid-signs" → "Rigid Signs" (known labels first, then title case). */
export function categoryLabel(category: string | null | undefined): string {
  if (!category) return "Products";
  return CATEGORY_LABELS[category] ?? category.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export const departmentOf = (category: string) => DEPARTMENTS.find((d) => d.categories.includes(category));

export type ShopTab = { key: string; label: string; count: number };

/** "All" + departments that have products + any category no department covers. */
export function shopTabs(productCategories: string[]): ShopTab[] {
  const counts = new Map<string, number>();
  for (const c of productCategories) if (c) counts.set(c, (counts.get(c) ?? 0) + 1);
  const tabs: ShopTab[] = [{ key: "all", label: "All", count: productCategories.length }];
  for (const d of DEPARTMENTS) {
    const count = d.categories.reduce((n, c) => n + (counts.get(c) ?? 0), 0);
    if (count) tabs.push({ key: d.key, label: d.label, count });
  }
  const loose = [...counts.keys()].filter((c) => !departmentOf(c)).sort();
  for (const c of loose) tabs.push({ key: c, label: categoryLabel(c), count: counts.get(c) ?? 0 });
  return tabs;
}

export type CategoryFilter = {
  /** The tab to highlight. */
  tab: string;
  /** Categories to show; null = everything. */
  categories: string[] | null;
  /** A single category picked inside a department (its chip is highlighted). */
  sub: string | null;
  /** Heading for the page. */
  heading: string;
};

/** What ?category= means: "all", a department key, or a raw category. */
export function resolveCategoryFilter(param: string | null | undefined): CategoryFilter {
  const p = (param ?? "").trim();
  if (!p || p === "all") return { tab: "all", categories: null, sub: null, heading: "All products" };
  const dept = DEPARTMENTS.find((d) => d.key === p);
  if (dept) return { tab: dept.key, categories: dept.categories, sub: null, heading: dept.label };
  const parent = departmentOf(p);
  if (parent) return { tab: parent.key, categories: [p], sub: p, heading: categoryLabel(p) };
  return { tab: p, categories: [p], sub: null, heading: categoryLabel(p) };
}

/** Sub-category chips for a department tab (only when it spans 2+ categories with products). */
export function subCategories(tab: string, productCategories: string[]): { key: string; label: string; count: number }[] {
  const dept = DEPARTMENTS.find((d) => d.key === tab);
  if (!dept) return [];
  const chips = dept.categories
    .map((c) => ({ key: c, label: categoryLabel(c), count: productCategories.filter((x) => x === c).length }))
    .filter((c) => c.count > 0);
  return chips.length > 1 ? chips : [];
}
