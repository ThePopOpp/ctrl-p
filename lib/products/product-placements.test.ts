import { describe, expect, it } from "vitest";

import {
  PUBLIC_PRODUCT_COLUMNS,
  cleanPlacementPatch,
  isMissingProductIdColumn,
  placementTarget,
  productFlatRetail,
  productImageUrls,
  productPlacementBlocker,
  productSpecTable,
  publicCardFromProduct,
  type PublicProductRow,
} from "./product-placements";
import { findConfidentialLeak, resolvePlacement } from "./shape";
import type { PlacementRow } from "./types";

const product = (over: Partial<PublicProductRow> = {}): PublicProductRow => ({
  id: "p1",
  slug: "vinyl-banner",
  name: "13oz Vinyl Banner",
  category: "banners",
  tagline: "Tough outdoor banner",
  short_description: "Full-color banner.",
  description: "Long copy",
  image_url: "https://cdn.example/a.jpg",
  photo_gallery: ["https://cdn.example/a.jpg", { url: "https://cdn.example/b.jpg" }, { src: "https://cdn.example/c.jpg" }, 5],
  specifications: [{ label: "Material", value: "13oz vinyl" }, { label: "", value: "x" }],
  base_price: "49.99",
  sale_price: null,
  sale_pct: null,
  sale_starts_at: null,
  sale_ends_at: null,
  pricing_method: "flat",
  seo_title: null,
  seo_description: null,
  active: true,
  status: "active",
  deleted_at: null,
  ...over,
});

const now = new Date("2026-12-29T12:00:00Z");

describe("public product shape", () => {
  it("never selects cost, markup or vendor columns", () => {
    const cols = PUBLIC_PRODUCT_COLUMNS.split(",").map((c) => c.trim());
    for (const banned of ["base_cost", "markup_pct", "vendor", "vendor_sku", "vendor_product_url", "meta", "import_sources", "rounding_rule"]) {
      expect(cols).not.toContain(banned);
    }
  });

  it("maps a product onto PublicCard with retail only", () => {
    const card = publicCardFromProduct(product(), { categoryName: "Banners", now });
    expect(card).toMatchObject({ id: "p1", title: "13oz Vinyl Banner", subtitle: "Tough outdoor banner", slug: "vinyl-banner", startingAtRetail: 49.99 });
    expect(card.category).toEqual({ id: "banners", slug: "banners", name: "Banners" });
    expect(card.images.map((i) => i.url)).toEqual(["https://cdn.example/a.jpg", "https://cdn.example/b.jpg", "https://cdn.example/c.jpg"]);
    expect(card.featuredImage?.isPrimary).toBe(true);
    expect(card.specTable).toEqual({ Material: "13oz vinyl" });
    expect(card.variants).toHaveLength(1);
    expect(findConfidentialLeak({ ...card, extra: { ...product(), base_cost: undefined } })).toBeNull();
    expect(findConfidentialLeak(card)).toBeNull();
  });

  it("applies a live sale and ignores an ended one", () => {
    expect(productFlatRetail(product({ sale_pct: 20 }), now)).toBe(39.99);
    expect(productFlatRetail(product({ sale_price: 30 }), now)).toBe(30);
    expect(productFlatRetail(product({ sale_price: 30, sale_ends_at: "2026-12-01T00:00:00Z" }), now)).toBe(49.99);
    expect(productFlatRetail(product({ base_price: null }), now)).toBeNull();
  });

  it("uses the server from-price for matrix products", () => {
    expect(publicCardFromProduct(product({ pricing_method: "run_size", base_price: null }), { fromPrice: 12.5, now }).startingAtRetail).toBe(12.5);
    const quote = publicCardFromProduct(product({ pricing_method: "sq_in", base_price: null }), { now });
    expect(quote.startingAtRetail).toBeNull();
    expect(quote.variants).toEqual([]);
  });

  it("reads gallery and spec variants", () => {
    expect(productImageUrls({ image_url: null, photo_gallery: null })).toEqual([]);
    expect(productSpecTable({ Size: "3x6 ft", Empty: "" })).toEqual({ Size: "3x6 ft" });
  });

  it("resolves through the shared placement overrides", () => {
    const card = publicCardFromProduct(product(), { now });
    const row = { id: "pl1", card_id: "p1", slot_id: "s", context_id: null, display_mode: "tile", sort_order: 0, title_override: "Banner sale", subtitle_override: null, image_override_id: null, variant_id: null, cta_label: null, cta_href: null, badge_text: "New", starts_at: null, ends_at: null, is_active: true } as PlacementRow;
    const resolved = resolvePlacement(row, card);
    expect(resolved).toMatchObject({ title: "Banner sale", price: 49.99, ctaHref: "/shop/vinyl-banner", badgeText: "New" });
  });
});

describe("product placement rules", () => {
  const slot = { label: "Homepage featured grid", audience: "public" as const, is_active: true };

  it("classifies the target", () => {
    expect(placementTarget({ card_id: null, product_id: "p" })).toEqual({ kind: "product", id: "p" });
    expect(placementTarget({ card_id: "c" })).toEqual({ kind: "card", id: "c" });
    expect(placementTarget({})).toBeNull();
  });

  it("needs a live product for public slots", () => {
    expect(productPlacementBlocker(slot, product())).toBeNull();
    expect(productPlacementBlocker(slot, product({ active: false, status: "draft" }))?.code).toBe("product_not_live");
    expect(productPlacementBlocker({ ...slot, audience: "staff" }, product({ active: false }))).toBeNull();
    expect(productPlacementBlocker(slot, product({ deleted_at: "2026-01-01" }))?.code).toBe("product_deleted");
    expect(productPlacementBlocker({ ...slot, is_active: false }, product())?.code).toBe("slot_inactive");
  });

  it("cleans a placement patch", () => {
    expect(cleanPlacementPatch({ title_override: "  ", badge_text: " Hot ", image_override_id: "x", is_active: 1, starts_at: "" })).toEqual({
      patch: { title_override: null, badge_text: "Hot", is_active: true, starts_at: null },
    });
    expect(cleanPlacementPatch({ cta_href: "javascript:alert(1)" })).toHaveProperty("error");
    expect(cleanPlacementPatch({ starts_at: "2026-12-10", ends_at: "2026-12-01" })).toHaveProperty("error");
    expect(cleanPlacementPatch({ sort_order: "x" })).toHaveProperty("error");
  });

  it("recognises the pre-migration error", () => {
    expect(isMissingProductIdColumn({ code: "42703", message: 'column card_placements.product_id does not exist' })).toBe(true);
    expect(isMissingProductIdColumn({ code: "PGRST204", message: "Could not find the 'product_id' column of 'card_placements' in the schema cache" })).toBe(true);
    expect(isMissingProductIdColumn({ message: "permission denied" })).toBe(false);
    expect(isMissingProductIdColumn(null)).toBe(false);
  });
});
