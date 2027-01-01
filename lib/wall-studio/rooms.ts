// ─── Sample rooms ────────────────────────────────────────────────────────────
//
// Photo rooms for the homepage wall scene and Wall Studio's visualizer, built
// from docs/products/Wall Wraps/Wall Wrap Scene (scene-1 … scene-4). Each room
// is a 16:9 photo (2720×1530 original) split into WebP layers, 1920 and 960
// wide, bottom to top:
//   room-bottom  the empty room;
//   (the design goes here, multiplied onto the back wall)
//   room-light   the wall's own light as a black-to-grey screen layer (design side only);
//   room-shadow  the owner's shadow pass: furniture shadows and corner shading;
//   room-top     the furniture cut out on transparency.
// Every back wall faces the camera square-on, so it is a plain rectangle,
// measured from the photo (where the wall meets the ceiling, the side walls
// and the top of the skirting board).

import type { Corner } from "@/lib/wall-studio/types";

export type WallRoom = {
  id: string;
  label: string;
  /** What's in the photo, for screen readers. */
  alt: string;
  /** Public folder holding the room-*.webp layers. */
  dir: string;
  /** 320×180 preview for room pickers. */
  thumb: string;
  /**
   * How room-shadow is drawn. "alpha": black with alpha, drawn normally (the
   * living room). "multiply": the same pass stored as grey (255 − alpha) and
   * multiplied on, which compresses without banding.
   */
  shadow: "alpha" | "multiply";
  /** The back wall, as insets in % of the photo (right 0 = runs off the edge). */
  wall: { left: number; top: number; right: number; bottom: number };
  /** Rough real size of that wall, in feet: Wall Studio's starting calibration. */
  feet: { w: number; h: number };
  /** The wall design this room shows first on the homepage (until the shopper picks one). */
  suggest: string;
};

const BASE = "/home-v2/wall-scene";

export const WALL_ROOMS: WallRoom[] = [
  {
    id: "living-room",
    label: "Living room",
    alt: "Living room with a sofa, side table, olive tree and floor lamp",
    dir: BASE,
    thumb: `${BASE}/thumbs/scene-1.webp`,
    shadow: "alpha",
    // x 81 → right edge, y 49 → 1227
    wall: { left: 2.98, top: 3.2, right: 0, bottom: 19.8 },
    feet: { w: 20, h: 9 },
    suggest: "navy-gold-geometric",
  },
  {
    id: "meeting-room",
    label: "Meeting room",
    alt: "Meeting room with a long wooden table, black mesh chairs, a fiddle-leaf fig and a low cabinet",
    dir: `${BASE}/scene-2`,
    thumb: `${BASE}/thumbs/scene-2.webp`,
    shadow: "multiply",
    // x 220 → 2585, y 78 → 1184
    wall: { left: 8.09, top: 5.1, right: 4.96, bottom: 22.61 },
    feet: { w: 20, h: 9.5 },
    suggest: "eucalyptus-watercolor",
  },
  {
    id: "gym",
    label: "Gym",
    alt: "Gym with a dumbbell rack, a weight bench and a row of kettlebells under track lights",
    dir: `${BASE}/scene-3`,
    thumb: `${BASE}/thumbs/scene-3.webp`,
    shadow: "multiply",
    // x 100 → 2617, y 197 (under the ceiling) → 1239; the track-light heads that
    // hang over the wall top are part of room-top.
    wall: { left: 3.68, top: 12.88, right: 3.79, bottom: 19.02 },
    feet: { w: 22, h: 9 },
    suggest: "lime-speed-stripes",
  },
  {
    id: "cafe",
    label: "Café",
    alt: "Café with a long wooden banquette, marble bistro tables, bentwood chairs and trailing plants",
    dir: `${BASE}/scene-4`,
    thumb: `${BASE}/thumbs/scene-4.webp`,
    shadow: "multiply",
    // x 245 → 2504, y 28 → 1221 (top of the white skirting)
    wall: { left: 9.01, top: 1.83, right: 7.94, bottom: 20.2 },
    feet: { w: 18, h: 9.5 },
    suggest: "coffee-roastery-mural",
  },
];

export type RoomLayer = "bottom" | "top" | "light" | "shadow";

/** `src` + `srcSet` for one of a room's layers. */
export function roomLayer(room: WallRoom, layer: RoomLayer): { src: string; srcSet: string } {
  const name = `${room.dir}/room-${layer}`;
  return { src: `${name}.webp`, srcSet: `${name}-960.webp 960w, ${name}.webp 1920w` };
}

/** The back wall as Wall Studio corners (fractions of the photo): TL, TR, BL, BR. */
export function roomWallCorners(room: WallRoom): Corner[] {
  const l = room.wall.left / 100;
  const r = 1 - room.wall.right / 100;
  const t = room.wall.top / 100;
  const b = 1 - room.wall.bottom / 100;
  return [
    { x: l, y: t },
    { x: r, y: t },
    { x: l, y: b },
    { x: r, y: b },
  ];
}
