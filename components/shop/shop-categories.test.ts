import { describe, expect, it } from "vitest";

import { categoryLabel, resolveCategoryFilter, shopTabs, subCategories } from "./shop-categories";

// The live catalog's category mix after the 4over import (62 products).
const live = [
  ...Array(10).fill("rigid-signs"), ...Array(8).fill("banners"), "custom-merch", ...Array(4).fill("signage"),
  "wall-graphics", "wall-graphics", "floor-graphics", "floor-graphics", "floor-graphics", "posters", "posters", "posters",
  "yard-signs", "print", "print", "print", "canvas", "magnets", ...Array(5).fill("window-graphics"), ...Array(9).fill("displays"),
  "tents", "table-covers", "table-covers", "banner-stands", "banner-stands", "flags", "flags", "real-estate", "real-estate",
  "custom-art", "wall-art",
];

describe("shop categories", () => {
  it("covers every product in the tabs", () => {
    const tabs = shopTabs(live);
    expect(tabs[0]).toEqual({ key: "all", label: "All", count: 62 });
    expect(tabs.slice(1).reduce((n, t) => n + t.count, 0)).toBe(62);
  });

  it("makes ?category=signage show every sign, not just the 4 tagged signage", () => {
    const f = resolveCategoryFilter("signage");
    expect(live.filter((c) => f.categories!.includes(c))).toHaveLength(4 + 10 + 1 + 2 + 1);
    expect(f.heading).toBe("Signs");
  });

  it("keeps raw categories working inside their department", () => {
    const f = resolveCategoryFilter("rigid-signs");
    expect(f).toEqual({ tab: "signage", categories: ["rigid-signs"], sub: "rigid-signs", heading: "Rigid Signs" });
  });

  it("treats empty and 'all' as everything", () => {
    expect(resolveCategoryFilter(null).categories).toBeNull();
    expect(resolveCategoryFilter("all").heading).toBe("All products");
  });

  it("passes unknown categories through", () => {
    expect(resolveCategoryFilter("stickers")).toEqual({ tab: "stickers", categories: ["stickers"], sub: null, heading: "Stickers" });
    expect(shopTabs(["stickers"]).map((t) => t.key)).toEqual(["all", "stickers"]);
  });

  it("offers sub-category chips only for mixed departments", () => {
    expect(subCategories("signage", live).map((c) => c.key)).toEqual(["signage", "rigid-signs", "yard-signs", "real-estate", "magnets"]);
    expect(subCategories("flags", live)).toEqual([]);
  });

  it("labels categories", () => {
    expect(categoryLabel("banner-stands")).toBe("Banner Stands");
    expect(categoryLabel("some_new-thing")).toBe("Some New Thing");
  });
});
