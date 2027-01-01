import { describe, expect, it } from "vitest";

// The design generator is a plain .mjs script; vitest imports it directly.
// @ts-expect-error -- untyped script module
import { DESIGNS, EXISTING_STYLES, INSTALL_BASE_RATES, migrationSql } from "../../scripts/wall-studio/designs.mjs";
import { DEFAULT_PRICING_RULES, pricingRulesFromRows } from "@/lib/wall-studio/pricing";
import { WS_CATEGORIES, WS_CATEGORY_LABEL, WS_STYLES, type WsCategory } from "@/lib/wall-studio/types";

type Design = {
  slug: string;
  name: string;
  category: string;
  price: number;
  install: number;
  accent: string;
  blend: string;
  repeat: boolean;
  style: string;
  description: string;
  svg: string;
};
const designs = DESIGNS as Design[];
const categories = WS_CATEGORIES.map((c) => c.value);

describe("Wall Studio categories", () => {
  it("labels every category and has a default install rate for each", () => {
    for (const c of categories) {
      expect(WS_CATEGORY_LABEL[c]).toBeTruthy();
      expect(DEFAULT_PRICING_RULES.installBaseRates[c]).toBeGreaterThan(0);
    }
    expect(new Set(categories).size).toBe(categories.length);
  });

  it("keeps the new categories' defaults in step with the migration's rates", () => {
    for (const [c, rate] of Object.entries(INSTALL_BASE_RATES as Record<string, number>)) {
      expect(DEFAULT_PRICING_RULES.installBaseRates[c as WsCategory]).toBe(rate);
    }
  });

  it("fills rates for new categories when the stored rules only know the original three", () => {
    const rules = pricingRulesFromRows([{ key: "install_base_rates", value: { wallpaper: 3.25, wall_wrap: 4, window_film: 3 } }]);
    expect(rules.installBaseRates.venetian_plaster).toBe(13);
    expect(rules.installBaseRates.cladding).toBe(8);
  });
});

describe("generated designs", () => {
  it("covers each new category with several designs", () => {
    for (const c of ["wall_panel", "roman_clay", "venetian_plaster", "cladding", "wallpaper", "wall_wrap"]) {
      expect(designs.filter((d) => d.category === c).length).toBeGreaterThanOrEqual(6);
    }
  });

  it("uses unique slugs that don't collide with the original designs", () => {
    const slugs = designs.map((d) => d.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const s of slugs) expect(Object.keys(EXISTING_STYLES)).not.toContain(s);
  });

  it("only uses known categories, styles and blend modes", () => {
    for (const d of designs) {
      expect(categories).toContain(d.category);
      expect(WS_STYLES).toContain(d.style);
      expect(["multiply", "normal"]).toContain(d.blend);
      expect(d.accent).toMatch(/^#[0-9a-f]{6}$/i);
    }
    for (const s of Object.values(EXISTING_STYLES as Record<string, string>)) expect(WS_STYLES).toContain(s);
  });

  it("has a price, the category's install rate, a short description and an SVG tile", () => {
    for (const d of designs) {
      expect(d.price).toBeGreaterThan(0);
      expect(d.install).toBe(DEFAULT_PRICING_RULES.installBaseRates[d.category as WsCategory]);
      expect(d.description.length).toBeGreaterThan(0);
      expect(d.description.length).toBeLessThanOrEqual(240);
      expect(d.svg.startsWith("<svg xmlns=\"http://www.w3.org/2000/svg\"")).toBe(true);
      expect(d.svg.endsWith("</svg>")).toBe(true);
      expect(d.svg).not.toMatch(/<script|on\w+=/i);
    }
  });

  it("writes a migration that allows every category and seeds every design", () => {
    const sql = migrationSql({ active: true }) as string;
    for (const c of categories) expect(sql).toContain(`'${c}'`);
    for (const d of designs) expect(sql).toContain(`'${d.slug}'`);
    expect(sql).toContain("on conflict (slug) do nothing");
  });
});
