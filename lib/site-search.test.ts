import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { categoryHref, HOW_TO_SECTIONS, matchPages, POPULAR, rankProduct, SEARCH_TABS, searchTab, searchWords, SITE_FACTS, SITE_PAGES, stem, tabForCategory } from "@/lib/site-search";
import { relatedProducts, SEARCH_COLUMNS, searchCatalog, type CatalogRow } from "@/lib/site-search-server";

const row = (over: Partial<CatalogRow>): CatalogRow => ({
  slug: "x",
  name: "X",
  category: null,
  tagline: null,
  short_description: null,
  image_url: null,
  photo_gallery: null,
  featured: false,
  ...over,
});

const rows: CatalogRow[] = [
  row({ slug: "vinyl-banner", name: "Vinyl Banner", category: "banners", tagline: "13oz outdoor vinyl", image_url: "https://example.com/a.jpg" }),
  row({ slug: "mesh-banner", name: "Mesh Banner", category: "banners", photo_gallery: ["https://example.com/b.jpg"] }),
  row({ slug: "yard-sign", name: "Yard Sign", category: "yard-signs", tagline: "Coroplast with H-stake" }),
  row({ slug: "feather-flag", name: "Feather Flag", category: "flags" }),
  row({ slug: "booth-10", name: "10ft Booth", category: "trade-show-booths", short_description: "Fabric backdrop for events", featured: true }),
];

describe("search words", () => {
  it("drops stop words, punctuation and PostgREST characters", () => {
    expect(searchWords("What is the best (vinyl) banner, for %outdoor%?")).toEqual(["best", "vinyl", "banner", "outdoor"]);
    expect(searchWords("   ")).toEqual([]);
  });

  it("stems simple plurals", () => {
    expect(stem("banners")).toBe("banner");
    expect(stem("displays")).toBe("display");
    expect(stem("graphics")).toBe("graphic");
    expect(stem("glass")).toBe("glass");
    expect(stem("accessories")).toBe("accessory");
  });
});

describe("ranking", () => {
  it("needs every word to match and prefers name matches", () => {
    expect(rankProduct(rows[0], ["vinyl", "banner"])).toBeGreaterThan(0);
    expect(rankProduct(rows[0], ["vinyl", "flag"])).toBe(0);
    expect(rankProduct(rows[0], ["banners"])).toBeGreaterThan(rankProduct(rows[0], ["outdoor"]));
  });

  it("finds by category and tagline too", () => {
    expect(rankProduct(rows[2], ["coroplast"])).toBeGreaterThan(0);
    expect(rankProduct(rows[3], ["flags"])).toBeGreaterThan(0);
  });
});

describe("searchCatalog", () => {
  it("returns ranked products, category counts and the total", () => {
    const result = searchCatalog(rows, "banner", "all");
    expect(result.products.map((p) => p.slug).sort()).toEqual(["mesh-banner", "vinyl-banner"]);
    expect(result.total).toBe(2);
    expect(result.categories).toEqual([{ slug: "banners", label: "Banners", count: 2, tab: "banners" }]);
  });

  it("uses the gallery when there's no main image", () => {
    const mesh = searchCatalog(rows, "mesh", "all").products[0];
    expect(mesh.image).toBe("https://example.com/b.jpg");
  });

  it("limits results to the tab's categories", () => {
    expect(searchCatalog(rows, "banner", "signs").products).toEqual([]);
    expect(searchCatalog(rows, "", "events").categories.map((c) => c.slug)).toEqual(["trade-show-booths"]);
    const withHardware = [...rows, row({ slug: "pole", name: "Pole", category: "hardware" }), row({ slug: "pole2", name: "Pole 2", category: "hardware" })];
    expect(searchCatalog(withHardware, "", "events").categories.map((c) => c.slug)).toEqual(["trade-show-booths", "hardware"]);
    expect(searchCatalog(rows, "", "events").products).toEqual([]);
  });

  it("matches pages only on All and Help", () => {
    expect(searchCatalog(rows, "shipping", "all").pages.map((p) => p.href)).toContain("/faq");
    expect(searchCatalog(rows, "shipping", "help").pages.map((p) => p.href)).toContain("/faq");
    expect(searchCatalog(rows, "shipping", "signs").pages).toEqual([]);
    expect(matchPages("wall wrap", "all")[0]?.href).toBe("/studio");
  });

  it("never exposes money or vendor columns", () => {
    expect(SEARCH_COLUMNS).not.toMatch(/price|cost|markup|vendor|margin/);
  });
});

describe("how-to help pages", () => {
  const hrefs = (query: string, tab: "all" | "help" = "all") => matchPages(query, tab).map((page) => page.href);

  it("finds the design tools, apparel and Vision Art Chart pages", () => {
    expect(hrefs("wall studio")[0]).toBe("/studio");
    expect(hrefs("tour")).toEqual(expect.arrayContaining(["/studio", "/designer.html", "/faq#design-tools"]));
    expect(hrefs("full front print")).toEqual(expect.arrayContaining(["/designer.html", "/faq#apparel"]));
    expect(hrefs("print locations")).toEqual(expect.arrayContaining(["/designer.html", "/faq#apparel"]));
    expect(hrefs("vision art chart")[0]).toBe("/vision-art-chart.html");
    expect(hrefs("frame")).toEqual(expect.arrayContaining(["/vision-art-chart.html", "/faq#vision-art-chart"]));
    expect(hrefs("coroplast")).toEqual(expect.arrayContaining(["/vision-art-chart.html", "/faq#vision-art-chart"]));
    expect(hrefs("cutout")).toEqual(expect.arrayContaining(["/studio", "/faq#design-tools"]));
    expect(hrefs("cutouts", "help")).toEqual(["/faq#design-tools"]);
  });

  it("links every how-to section from search, and every FAQ link names a real section", () => {
    const faqLinks = SITE_PAGES.filter((page) => page.href.startsWith("/faq#")).map((page) => page.href.slice(5));
    expect(faqLinks.sort()).toEqual(HOW_TO_SECTIONS.map((section) => section.id).sort());
    expect(new Set(HOW_TO_SECTIONS.map((section) => section.id)).size).toBe(HOW_TO_SECTIONS.length);
  });

  it("gives Ask AI every how-to answer and no prices", () => {
    for (const section of HOW_TO_SECTIONS)
      for (const item of section.items) {
        expect(SITE_FACTS).toContain(`${item.q} ${item.a}`);
        expect(item.a, item.q).not.toMatch(/\$\d/);
      }
  });

  it("the FAQ page shows the how-to sections", () => {
    const faq = readFileSync("app/(site)/faq/page.tsx", "utf8");
    expect(faq).toMatch(/\.\.\.HOW_TO_SECTIONS/);
    expect(faq).toMatch(/window\.location\.hash/);
  });
});

describe("relatedProducts for Ask AI", () => {
  it("matches any word of a question", () => {
    expect(relatedProducts(rows, "I need something for an outdoor event booth").map((p) => p.slug)).toContain("booth-10");
    expect(relatedProducts(rows, "??").map((p) => p.slug)).toEqual(["booth-10"]);
  });
});

describe("tabs", () => {
  it("every category maps to at most one tab", () => {
    const seen = new Map<string, string>();
    for (const tab of SEARCH_TABS) for (const category of tab.categories) {
      expect(seen.get(category), category).toBeUndefined();
      seen.set(category, tab.id);
    }
    expect(tabForCategory("banners")).toBe("banners");
    expect(tabForCategory("unknown")).toBe("all");
    expect(searchTab("nope").id).toBe("all");
  });

  it("popular cards link to the shop filter, not the 404 category route", () => {
    for (const card of POPULAR.all) expect(card.href).not.toMatch(/^\/shop\/category\//);
    expect(categoryHref("rigid-signs")).toBe("/shop?category=rigid-signs");
  });
});

describe("ask route", () => {
  const route = readFileSync("app/api/search/ask/route.ts", "utf8");
  it("is rate-limited before anything else and only returns offered products and pages", () => {
    expect(route).toMatch(/export async function POST\(request: Request\) \{\s*const limited = await rateLimitResponse\(request, publicAskLimiter, "search-ask"\);/);
    expect(route).toMatch(/bySlug\.has\(slug\)/);
    expect(route).toMatch(/SITE_PAGES\.filter\(\(page\) => hrefs\.has\(page\.href\)\)/);
  });
});
