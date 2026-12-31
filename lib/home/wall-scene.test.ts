import { describe, expect, it } from "vitest";

import { WALL_WRAP_DESIGNS } from "@/components/home-v2/wall-scene-extras";
import { WALL_PER_KIND, wallScene } from "@/lib/home/wall-scene";
import type { WsProduct } from "@/lib/wall-studio/types";

const row = (over: Partial<WsProduct>): WsProduct => ({
  id: over.slug ?? "id",
  slug: "x",
  name: "X",
  category: "wall_wrap",
  price_per_sqft: 8,
  install_rate_per_sqft: 4,
  accent_hex: "#000000",
  blend_mode: "multiply",
  repeat_pattern: true,
  tile_url: null,
  tile_svg: '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="60"></svg>',
  active: true,
  ...over,
});

const live = [
  row({ slug: "carbon", price_per_sqft: 8.5 }),
  row({ slug: "slate", price_per_sqft: 8 }),
  row({ slug: "mural", price_per_sqft: 9.75, repeat_pattern: false }),
  row({ slug: "palm", category: "wallpaper", price_per_sqft: 6.5 }),
  row({ slug: "fstripe", category: "window_film" }),
];

describe("wallScene", () => {
  it("puts live wraps first, then every shop wrap design, before the drawn samples", () => {
    const wraps = wallScene(live).filter((d) => d.kind === "wrap");
    expect(wraps.slice(0, 3).map((d) => d.slug)).toEqual(["carbon", "slate", "mural"]);
    expect(wraps.slice(3, 3 + WALL_WRAP_DESIGNS.length).map((d) => d.slug)).toEqual(WALL_WRAP_DESIGNS.map((d) => d.slug));
    expect(wraps.length).toBeLessThanOrEqual(WALL_PER_KIND);
    expect(wraps.some((d) => d.slug.startsWith("sample-"))).toBe(false);
  });

  it("prices stand-ins from the lowest live price of their kind and uses local images", () => {
    const d = wallScene(live).find((x) => x.slug === "terrazzo-confetti")!;
    expect(d).toMatchObject({ source: "sample", pricePerSqft: 8, repeat: false, tile: "/home-v2/wall-scene/designs/terrazzo-confetti.webp", swatch: "/home-v2/wall-scene/designs/terrazzo-confetti-thumb.webp" });
  });

  it("lets an activated ws_products row take over a local design, keeping the local thumbnail", () => {
    const url = "https://example.test/artwork/products/wall-wraps/terrazzo-confetti.webp";
    const out = wallScene([...live, row({ slug: "terrazzo-confetti", name: "Terrazzo Confetti", price_per_sqft: 9.75, repeat_pattern: false, tile_svg: null, tile_url: url })]);
    const hits = out.filter((x) => x.slug === "terrazzo-confetti");
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ source: "studio", pricePerSqft: 9.75, tile: url, swatch: "/home-v2/wall-scene/designs/terrazzo-confetti-thumb.webp" });
  });

  it("ignores inactive rows and window film; no live price means no price", () => {
    const out = wallScene([row({ slug: "carbon", active: false }), row({ slug: "fstripe", category: "window_film" })]);
    expect(out.some((d) => d.slug === "carbon" || d.slug === "fstripe")).toBe(false);
    expect(out.every((d) => d.pricePerSqft === null)).toBe(true);
  });
});
