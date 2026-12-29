import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { describe, expect, it } from "vitest";

import {
  AiProductSchema,
  imageExtension,
  isPrivateAddress,
  isPrivateHost,
  normalizeAiProduct,
  parseImportUrl,
  priceAppearsIn,
  selectImageUrls,
  slugify,
  toStoredOption,
  uniqueValue,
  vendorFromUrl,
  type AiProduct,
} from "./ai-import";

const listing = (over: Partial<AiProduct> = {}): AiProduct => ({
  name: "13oz Vinyl Banner",
  tagline: "Tough outdoor banner",
  short_description: "Full-color banner for events.",
  description: "A durable banner.\n\n- Hemmed\n- Grommets",
  category: "Banners",
  product_type: "banner",
  tags: ["Banner", "banner", " outdoor "],
  features: [{ title: "Weatherproof", description: "Rated for outdoor use" }, { title: " ", description: null }],
  specifications: [{ label: "Material", value: "13oz vinyl" }, { label: "", value: "x" }],
  faqs: [{ question: "Waterproof?", answer: "Yes." }],
  tips: ["Use 150 dpi artwork", ""],
  sizes: [{ label: "2x4 ft", value: null, price_delta: null, note: null }],
  materials: [{ label: "18oz", value: "18oz", price_delta: 12, note: "Blockout" }],
  print_options: [],
  finishing_options: [{ label: "Grommets", value: null, price_delta: 0, note: null }],
  turnaround_times: [],
  file_upload_requirements: { min_dpi: 150, color_mode: "CMYK", formats: [".PDF", "png", "pdf"], notes: [] },
  seo_title: "Vinyl Banners",
  seo_description: "Custom vinyl banners.",
  image_indexes: [2, 0, 2, 99],
  vendor_name: "Acme Wholesale",
  vendor_sku: "BN-13",
  vendor_cost: { amount: 12.5, quantity: 1, evidence: "$12.50 each" },
  designer_surface: { label: "Front", width_in: 24, height_in: 48, shape: "rect" },
  ...over,
});

const ctx = {
  url: "https://www.4over.com/banners/13oz",
  sku: "13oz-vinyl-banner",
  slug: "13oz-vinyl-banner",
  model: "claude-sonnet-5-5",
  importedAt: "2026-12-29T00:00:00.000Z",
  pageEvidence: ["Price: $12.50 each for 1 banner"],
  imageUrls: ["https://cdn/x/1.jpg", "https://cdn/x/2.jpg"],
};

describe("url guard", () => {
  it("accepts public http(s) only", () => {
    expect(parseImportUrl("https://example.com/p")?.hostname).toBe("example.com");
    expect(parseImportUrl("ftp://example.com")).toBeNull();
    expect(parseImportUrl("http://localhost:3000")).toBeNull();
    expect(parseImportUrl("http://10.0.0.5/")).toBeNull();
    expect(parseImportUrl("http://[::1]/")).toBeNull();
    expect(parseImportUrl("http://user:pw@example.com/")).toBeNull();
    expect(parseImportUrl("not a url")).toBeNull();
    expect(parseImportUrl(42)).toBeNull();
  });

  it("knows private ranges", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:10.0.0.1"]) {
      expect(isPrivateAddress(ip), ip).toBe(true);
    }
    for (const ip of ["8.8.8.8", "172.32.0.1", "2606:4700::1111"]) expect(isPrivateAddress(ip), ip).toBe(false);
    expect(isPrivateHost("intranet")).toBe(true);
    expect(isPrivateHost("printer.local")).toBe(true);
    expect(isPrivateHost("shop.example.com")).toBe(false);
  });
});

describe("helpers", () => {
  it("slugifies and finds a unique value", () => {
    expect(slugify("Café 13oz Banner!")).toBe("cafe-13oz-banner");
    expect(uniqueValue("banner", new Set(["banner", "banner-2"]))).toBe("banner-3");
    expect(uniqueValue("", new Set())).toBe("product");
  });

  it("maps vendors from the host", () => {
    expect(vendorFromUrl("https://www.4over.com/x")).toBe("4over");
    expect(vendorFromUrl("https://b2sign.com/x")).toBe("b2sign");
    expect(vendorFromUrl("https://other.com/x")).toBe("in_house");
  });

  it("finds a printed price", () => {
    expect(priceAppearsIn(12.5, ["Only $12.50 each"])).toBe(true);
    expect(priceAppearsIn(1234, ["Total 1,234.00"])).toBe(true);
    expect(priceAppearsIn(20, ["500 cards for $20"])).toBe(true);
    expect(priceAppearsIn(20, ["Call for pricing, 120 sizes"])).toBe(false);
    expect(priceAppearsIn(9.99, ["$19.99"])).toBe(false);
    expect(priceAppearsIn(0, ["0"])).toBe(false);
  });

  it("selects images by index, deduped, with a fallback", () => {
    const candidates = [{ url: "a", alt: "" }, { url: "b", alt: "" }, { url: "c", alt: "" }, { url: "d", alt: "" }];
    expect(selectImageUrls([2, 0, 2, 99], candidates)).toEqual(["c", "a"]);
    expect(selectImageUrls([], candidates)).toEqual(["a", "b", "c"]);
    expect(selectImageUrls([0, 1, 2, 3], candidates, 2)).toEqual(["a", "b"]);
  });

  it("only allows raster images", () => {
    expect(imageExtension("image/jpeg; charset=binary")).toBe("jpg");
    expect(imageExtension("image/webp")).toBe("webp");
    expect(imageExtension("image/svg+xml")).toBeNull();
    expect(imageExtension("text/html")).toBeNull();
  });

  it("stores label-only options as strings", () => {
    expect(toStoredOption({ label: " 2x4 ", value: null, price_delta: null, note: null })).toBe("2x4");
    expect(toStoredOption({ label: "Grommets", value: null, price_delta: 0, note: null })).toBe("Grommets");
    expect(toStoredOption({ label: "18oz", value: "18oz", price_delta: 12, note: "Blockout" })).toEqual({ label: "18oz", value: "18oz", price_delta: 12, note: "Blockout" });
    expect(toStoredOption({ label: " ", value: "x", price_delta: null, note: null })).toBeNull();
  });
});

describe("normalizeAiProduct", () => {
  it("maps the listing onto a draft product", () => {
    const { row, cost } = normalizeAiProduct(listing(), ctx);
    expect(row.status).toBe("draft");
    expect(row.active).toBe(false);
    expect(row.category).toBe("banners");
    expect(row.tags).toEqual(["banner", "outdoor"]);
    expect(row.features).toEqual([{ title: "Weatherproof", description: "Rated for outdoor use" }]);
    expect(row.specifications).toEqual([{ label: "Material", value: "13oz vinyl" }]);
    expect(row.tips).toEqual(["Use 150 dpi artwork"]);
    expect(row.sizes).toEqual(["2x4 ft"]);
    expect(row.materials).toEqual([{ label: "18oz", value: "18oz", price_delta: 12, note: "Blockout" }]);
    expect(row.file_upload_requirements).toEqual({ min_dpi: 150, color_mode: "cmyk", formats: ["pdf", "png"] });
    expect(row.image_url).toBe("https://cdn/x/1.jpg");
    expect(row.photo_gallery).toEqual(ctx.imageUrls);
    expect(row.vendor).toBe("4over");
    expect(row.vendor_product_url).toBe(ctx.url);
    expect(row.import_sources).toEqual([{ type: "ai_url", url: ctx.url, imported_at: ctx.importedAt, model: "claude-sonnet-5-5" }]);
    expect(row.designer_surfaces).toEqual([{ key: "front", label: "Front", width: 24, height: 48, unit: "in", shape: "rect" }]);
    expect(cost?.unitCost).toBe(12.5);
    expect(row.base_cost).toBe(12.5);
    expect(row.base_price).toBe(21.99);
  });

  it("drops a cost that isn't on the page", () => {
    const { row, cost } = normalizeAiProduct(listing({ vendor_cost: { amount: 14, quantity: 1, evidence: "$14" } }), ctx);
    expect(cost).toBeNull();
    expect(row.base_cost).toBe(0);
    expect(row.base_price).toBeNull();
  });

  it("doesn't set a retail price from a pack price", () => {
    const { row, cost } = normalizeAiProduct(listing({ vendor_cost: { amount: 12.5, quantity: 500, evidence: "500 for $12.50" } }), ctx);
    expect(cost?.unitCost).toBe(0.025);
    expect(row.base_price).toBeNull();
  });

  it("ignores impossible designer sizes and no images", () => {
    const { row } = normalizeAiProduct(listing({ designer_surface: { label: "x", width_in: 0, height_in: 10, shape: "rect" }, category: null }), { ...ctx, imageUrls: [] });
    expect(row.designer_surfaces).toEqual([]);
    expect(row.image_url).toBeNull();
    expect(row.category).toBe("uncategorized");
  });

  it("the schema converts to a structured-output format", () => {
    const format = zodOutputFormat(AiProductSchema) as unknown as { type: string; schema: { type: string; required: string[] } };
    expect(format.type).toBe("json_schema");
    expect(format.schema.required).toContain("vendor_cost");
  });

  it("the schema rejects a malformed answer", () => {
    expect(AiProductSchema.safeParse({ name: "x" }).success).toBe(false);
    expect(AiProductSchema.safeParse(listing()).success).toBe(true);
  });
});
