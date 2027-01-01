// The homepage wall scene's swatch list (pure, so it can be tested without the
// server loaders in lib/home/home-v2.ts).

import { WALL_SCENE_EXTRAS, WALL_WRAP_DESIGNS, wrapDesignImage, wrapDesignThumb } from "@/components/home-v2/wall-scene-extras";
import { tileDataUri } from "@/lib/wall-studio/tiles";
import type { WsProduct } from "@/lib/wall-studio/types";

/**
 * A design for the wall scene. "studio" designs are live Wall Studio products
 * with their own per-sq-ft price; "sample" ones are local stand-ins (the
 * shop's wrap designs not yet live in Wall Studio, then the drawn extras in
 * components/home-v2/wall-scene-extras), priced "from" the lowest live price
 * of their kind, or null when there is none.
 */
export type V2WallDesign = {
  slug: string;
  name: string;
  kind: "wallpaper" | "wrap";
  source: "studio" | "sample";
  pricePerSqft: number | null;
  /** The image on the wall: a pattern tile or one full-wall image. */
  tile: string;
  /** A small image for the swatch button (the tile itself when that's already small). */
  swatch: string;
  repeat: boolean;
  /** The pattern tile's own width in px (from the SVG), to scale it on the wall. */
  tileWidth: number | null;
};

/**
 * Swatches per group in the wall scene: live designs first, then the shop's
 * own wrap designs, then drawn samples. Ten, so all seven wrap designs fit
 * beside the live wraps.
 */
export const WALL_PER_KIND = 10;

/** An SVG's own width attribute, or null (Storage images, unitless/percent widths). */
function svgWidth(svg: string | null): number | null {
  const m = svg?.match(/<svg\b[^>]*?\swidth="(\d+(?:\.\d+)?)(?:px)?"/);
  const w = m ? Number(m[1]) : NaN;
  return w > 0 ? w : null;
}

/**
 * Wall scene swatches: every live Wall Studio wrap and wallpaper design
 * (window film, panels, plaster, clay and cladding are left out; the home
 * scene only has wrap and wallpaper swatches), grouped by that category; then, for wraps, the shop's wrap designs that aren't live yet
 * (local WebP copies); then the drawn samples, up to WALL_PER_KIND per group.
 * Stand-ins are priced "from" the cheapest live design of the same kind.
 * A wrap design whose ws_products row goes live shows as that row, with the
 * local thumbnail kept for its swatch.
 */
export function wallScene(studio: WsProduct[]): V2WallDesign[] {
  const thumbs = new Map(WALL_WRAP_DESIGNS.map((d) => [d.slug, wrapDesignThumb(d.slug)]));
  const live = studio.flatMap<V2WallDesign>((p) => {
    if (!p.active || (p.category !== "wall_wrap" && p.category !== "wallpaper")) return [];
    const tile = p.tile_svg ? tileDataUri(p.tile_svg) : p.tile_url;
    if (!tile) return [];
    const kind = p.category === "wall_wrap" ? "wrap" : "wallpaper";
    return [{ slug: p.slug, name: p.name, kind, source: "studio", pricePerSqft: p.price_per_sqft, tile, swatch: thumbs.get(p.slug) ?? tile, repeat: p.repeat_pattern, tileWidth: svgWidth(p.tile_svg) }];
  });

  const out: V2WallDesign[] = [];
  for (const kind of ["wrap", "wallpaper"] as const) {
    const own = live.filter((d) => d.kind === kind);
    const prices = own.map((d) => d.pricePerSqft).filter((n): n is number => n != null && Number.isFinite(n) && n > 0);
    const from = prices.length ? Math.min(...prices) : null;
    const isLive = (slug: string) => own.some((d) => d.slug === slug);
    const designs = (kind === "wrap" ? WALL_WRAP_DESIGNS : []).filter((x) => !isLive(x.slug)).map<V2WallDesign>((x) => ({
      slug: x.slug,
      name: x.name,
      kind,
      source: "sample",
      pricePerSqft: from,
      tile: wrapDesignImage(x.slug),
      swatch: wrapDesignThumb(x.slug),
      repeat: false,
      tileWidth: null,
    }));
    const samples = WALL_SCENE_EXTRAS.filter((x) => x.kind === kind && !isLive(x.slug)).map<V2WallDesign>((x) => {
      const tile = tileDataUri(x.svg);
      return { slug: x.slug, name: x.name, kind, source: "sample", pricePerSqft: from, tile, swatch: tile, repeat: x.repeat, tileWidth: svgWidth(x.svg) };
    });
    out.push(...[...own, ...designs, ...samples].slice(0, WALL_PER_KIND));
  }
  return out;
}
