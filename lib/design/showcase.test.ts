import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { productKind } from "@/lib/ai/design-prompts";

import {
  brandSample,
  customerVars,
  fillRecipe,
  KIND_LABELS,
  kindAspect,
  pickStyle,
  previewBrand,
  planShowcase,
  productLabel,
  quotedText,
  readCustomerFields,
  showcaseArt,
  STYLE_SUFFIX,
  styleArtworkPrompt,
  type BrandKit,
  type DesignStyle,
  type PlanProduct,
} from "./showcase";

const brands = (JSON.parse(readFileSync(resolve(__dirname, "../../data/brand-kits.json"), "utf8")) as { brands: BrandKit[] }).brands;
const styles = (JSON.parse(readFileSync(resolve(__dirname, "../../data/design-styles.json"), "utf8")) as { styles: DesignStyle[] }).styles;
const brand = (slug: string) => brands.find((b) => b.slug === slug)!;
const style = (slug: string) => styles.find((s) => s.slug === slug)!;

describe("seed data", () => {
  it("has 13 brands and every preferred style exists", () => {
    expect(brands).toHaveLength(13);
    const slugs = new Set(styles.map((s) => s.slug));
    for (const b of brands) for (const s of b.styles ?? []) expect(slugs.has(s), `${b.slug} → ${s}`).toBe(true);
    expect(brands.filter((b) => b.accent_family === "lime").map((b) => b.slug).sort()).toEqual(["channel-cast", "infinite-custom", "layeredfx", "smardiy"]);
  });
  it("styles have unique slugs, recipes and no inch sizes", () => {
    expect(new Set(styles.map((s) => s.slug)).size).toBe(styles.length);
    expect(styles.length).toBeGreaterThanOrEqual(28);
    for (const s of styles) {
      expect(s.prompt_recipe).toContain("{product}");
      expect(s.prompt_recipe).not.toMatch(/\d+\s*(?:"|in\b|inch)/);
    }
  });
  it("sample headlines are short", () => {
    for (const b of brands) for (const [k, s] of Object.entries(b.samples ?? {})) expect(s.headline.split(/\s+/).length, `${b.slug}.${k}`).toBeLessThanOrEqual(6);
  });
});

describe("fillRecipe", () => {
  it("fills values and fallbacks", () => {
    expect(fillRecipe('A {product} in {colors|navy and gold}, "{headline}".', { product: "yard sign", headline: "Open House" })).toBe('A yard sign in navy and gold, "Open House".');
    expect(fillRecipe("Palette {colors|red}.", { colors: "lime #D6FF41" })).toBe("Palette lime #D6FF41.");
  });
  it("drops empty quoted fields with their comma or 'and'", () => {
    const r = 'Serif "{business}", small-caps "{headline}", "{sub}", "{contact}". Done "{a}" and "{b}".';
    expect(fillRecipe(r, { business: "SIG", headline: "Plan", sub: "", contact: null })).toBe('Serif "SIG", small-caps "Plan". Done.');
  });
  it("never lets quotes inside values break the quoting", () => {
    expect(fillRecipe('"{headline}"', { headline: 'Say "hi"' })).toBe("\"Say 'hi'\"");
  });
});

describe("quotedText / showcaseArt", () => {
  it("lists exactly the quoted words", () => {
    expect(quotedText('Big "NOW HIRING", "Join Us" and "NOW HIRING".')).toEqual(["NOW HIRING", "Join Us"]);
  });
  it("builds a branded design with only the brand's words", () => {
    const art = showcaseArt({ brand: brand("lanterns-of-andover"), style: style("luxury-estate"), productLabel: "yard sign", kind: "sign" });
    expect(art.text).toEqual(["Model Home Open", "The Lanterns of Andover", "(316) 425-0117"]);
    expect(art.design).toContain("charcoal #313131");
    expect(art.design).toContain("Bodoni");
    expect(art.design).not.toMatch(/\{\w+/);
  });
  it("uses the website when there is no phone, and staff headline overrides", () => {
    const art = showcaseArt({ brand: brand("forgedlife"), style: style("gym-forge"), productLabel: "t-shirt", kind: "apparel", headline: "IRON SHARPENS IRON" });
    expect(art.text).toEqual(["IRON SHARPENS IRON", "ForgedLife"]);
    const card = showcaseArt({ brand: brand("redial"), style: style("gilded-ledger"), productLabel: "business card", kind: "card" });
    expect(card.text).toContain("redial.si");
  });
  it("artwork-only styles have no words", () => {
    const art = showcaseArt({ brand: null, style: style("desert-dusk-art"), productLabel: "canvas print", kind: "art" });
    expect(art.text).toEqual([]);
    expect(art.design).toMatch(/no readable words/);
  });
});

describe("styleArtworkPrompt", () => {
  it("fills the recipe with the business and lists the allowed words", () => {
    const s = style("luxury-estate");
    const { prompt, text } = styleArtworkPrompt(s, { product: KIND_LABELS.sign, business: "Desert Rose Realty", headline: "Just Listed", phone: "480-555-0100", contact: "480-555-0100" }, { extra: "add a gold border" });
    expect(text).toContain("Just Listed");
    expect(text).toContain("Desert Rose Realty");
    expect(prompt).toContain("yard sign");
    expect(prompt).toContain("Also: add a gold border");
    expect(prompt).toContain(STYLE_SUFFIX);
    expect(prompt).not.toMatch(/\{\w+/);
  });
  it("artwork-only styles allow no words", () => {
    const { prompt, text } = styleArtworkPrompt(style("botanical-watercolor-art"), { product: "canvas print" });
    expect(text).toEqual([]);
    expect(prompt).toMatch(/no readable words/);
  });
  it("previews with a brand that uses the style", () => {
    const b = previewBrand(style("luxury-estate"), brands);
    expect(b?.styles).toContain("luxury-estate");
    expect(previewBrand(style("desert-dusk-art"), brands)).toBeNull();
    for (const s of styles) if (!s.artwork_only) expect(previewBrand(s, brands), s.slug).not.toBeNull();
  });
  it("has a shape for every kind", () => {
    for (const k of Object.keys(KIND_LABELS)) expect(kindAspect(k)).toMatch(/^\d+:\d+$/);
    expect(kindAspect("flag")).toBe("3:4");
  });
});

describe("productLabel", () => {
  it("reads naturally after 'a'", () => {
    expect(productLabel("Business Cards")).toBe("business card");
    expect(productLabel("Canvas Prints (Unmounted)")).toBe("canvas print");
    expect(productLabel("Custom T-Shirts")).toBe("custom t-shirt");
    expect(productLabel("Removable Wall Decals")).toBe("removable wall decal");
    expect(productLabel("Tabletop Display")).toBe("tabletop display");
    expect(productLabel("Clear Acrylic Print - Spot White Backing")).toBe("clear acrylic print - spot white backing");
    expect(productLabel("Glass")).toBe("glass");
  });
});

describe("headline dedupe", () => {
  it("uses the subline when the headline is just the business name", () => {
    const art = showcaseArt({ brand: brand("med-x-scottsdale"), style: style("calm-clinic"), productLabel: "business card", kind: "card" });
    expect(art.text).toEqual(["Comfort, dignity & discretion.", "Med X Scottsdale", "480-219-0055"]);
    expect(art.design).toContain("Typography inspired by Newsreader with Hanken Grotesk.");
    const ic = showcaseArt({ brand: brand("infinite-custom"), style: style("flag-wave"), productLabel: "flag", kind: "flag" });
    expect(ic.design).toContain("Typography inspired by Inter.");
  });
});

describe("pickStyle / brandSample", () => {
  it("prefers a style that suits the kind", () => {
    expect(pickStyle(brand("infinite-custom"), "flag", styles)?.slug).toBe("flag-wave");
    expect(pickStyle(brand("infinite-custom"), "vehicle", styles)?.slug).toBe("speed-stripe-wrap");
    expect(pickStyle(brand("redial"), "banner", styles)?.slug).toBe("stage-backdrop");
    expect(pickStyle(brand("redial"), "floor", styles)?.slug).toBe("monochrome-minimal");
  });
  it("falls back to the default sample", () => {
    expect(brandSample(brand("lanterns-of-andover"), "sign").headline).toBe("Model Home Open");
    expect(brandSample(brand("lanterns-of-andover"), "table").headline).toBe("Luxury Downsizing");
  });
});

describe("planShowcase", () => {
  // Mirrors the live catalog's categories (65 products).
  const cats: [string, string, number][] = [
    ["rigid-signs", "Aluminum Sign", 10], ["displays", "Retractable Banner Stand", 9], ["banners", "Vinyl Banner", 8], ["window-graphics", "Window Cling", 5],
    ["signage", "Acrylic Sign", 4], ["custom-merch", "Custom T-Shirts", 2], ["custom-merch", "Custom Hats", 1], ["posters", "Poster", 3], ["print", "Business Cards", 3],
    ["floor-graphics", "Floor Graphic", 3], ["banner-stands", "X-Stand", 2], ["flags", "Feather Flag", 2], ["real-estate", "Real Estate Rider", 2], ["table-covers", "Tablecloth", 2],
    ["wall-art", "Framed Print", 2], ["wall-graphics", "Wall Decal", 2], ["canvas", "Canvas Print", 1], ["custom-art", "Vision Art Chart", 1], ["magnets", "Car Door Magnet", 1],
    ["tents", "Event Tent", 1], ["yard-signs", "Yard Signs", 1],
  ];
  const products: PlanProduct[] = cats.flatMap(([category, name, n]) =>
    Array.from({ length: n }, (_, i) => ({ id: `${category}-${i}`, name: `${name} ${i + 1}`, category, kind: productKind({ category, productName: name }) })),
  );
  const rows = planShowcase(products, brands, styles);
  const brandOf = new Map(rows.map((r) => [r.product_id, r.brand_slug]));

  it("plans every product with a style", () => {
    expect(rows).toHaveLength(products.length);
    for (const r of rows) expect(r.style_slug, r.product_id).toBeTruthy();
  });
  it("uses every brand, none more than ~3× its share", () => {
    const counts = new Map<string, number>();
    for (const r of rows) if (r.brand_slug) counts.set(r.brand_slug, (counts.get(r.brand_slug) ?? 0) + 1);
    expect(counts.size).toBe(13);
    for (const [slug, n] of counts) expect(n, slug).toBeGreaterThanOrEqual(2);
    for (const [slug, n] of counts) expect(n, slug).toBeLessThanOrEqual(10);
  });
  it("never puts two lime brands next to each other in a category", () => {
    const lime = new Set(brands.filter((b) => b.accent_family === "lime").map((b) => b.slug));
    for (const [category] of cats) {
      const seq = products.filter((p) => p.category === category).map((p) => brandOf.get(p.id));
      for (let i = 1; i < seq.length; i++) expect(lime.has(seq[i] ?? "") && lime.has(seq[i - 1] ?? ""), `${category} #${i}`).toBe(false);
    }
  });
  it("gives art products an artwork-only style and no brand", () => {
    const art = rows.filter((r) => ["wall-art-0", "wall-art-1", "canvas-0", "custom-art-0"].includes(r.product_id));
    for (const r of art) {
      expect(r.brand_slug).toBeNull();
      expect(style(r.style_slug!).artwork_only).toBe(true);
    }
  });
  it("matches brands to fitting products", () => {
    const fit = (id: string) => brand(brandOf.get(id)!).kinds ?? [];
    for (const id of ["flags-0", "custom-merch-0", "print-0", "banners-0", "window-graphics-0"]) {
      const p = products.find((x) => x.id === id)!;
      expect(fit(id), id).toContain(p.kind);
    }
  });
});

describe("customer fields", () => {
  it("keeps known fields, trimmed and limited", () => {
    const f = readCustomerFields({ business: "  Desert Rose  Realty ", website: "https://desertrose.com/", phone: 5, evil: "x", headline: "a".repeat(200) });
    expect(f).toEqual({ business: "Desert Rose Realty", website: "desertrose.com", headline: "a".repeat(80) });
    expect(readCustomerFields(null)).toEqual({});
  });
  it("fills the recipe with the customer's words; the headline falls back to the business", () => {
    const v = customerVars({ business: "Desert Rose Realty", website: "desertrose.com" }, "yard sign");
    expect(v).toMatchObject({ headline: "Desert Rose Realty", contact: "desertrose.com", colors: null });
    const filled = fillRecipe(style("luxury-estate").prompt_recipe, { ...v, headline: "Just Listed" });
    expect(quotedText(filled)).toEqual(["Just Listed", "Desert Rose Realty", "desertrose.com"]);
    expect(filled).toContain("charcoal, champagne gold and cream");
  });
});
