import { describe, expect, it } from "vitest";

import {
  canonicalCategoryKey,
  categoryCrumbs,
  categoryHref,
  categoryLabel,
  categoryRedirect,
  categoryTree,
  departmentOf,
  inCategory,
  isShopCategoryKey,
  resolveCategoryFilter,
  shopCategory,
} from "./shop-categories";

// The live catalog's category mix after the 4over import (62 products).
const live = [
  ...Array(10).fill("rigid-signs"), ...Array(8).fill("banners"), "custom-merch", ...Array(4).fill("signage"),
  "wall-graphics", "wall-graphics", "floor-graphics", "floor-graphics", "floor-graphics", "posters", "posters", "posters",
  "yard-signs", "print", "print", "print", "canvas", "magnets", ...Array(5).fill("window-graphics"), ...Array(9).fill("displays"),
  "tents", "table-covers", "table-covers", "banner-stands", "banner-stands", "flags", "flags", "real-estate", "real-estate",
  "custom-art", "wall-art",
];

describe("shop categories", () => {
  it("covers every product in the category tree", () => {
    const tree = categoryTree(live);
    expect(tree.reduce((n, t) => n + t.count, 0)).toBe(62);
    for (const node of tree) {
      if (node.children.length) expect(node.children.reduce((n, c) => n + c.count, 0)).toBe(node.count);
    }
  });

  it("makes ?category=signage show every sign, not just the ones tagged signage", () => {
    const f = resolveCategoryFilter("signage");
    expect(live.filter((c) => inCategory(f, c))).toHaveLength(4 + 10 + 1 + 2 + 1);
    expect(f.heading).toBe("Signs");
    expect(f.key).toBe("signage");
  });

  it("keeps raw categories working inside their department", () => {
    const f = resolveCategoryFilter("rigid-signs");
    expect(f).toMatchObject({ key: "rigid-signs", tab: "signage", categories: ["rigid-signs"], sub: "rigid-signs", heading: "Rigid Signs" });
  });

  it("treats empty and 'all' as everything", () => {
    expect(resolveCategoryFilter(null).categories).toBeNull();
    expect(resolveCategoryFilter("all").heading).toBe("All products");
    expect(inCategory(resolveCategoryFilter("all"), "anything")).toBe(true);
  });

  it("passes unknown categories through", () => {
    expect(resolveCategoryFilter("stickers")).toMatchObject({ key: "stickers", tab: "stickers", categories: ["stickers"], sub: null, heading: "Stickers" });
    expect(categoryTree(["stickers"]).map((t) => t.key)).toEqual(["stickers"]);
  });

  it("lists sub-categories only for mixed departments", () => {
    const tree = categoryTree(live);
    expect(tree.find((t) => t.key === "signage")!.children.map((c) => c.key)).toEqual(["rigid-signs", "real-estate", "magnets"]);
    expect(tree.find((t) => t.key === "flags")!.children).toEqual([]);
  });

  it("labels categories", () => {
    expect(categoryLabel("banner-stands")).toBe("Banner Stands");
    expect(categoryLabel("some_new-thing")).toBe("Some New Thing");
  });
});

describe("Signs and Yard Signs folded into Rigid Signs", () => {
  it("lists signage and yard-signs products as rigid-signs", () => {
    expect(shopCategory("signage")).toBe("rigid-signs");
    expect(shopCategory("yard-signs")).toBe("rigid-signs");
    expect(shopCategory("banners")).toBe("banners");
    expect(departmentOf("yard-signs")?.key).toBe("signage");
  });

  it("counts them under one Rigid Signs sub-category with no Signs or Yard Signs entry", () => {
    const signs = categoryTree(live).find((t) => t.key === "signage")!;
    expect(signs.count).toBe(18);
    expect(signs.children.find((c) => c.key === "rigid-signs")!.count).toBe(10 + 4 + 1);
    expect(signs.children.map((c) => c.label)).not.toContain("Signs");
    expect(signs.children.map((c) => c.label)).not.toContain("Yard Signs");
  });

  it("shows them on the Rigid Signs page", () => {
    const f = resolveCategoryFilter("rigid-signs");
    expect(["signage", "yard-signs", "rigid-signs", "real-estate"].filter((c) => inCategory(f, c))).toEqual(["signage", "yard-signs", "rigid-signs"]);
  });

  it("resolves the old yard-signs key and 'signs' to the new ones", () => {
    expect(canonicalCategoryKey("yard-signs")).toBe("rigid-signs");
    expect(canonicalCategoryKey("Yard-Signs")).toBe("rigid-signs");
    expect(canonicalCategoryKey("signs")).toBe("signage");
    expect(resolveCategoryFilter("yard-signs").key).toBe("rigid-signs");
    expect(resolveCategoryFilter("signs").heading).toBe("Signs");
  });

  it("redirects old and mis-cased category URLs once, and leaves current ones alone", () => {
    expect(categoryRedirect("yard-signs")).toBe("rigid-signs");
    expect(categoryRedirect("signs")).toBe("signage");
    expect(categoryRedirect("Rigid-Signs")).toBe("rigid-signs");
    expect(categoryRedirect("all")).toBe("all");
    expect(categoryRedirect("rigid-signs")).toBeNull();
    expect(categoryRedirect("signage")).toBeNull();
    // An encoded key is the same key, not a redirect loop.
    expect(categoryRedirect("foo%20bar")).toBeNull();
    expect(categoryRedirect(encodeURIComponent(categoryRedirect("Foo Bar")!))).toBeNull();
    expect(categoryHref("all")).toBe("/shop");
    expect(categoryHref("rigid-signs")).toBe("/shop/category/rigid-signs");
  });

  it("knows which keys the shop can list", () => {
    expect(isShopCategoryKey("signage", [])).toBe(true);
    expect(isShopCategoryKey("rigid-signs", [])).toBe(true);
    expect(isShopCategoryKey("stickers", ["stickers"])).toBe(true);
    expect(isShopCategoryKey("nope", live)).toBe(false);
  });

  it("builds breadcrumbs through the department", () => {
    expect(categoryCrumbs(resolveCategoryFilter("rigid-signs")).map((c) => c.label)).toEqual(["Home", "Shop", "Signs", "Rigid Signs"]);
    expect(categoryCrumbs(resolveCategoryFilter("signage")).at(-1)).toEqual({ label: "Signs" });
    expect(categoryCrumbs(resolveCategoryFilter("all"))).toEqual([{ label: "Home", href: "/" }, { label: "Shop" }]);
  });
});
