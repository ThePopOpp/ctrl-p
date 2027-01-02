import { describe, expect, it } from "vitest";

import { resolveCategoryFilter } from "./shop-categories";
import {
  DEFAULT_FILTERS,
  activeFilterCount,
  applyShopFilters,
  parseShopFilters,
  shopFacets,
  shopFilterQuery,
  sortProducts,
  type ShopProduct,
} from "./shop-filters";

const p = (id: string, category: string, price: number, extra: Partial<ShopProduct> = {}): ShopProduct => ({
  id,
  sku: id,
  slug: id,
  name: id,
  category,
  tagline: null,
  base_price: price,
  sale_price: null,
  pricing_method: "fixed",
  stock_status: "in_stock",
  image_url: `https://x.test/${id}.jpg`,
  ...extra,
});

const catalog = [
  p("Yard Sign", "yard-signs", 20, { customizer_enabled: true, pricing_method: "sq_in" }),
  p("A-Frame", "signage", 150),
  p("Aluminum Sign", "rigid-signs", 40, { customizer_enabled: true, materials: ["Aluminum"] }),
  p("Channel Letters", "channel-letters", 0, { attributes: { quote_only: true } }),
  p("Vinyl Banner", "banners", 30, { customizer_enabled: true, materials: ["Vinyl", "Mesh"], pricing_method: "sq_in" }),
  p("Feather Flag", "flags", 120, { sale_price: 99, pricing_method: "flat" }),
];

const params = (qs: string) => new URLSearchParams(qs);

describe("URL filter state", () => {
  it("reads defaults from an empty query", () => {
    expect(parseShopFilters(params(""))).toEqual(DEFAULT_FILTERS);
  });

  it("round-trips every filter through the query string", () => {
    const f = parseShopFilters(params("q=sign&type=design,quote&avail=in_stock&mat=vinyl&max=250&sort=price_asc&view=list&page=3"));
    expect(f).toEqual({ q: "sign", types: ["design", "quote"], avail: ["in_stock"], materials: ["vinyl"], maxPrice: 250, sort: "price_asc", view: "list", page: 3 });
    expect(parseShopFilters(params(shopFilterQuery(f)))).toEqual(f);
  });

  it("drops unknown values instead of failing", () => {
    const f = parseShopFilters(params("type=bogus,design&avail=never&mat=unobtanium&max=abc&sort=random&view=3d&page=-2"));
    expect(f).toEqual({ ...DEFAULT_FILTERS, types: ["design"] });
  });

  it("leaves defaults out of the query", () => {
    expect(shopFilterQuery(DEFAULT_FILTERS)).toBe("");
    expect(shopFilterQuery({ ...DEFAULT_FILTERS, maxPrice: 0 })).toBe("max=0");
  });

  it("counts active filters, not sort/view/page", () => {
    expect(activeFilterCount({ ...DEFAULT_FILTERS, sort: "name_asc", view: "table", page: 4 })).toBe(0);
    expect(activeFilterCount({ ...DEFAULT_FILTERS, q: "x", types: ["design", "sale"], maxPrice: 50 })).toBe(4);
  });
});

describe("applyShopFilters", () => {
  const all = resolveCategoryFilter("all");

  it("puts Signs and Yard Signs products on the Rigid Signs page", () => {
    const names = applyShopFilters(catalog, resolveCategoryFilter("rigid-signs"), DEFAULT_FILTERS).map((x) => x.name);
    expect(names).toEqual(["Yard Sign", "A-Frame", "Aluminum Sign"]);
  });

  it("finds yard signs through the old yard-signs key", () => {
    expect(applyShopFilters(catalog, resolveCategoryFilter("yard-signs"), DEFAULT_FILTERS)).toHaveLength(3);
  });

  it("filters by product type (OR within the group)", () => {
    const names = (types: string[]) => applyShopFilters(catalog, all, { ...DEFAULT_FILTERS, types }).map((x) => x.name);
    expect(names(["design"])).toEqual(["Yard Sign", "Aluminum Sign", "Vinyl Banner"]);
    expect(names(["quote"])).toEqual(["Channel Letters"]);
    expect(names(["sale", "quote"])).toEqual(["Channel Letters", "Feather Flag"]);
    expect(names(["custom-size"])).toEqual(["Yard Sign", "Vinyl Banner"]);
  });

  it("combines search, price and material with the category", () => {
    const signs = resolveCategoryFilter("signage");
    expect(applyShopFilters(catalog, signs, { ...DEFAULT_FILTERS, maxPrice: 50 }).map((x) => x.name)).toEqual(["Yard Sign", "Aluminum Sign", "Channel Letters"]);
    expect(applyShopFilters(catalog, all, { ...DEFAULT_FILTERS, materials: ["mesh"] }).map((x) => x.name)).toEqual(["Vinyl Banner"]);
    // Search matches the (merged) category label too.
    expect(applyShopFilters(catalog, all, { ...DEFAULT_FILTERS, q: "rigid" }).map((x) => x.name)).toEqual(["Yard Sign", "A-Frame", "Aluminum Sign"]);
  });

  it("uses the sale price for the price filter and sorting", () => {
    expect(applyShopFilters(catalog, all, { ...DEFAULT_FILTERS, maxPrice: 100 }).map((x) => x.name)).toContain("Feather Flag");
    expect(sortProducts(catalog, "price_desc").map((x) => x.name).slice(0, 2)).toEqual(["A-Frame", "Feather Flag"]);
  });
});

describe("shopFacets", () => {
  it("counts options over the products given and hides empty product types", () => {
    const f = shopFacets(catalog);
    expect(Object.fromEntries(f.types.map((t) => [t.value, t.count]))).toEqual({ design: 3, "custom-size": 2, ready: 5, quote: 1, sale: 1 });
    expect(f.avail.find((a) => a.value === "in_stock")!.count).toBe(6);
    expect(f.materials).toEqual([
      { value: "aluminum", count: 1 },
      { value: "mesh", count: 1 },
      { value: "vinyl", count: 1 },
    ]);
    expect(f.maxPrice).toBe(200);
  });

  it("has a sensible price ceiling for an empty category", () => {
    expect(shopFacets([]).maxPrice).toBe(100);
  });
});
