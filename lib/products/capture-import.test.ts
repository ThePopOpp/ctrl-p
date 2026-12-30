import { describe, expect, it } from "vitest";

import { captureToProductRow, captureVariants, captureVendorPriceRows, specText, type CaptureSaveBody } from "./capture-import";

const body = (over: Partial<CaptureSaveBody> = {}): CaptureSaveBody => ({
  title: "  13oz Vinyl Banner ",
  subtitle: "Outdoor banner",
  captured_description: "Vendor marketing copy.",
  spec_table: { Material: "13oz vinyl", Blank: " " },
  vendor_sku: "BN-13",
  category_id: "cat-1",
  lead_time_days: 3,
  source_url: "https://www.b2sign.com/banners/13oz",
  capture_id: "cap-1",
  variants: [{ label: "1", quantity: 1, spec: {}, unit_cost: 10, is_default: true }],
  images: [{ storage_path: "https://cdn.b2sign.com/a.jpg", alt_text: "Banner", image_source: "scraped_reference", is_primary: true }],
  ...over,
});

const ctx = {
  sku: "13oz-vinyl-banner",
  slug: "13oz-vinyl-banner",
  category: "banners",
  markup: { markup_pct: 75, rounding_rule: "charm_99" as const },
  imageUrls: ["https://x.supabase.co/storage/v1/object/public/artwork/products/13oz-vinyl-banner/1.jpg"],
  importedAt: "2026-12-29T12:00:00.000Z",
  actorId: "user-1",
};

describe("captureVariants", () => {
  it("keeps valid rows and exactly one default", () => {
    const rows = captureVariants(body({ variants: [{ unit_cost: 5, quantity: 0 }, { unit_cost: Number.NaN }, { unit_cost: 4, quantity: 500, is_default: true }, { unit_cost: -1 }] }));
    expect(rows.map((r) => [r.quantity, r.unitCost, r.isDefault])).toEqual([[1, 5, false], [500, 4, true]]);
    expect(captureVariants(body({ variants: [{ unit_cost: 1 }, { unit_cost: 2 }] })).map((r) => r.isDefault)).toEqual([true, false]);
  });
});

describe("captureToProductRow", () => {
  it("creates a flat draft priced from a single per-piece cost", () => {
    const { row } = captureToProductRow(body(), ctx);
    expect(row).toMatchObject({
      name: "13oz Vinyl Banner",
      sku: ctx.sku,
      slug: ctx.slug,
      status: "draft",
      active: false,
      category: "banners",
      tagline: "Outdoor banner",
      description: null,
      vendor: "b2sign",
      vendor_sku: "BN-13",
      vendor_product_url: "https://www.b2sign.com/banners/13oz",
      pricing_method: "flat",
      markup_pct: 75,
      rounding_rule: "charm_99",
      base_cost: 10,
      base_price: 17.99,
      image_url: ctx.imageUrls[0],
      photo_gallery: ctx.imageUrls,
      specifications: [{ label: "Material", value: "13oz vinyl" }],
    });
    expect(row.import_sources).toEqual([{ type: "extension_capture", url: "https://www.b2sign.com/banners/13oz", imported_at: ctx.importedAt, capture_id: "cap-1" }]);
  });

  it("keeps the vendor's copy out of customer-facing columns", () => {
    const { row } = captureToProductRow(body(), ctx);
    expect(row.description).toBeNull();
    expect(row.short_description).toBeNull();
    const meta = row.meta as { capture: { captured_description: string; lead_time_days: number; images: unknown[] } };
    expect(meta.capture.captured_description).toBe("Vendor marketing copy.");
    expect(meta.capture.lead_time_days).toBe(3);
    expect(meta.capture.images).toEqual([{ source: "https://cdn.b2sign.com/a.jpg", alt: "Banner", image_source: "scraped_reference" }]);
  });

  it("prices a quantity table as run sizes, without guessing a flat price", () => {
    const { row, variants } = captureToProductRow(body({ variants: [{ label: "250", quantity: 250, unit_cost: 0.08 }, { label: "500", quantity: 500, unit_cost: 0.05, is_default: true }] }), ctx);
    expect(row.pricing_method).toBe("run_size");
    expect(row.base_price).toBeNull();
    expect(row.base_cost).toBe(0.05);
    expect(variants).toHaveLength(2);
  });

  it("handles a capture with no cost", () => {
    const { row } = captureToProductRow(body({ variants: [], images: [], category_id: null }), { ...ctx, category: null, imageUrls: [] });
    expect(row).toMatchObject({ pricing_method: "flat", base_cost: 0, base_price: null, category: "uncategorized", image_url: null });
  });
});

describe("captureVendorPriceRows", () => {
  it("writes runs with totals and spec labels", () => {
    const variants = captureVariants(body({ variants: [{ label: "500 / Gloss", quantity: 500, unit_cost: 0.0512, spec: { Finish: "Gloss", Stock: "16pt" } }] }));
    const [line] = captureVendorPriceRows(variants, { productId: "p1", vendor: "4over", vendorSku: "BC-16", importedAt: ctx.importedAt });
    expect(line).toMatchObject({
      product_id: "p1",
      vendor: "4over",
      vendor_sku: "BC-16",
      vendor_product_name: "500 / Gloss",
      pricing_method: "run_size",
      run_qty: 500,
      run_total: 25.6,
      price_each: 0.0512,
      stock: "Gloss / 16pt",
      other_specs: "Finish: Gloss · Stock: 16pt",
      imported_at: ctx.importedAt,
    });
    expect(specText({})).toBeNull();
  });
});
