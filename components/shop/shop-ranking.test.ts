import { describe, expect, it } from "vitest";

import { featuredOrder, productPhoto, type RankableProduct } from "./shop-ranking";

const p = (id: string, category: string, photo: boolean, extra: Partial<RankableProduct> = {}): RankableProduct => ({
  id,
  name: id,
  category,
  photo_gallery: photo ? [`https://x.test/${id}.jpg`] : [],
  ...extra,
});

describe("productPhoto", () => {
  it("prefers image_url, then the first gallery entry", () => {
    expect(productPhoto({ image_url: "a.jpg", photo_gallery: ["b.jpg"] })).toBe("a.jpg");
    expect(productPhoto({ image_url: "", photo_gallery: ["b.jpg"] })).toBe("b.jpg");
    expect(productPhoto({ image_url: null, photo_gallery: [{ url: "c.jpg" }] })).toBe("c.jpg");
    expect(productPhoto({ image_url: null, photo_gallery: [] })).toBeNull();
    expect(productPhoto({ image_url: null, photo_gallery: null })).toBeNull();
  });
});

describe("featuredOrder", () => {
  // Alphabetically the hardware comes first, which is what page 1 used to show.
  const catalog = [
    p("10ft hardware", "hardware", false),
    p("10ft booth", "trade-show-booths", false),
    p("aluminum sign", "rigid-signs", true),
    p("banner a", "banners", true),
    p("banner b", "banners", true),
    p("coroplast", "rigid-signs", true),
    p("flag", "flags", true, { featured: true }),
    p("tape", "supplies", false),
    p("tent walls", "tents", false),
  ];

  it("puts products with photos first and accessories without photos last", () => {
    const order = featuredOrder(catalog).map((x) => x.id);
    expect(order[0]).toBe("flag"); // featured with a photo
    expect(order.slice(1, 5).sort()).toEqual(["aluminum sign", "banner a", "banner b", "coroplast"]);
    expect(order.slice(5, 7).sort()).toEqual(["10ft booth", "tent walls"]);
    expect(order.slice(7).sort()).toEqual(["10ft hardware", "tape"]);
  });

  it("takes turns between categories inside a band", () => {
    const order = featuredOrder(catalog).map((x) => x.id);
    // Signs come before banners (department order), and one of each before the second of either.
    expect(order.slice(1, 5)).toEqual(["aluminum sign", "banner a", "coroplast", "banner b"]);
  });

  it("keeps every product exactly once and does not mutate the input", () => {
    const copy = [...catalog];
    const order = featuredOrder(catalog);
    expect(order).toHaveLength(catalog.length);
    expect(new Set(order.map((x) => x.id)).size).toBe(catalog.length);
    expect(catalog).toEqual(copy);
  });
  it("ranks Signs and Yard Signs products as Rigid Signs (one category taking turns)", () => {
    const order = featuredOrder([
      p("yard sign", "yard-signs", true),
      p("a-frame", "signage", true),
      p("banner", "banners", true),
      p("coroplast", "rigid-signs", true),
    ]).map((x) => x.id);
    // All three are "rigid-signs": they lead (Signs first) but alternate with banners.
    expect(order).toEqual(["a-frame", "banner", "coroplast", "yard sign"]);
  });
});
