import { describe, expect, it } from "vitest";

import { HOME_PICKS, buildLibraryGallery, buildLibraryPicks, designerCandidates, designKinds, pickProduct, searchText } from "./library-gallery";
import { foldSearch } from "./library-search";

const product = (slug: string, name: string, category: string, w: number, h: number, featured = false) => ({ id: slug, slug, name, category, featured, designer_surfaces: [{ key: "front", width: w, height: h }] });

const PRODUCTS = [
  product("yard-sign", "Yard Sign", "yard-signs", 24, 18),
  product("square-sign", "Square Sign", "rigid-signs", 24, 24),
  product("vinyl-banner", "Vinyl Banner", "banners", 72, 24),
  product("business-cards", "Business Cards", "print", 3.5, 2),
  product("poster", "Poster", "posters", 18, 24),
  product("tee", "Classic T-Shirt", "custom-merch", 12, 14),
  product("hat", "Trucker Hat", "custom-merch", 5, 2),
  { id: "no-designer", slug: "no-designer", name: "Stickers", category: "stickers", featured: true, designer_surfaces: null },
];

describe("library gallery", () => {
  it("maps designs to product kinds by shape", () => {
    expect(designKinds("templates", { ar: 3, category: "retail" })[0]).toBe("banner");
    expect(designKinds("templates", { ar: 1.75, category: "business-cards" })[0]).toBe("card");
    expect(designKinds("templates", { ar: 1.33, category: "real-estate" })[0]).toBe("sign");
    expect(designKinds("templates", { ar: 0.77, category: "events" })[0]).toBe("poster");
    expect(designKinds("styles", { ar: 2.5, category: "western" })[0]).toBe("hat");
    expect(designKinds("styles", { ar: 1, category: "western" })[0]).toBe("apparel");
  });

  it("picks the closest-shaped product of the first kind we sell", () => {
    const c = designerCandidates(PRODUCTS);
    expect(c.map((x) => x.slug)).not.toContain("no-designer");
    expect(pickProduct(["sign"], 1.33, c)).toBe("yard-sign");
    expect(pickProduct(["sign"], 1, c)).toBe("square-sign");
    expect(pickProduct(["card", "sign"], 1.75, c)).toBe("business-cards");
    expect(pickProduct(["window", "sign"], 1, c)).toBe("square-sign");
    expect(pickProduct(["window"], 3, c)).toBe("vinyl-banner");
    expect(pickProduct(["sign"], 1, [])).toBeNull();
  });

  it("prefers the everyday product of a kind over a closer-shaped niche one", () => {
    const c = designerCandidates([product("bollard-signs", "Bollard Signs", "rigid-signs", 10, 13), product("yard-signs", "Yard Signs", "yard-signs", 24, 18)]);
    expect(pickProduct(["sign"], 0.77, c)).toBe("yard-signs");
  });

  it("builds a card for every design with a designer link", () => {
    const g = buildLibraryGallery(PRODUCTS);
    const templates = g.cards.filter((c) => c.kind === "templates");
    const styles = g.cards.filter((c) => c.kind === "styles");
    expect(templates.length).toBeGreaterThanOrEqual(90);
    expect(styles.length).toBeGreaterThanOrEqual(125);
    expect(g.categories.templates.reduce((n, c) => n + c.count, 0)).toBe(templates.length);
    for (const c of g.cards) {
      expect(c.href, c.id).toMatch(new RegExp(`^/designer\\.html\\?product=[a-z0-9-]+&${c.kind === "templates" ? "template" : "style"}=${c.id}$`));
      expect(c.search, c.id).toMatch(/^[a-z0-9& -]+$/);
    }
    expect(templates.find((c) => c.category === "business-cards")?.href).toContain("product=business-cards");
    expect(styles.find((c) => c.ar >= 2)?.href).toContain("product=hat");
    expect(new Set(g.cards.map((c) => `${c.kind}:${c.id}`)).size).toBe(g.cards.length);
    expect(g.fontUrls.length).toBeGreaterThan(0);
    for (const u of g.fontUrls) expect(u.length).toBeLessThan(2000);
  });

  it("builds the homepage picks: every pick exists, with only their fonts", () => {
    const picks = buildLibraryPicks(HOME_PICKS, PRODUCTS);
    expect(picks.cards.map((c) => `${c.kind}:${c.id}`)).toEqual(HOME_PICKS.map(([k, id]) => `${k}:${id}`));
    expect(picks.cards.filter((c) => c.kind === "templates").length).toBeGreaterThan(0);
    expect(picks.cards.filter((c) => c.kind === "styles").length).toBeGreaterThan(0);
    expect(picks.counts.templates).toBeGreaterThanOrEqual(90);
    expect(picks.fontUrls.join("").length).toBeLessThan(buildLibraryGallery(PRODUCTS).fontUrls.join("").length);
    expect(buildLibraryPicks([["templates", "no-such-design"]], PRODUCTS).cards).toEqual([]);
  });

  it("links without a product when none are loaded (designer default)", () => {
    expect(buildLibraryGallery([]).cards[0].href).toMatch(/^\/designer\.html\?template=/);
  });

  it("folds search text the same way on both sides", () => {
    expect(searchText(["Restaurants & Cafés", "Mom’s", "Joe's", "NEON!"])).toBe("restaurants & cafes moms joes neon");
    expect(foldSearch("  Café  ")).toBe("cafe");
  });
});
