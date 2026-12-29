import { describe, expect, it } from "vitest";

import type { AdminProduct } from "@/lib/products/admin-types";

import {
  baselinePayload,
  completeness,
  diffPayload,
  FormError,
  fromForm,
  newProduct,
  rawToOptionRows,
  rawToSurfaceRows,
  sameJson,
  slugify,
  toForm,
} from "./model";

const base = (over: Partial<AdminProduct> = {}): Partial<AdminProduct> => ({
  id: "p1",
  name: "Vinyl Banner",
  sku: "bn",
  slug: "vinyl-banner",
  category: "banners",
  status: "active",
  markup_pct: 75,
  rounding_rule: "charm_99",
  pricing_method: "flat",
  base_price: 49.99,
  base_cost: 12,
  image_url: "https://cdn.example.com/a.jpg",
  ...over,
});

describe("slugify", () => {
  it("makes a clean slug", () => {
    expect(slugify("  Café Banners — 13oz!  ")).toBe("cafe-banners-13oz");
    expect(slugify("---")).toBe("");
  });
});

describe("round trip", () => {
  it("an untouched product produces no changes", () => {
    const product = base({
      sizes: ["2x4", "3x6"],
      materials: [{ name: "13oz Vinyl", price: 0, swatch: "#fff" }, { name: "18oz Blockout", price: 12 }],
      specifications: { Material: "13oz vinyl", Finish: "Hemmed" },
      faqs: [{ q: "Waterproof?", a: "Yes" }],
      tips: ["Use 150 dpi"],
      photo_gallery: [{ url: "https://x/1.jpg", alt: "front" }, "https://x/2.jpg"],
      file_upload_requirements: { min_dpi: 150, formats: ["pdf", "png"], color_mode: "cmyk", bleed_note: { a: 1 } },
      designer_constraints: { bleed: 0.125, safe_area: 0.25, min_dpi: 150, templates: ["x"] },
      proofing_settings: { proof_required: true, allow_auto_proof: false, reviewer: "ops" },
      designer_surfaces: [{ key: "front", label: "Front", width: 36, height: 72, unit: "in" }],
      quantity_tiers: [{ quantity: 1, price: 96 }, { quantity: 5, price: 82 }],
      meta: { legacy: true },
    });
    const form = toForm(product);
    const basePayload = baselinePayload(form, product);
    expect(diffPayload(fromForm(form, product), basePayload)).toEqual({});
    // And the written values keep the stored shapes.
    expect(basePayload.sizes).toEqual(["2x4", "3x6"]);
    expect(basePayload.materials).toEqual([{ name: "13oz Vinyl", price: 0, swatch: "#fff" }, { name: "18oz Blockout", price: 12 }]);
    expect(basePayload.specifications).toEqual({ Material: "13oz vinyl", Finish: "Hemmed" });
    expect(basePayload.faqs).toEqual([{ q: "Waterproof?", a: "Yes" }]);
    expect(basePayload.photo_gallery).toEqual([{ url: "https://x/1.jpg", alt: "front" }, "https://x/2.jpg"]);
    expect(basePayload.file_upload_requirements).toEqual({ min_dpi: 150, formats: ["pdf", "png"], color_mode: "cmyk", bleed_note: { a: 1 } });
    expect(basePayload.designer_constraints).toEqual({ bleed: 0.125, safe_area: 0.25, min_dpi: 150, templates: ["x"] });
    expect(basePayload.proofing_settings).toEqual({ proof_required: true, allow_auto_proof: false, reviewer: "ops" });
    expect(basePayload.designer_surfaces).toEqual([{ key: "front", label: "Front", width: 36, height: 72, unit: "in" }]);
    expect(basePayload.quantity_tiers).toEqual([{ quantity: 1, price: 96 }, { quantity: 5, price: 82 }]);
    expect(basePayload.meta).toEqual({ legacy: true });
  });

  it("editing one option row sends only that field and keeps its other keys", () => {
    const product = base({ materials: [{ name: "13oz Vinyl", price: 0, swatch: "#fff" }] });
    const form = toForm(product);
    const before = baselinePayload(form, product);
    const field = form.options.materials;
    if (field.mode !== "rows") throw new Error("expected rows");
    field.rows[0].price_delta = "4.5";
    const diff = diffPayload(fromForm(form, product), before);
    expect(Object.keys(diff)).toEqual(["materials"]);
    expect(diff.materials).toEqual([{ name: "13oz Vinyl", price: 4.5, swatch: "#fff" }]);
  });

  it("keeps an unrecognized shape as raw JSON and writes it back untouched", () => {
    const weird = { groups: [{ a: 1 }] };
    const product = base({ sizes: weird as never, designer_surfaces: ["front", "back"] });
    const form = toForm(product);
    expect(form.options.sizes.mode).toBe("raw");
    expect(form.designer_surfaces.mode).toBe("raw");
    const payload = fromForm(form, product);
    expect(payload.sizes).toEqual(weird);
    expect(payload.designer_surfaces).toEqual(["front", "back"]);
  });

  it("never sends image_url unless it changed", () => {
    const product = base();
    const form = toForm(product);
    const before = baselinePayload(form, product);
    form.name = "Vinyl Banner 2";
    const diff = diffPayload(fromForm(form, product), before);
    expect(diff).toEqual({ name: "Vinyl Banner 2" });
  });

  it("drops rows left blank", () => {
    const form = toForm(base());
    form.tips = { mode: "rows", rows: [{ id: "a", kind: "string", orig: null, keys: {}, text: "  " }] };
    expect(fromForm(form).tips).toEqual([]);
  });

  it("treats JSON stored as a string", () => {
    const form = toForm(base({ sizes: '["A","B"]' as never }));
    expect(form.options.sizes.mode).toBe("rows");
  });
});

describe("validation", () => {
  it("requires name and sku", () => {
    const form = toForm(newProduct());
    expect(() => fromForm(form)).toThrow(FormError);
    form.name = "Flag";
    expect(() => fromForm(form)).toThrow(/SKU/);
    form.sku = "fl";
    expect(fromForm(form).slug).toBe("flag");
    expect(fromForm(form).category).toBe("uncategorized");
  });

  it("checks markup, sale percent and sale window", () => {
    const form = toForm(base());
    form.markup_pct = "600";
    expect(() => fromForm(form)).toThrow(/Markup/);
    form.markup_pct = "75";
    form.sale_mode = "pct";
    form.sale_pct = "100";
    expect(() => fromForm(form)).toThrow(/percentage/);
    form.sale_pct = "20";
    form.sale_starts_at = "2027-01-10";
    form.sale_ends_at = "2027-01-05";
    expect(() => fromForm(form)).toThrow(/end after/);
    form.sale_ends_at = "2027-01-20";
    const payload = fromForm(form);
    expect(payload.sale_pct).toBe(20);
    expect(payload.sale_price).toBeNull();
  });

  it("clears both sale fields when the sale is off", () => {
    const product = base({ sale_pct: 10, sale_starts_at: "2027-01-01T07:00:00.000Z" });
    const form = toForm(product);
    expect(form.sale_mode).toBe("pct");
    form.sale_mode = "none";
    const payload = fromForm(form, product);
    expect(payload.sale_pct).toBeNull();
    expect(payload.sale_starts_at).toBeNull();
  });

  it("keeps the exact sale start time when the date wasn't changed", () => {
    const product = base({ sale_pct: 10, sale_starts_at: "2027-01-01T15:30:00.000Z" });
    const form = toForm(product);
    expect(fromForm(form, product).sale_starts_at).toBe("2027-01-01T15:30:00.000Z");
  });

  it("rejects invalid advanced JSON", () => {
    const form = toForm(base());
    form.advanced.attributes = "{oops";
    expect(() => fromForm(form)).toThrow(/attributes/);
  });
});

describe("raw conversion", () => {
  it("turns maps and strings into option rows", () => {
    expect(rawToOptionRows('{"s":"Small","m":"Medium"}').map((r) => [r.label, r.value])).toEqual([
      ["Small", "s"],
      ["Medium", "m"],
    ]);
    expect(rawToOptionRows("A, B\nC").map((r) => r.label)).toEqual(["A", "B", "C"]);
  });

  it("turns surface names into rows", () => {
    const rows = rawToSurfaceRows('["front","Back Side"]');
    expect(rows.map((r) => [r.key, r.label])).toEqual([
      ["front", "front"],
      ["back-side", "Back Side"],
    ]);
  });
});

describe("completeness", () => {
  it("flags missing pieces", () => {
    const form = toForm(base({ image_url: null, description: "Tough outdoor banner" }));
    const items = Object.fromEntries(completeness(form, 0).map((i) => [i.key, i]));
    expect(items.image.done).toBe(false);
    expect(items.description.done).toBe(true);
    expect(items.price.done).toBe(true);
    expect(items.surface.optional).toBe(true);
  });
});

describe("sameJson", () => {
  it("compares numeric strings and key order", () => {
    expect(sameJson({ a: 1, b: [1, "2"] }, { b: [1, 2], a: "1" })).toBe(true);
    expect(sameJson([1], [1, 2])).toBe(false);
  });
});
