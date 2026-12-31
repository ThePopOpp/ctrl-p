// Extra designs for the homepage wall scene, drawn in code (original SVGs).
// Wall Studio's live catalog (ws_products) only has a handful of wall designs,
// so these fill out the swatch row. They are previews of the kind of thing the
// shop prints, not Wall Studio products: lib/home/home-v2.ts shows them after
// the live designs and the shop's own wrap designs (WALL_WRAP_DESIGNS below),
// with the lowest live per-sq-ft price of their kind as a "from" price, and
// drops them as the real catalog grows.

export type WallSceneExtra = {
  slug: string;
  name: string;
  kind: "wallpaper" | "wrap";
  /** Repeating pattern tile (wallpaper) or one full-wall image (mural wrap). */
  repeat: boolean;
  svg: string;
};

/**
 * The shop's own full-wall wrap designs (docs/products/Wall Wraps/Wall Wrap
 * Scene/Wall-Wraps), as local WebPs in public/home-v2/wall-scene/designs:
 * `<slug>.webp` (1600 wide) and `<slug>-thumb.webp` (swatch). Each has a
 * ws_products row with the same slug and the same image in Storage
 * (artwork/products/wall-wraps), added inactive. Until a row is activated in
 * the Wall Studio admin, this local copy stands in for it on the homepage; once it
 * is live, wallScene() shows the row (with its own price) and keeps only the
 * local thumbnail for the swatch.
 */
export type WallWrapDesign = { slug: string; name: string };

export const WALL_WRAP_DESIGNS: WallWrapDesign[] = [
  { slug: "eucalyptus-watercolor", name: "Eucalyptus Watercolor" },
  { slug: "navy-gold-geometric", name: "Navy & Gold Geometric" },
  { slug: "lime-speed-stripes", name: "Lime Speed Stripes" },
  { slug: "coffee-roastery-mural", name: "Coffee Roastery Mural" },
  { slug: "terrazzo-confetti", name: "Terrazzo Confetti" },
  { slug: "navy-deco-fans", name: "Navy Deco Fans" },
  { slug: "sunset-ridges-mural", name: "Sunset Ridges Mural" },
];

const DESIGNS_DIR = "/home-v2/wall-scene/designs";
export const wrapDesignImage = (slug: string) => `${DESIGNS_DIR}/${slug}.webp`;
export const wrapDesignThumb = (slug: string) => `${DESIGNS_DIR}/${slug}-thumb.webp`;

const svg = (w: number, h: number, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;

const leaf = (x: number, y: number, deg: number) =>
  `<ellipse cx="${x}" cy="${y}" rx="7.5" ry="3" transform="rotate(${deg} ${x} ${y})"/>`;

export const WALL_SCENE_EXTRAS: WallSceneExtra[] = [
  {
    slug: "sample-olive-sprig",
    name: "Olive Sprig",
    kind: "wallpaper",
    repeat: true,
    svg: svg(
      120,
      120,
      `<rect width="120" height="120" fill="#f3efe6"/>` +
        `<g fill="none" stroke="#3f6b55" stroke-width="2" stroke-linecap="round"><path d="M14 56 Q28 34 46 12"/><path d="M74 116 Q88 94 106 72"/></g>` +
        `<g fill="#7fa58c">${leaf(22, 40, -20)}${leaf(30, 46, 70)}${leaf(30, 29, -25)}${leaf(39, 34, 65)}${leaf(39, 19, -30)}${leaf(47, 24, 60)}</g>` +
        `<g fill="#5d8a70">${leaf(82, 100, -20)}${leaf(90, 106, 70)}${leaf(90, 89, -25)}${leaf(99, 94, 65)}${leaf(99, 79, -30)}${leaf(107, 84, 60)}</g>`,
    ),
  },
  {
    slug: "sample-gilded-ogee",
    name: "Gilded Ogee",
    kind: "wallpaper",
    repeat: true,
    svg: svg(
      120,
      120,
      `<rect width="120" height="120" fill="#f6f1e3"/>` +
        `<g fill="none" stroke="#b8924a" stroke-width="2"><path d="M60 0 C60 30 0 30 0 60 C0 90 60 90 60 120"/><path d="M60 0 C60 30 120 30 120 60 C120 90 60 90 60 120"/></g>` +
        `<g fill="#b8924a"><circle cx="60" cy="60" r="5"/><circle cx="0" cy="0" r="5"/><circle cx="120" cy="0" r="5"/><circle cx="0" cy="120" r="5"/><circle cx="120" cy="120" r="5"/></g>` +
        `<g fill="#d9c18f"><circle cx="60" cy="47" r="2.2"/><circle cx="60" cy="73" r="2.2"/><circle cx="47" cy="60" r="2.2"/><circle cx="73" cy="60" r="2.2"/></g>`,
    ),
  },
  {
    slug: "sample-clay-scallop",
    name: "Clay Scallop",
    kind: "wallpaper",
    repeat: true,
    svg: svg(
      60,
      60,
      `<rect width="60" height="60" fill="#f3e6da"/>` +
        `<g fill="none" stroke="#c26a43" stroke-width="2.4"><path d="M0 30 A15 15 0 0 1 30 30 A15 15 0 0 1 60 30"/><path d="M-15 60 A15 15 0 0 1 15 60 A15 15 0 0 1 45 60 A15 15 0 0 1 75 60"/></g>` +
        `<g fill="#e2a27f"><circle cx="15" cy="24" r="2"/><circle cx="45" cy="24" r="2"/><circle cx="0" cy="54" r="2"/><circle cx="30" cy="54" r="2"/><circle cx="60" cy="54" r="2"/></g>`,
    ),
  },
  {
    slug: "sample-sage-pinstripe",
    name: "Sage Pinstripe",
    kind: "wallpaper",
    repeat: true,
    svg: svg(
      48,
      48,
      `<rect width="48" height="48" fill="#e3e9de"/><rect x="21" width="6" height="48" fill="#9db29a"/><rect x="5" width="1.5" height="48" fill="#b9c8b5"/><rect x="41.5" width="1.5" height="48" fill="#b9c8b5"/>`,
    ),
  },
  {
    slug: "sample-blue-ridge",
    name: "Blue Ridge Mural",
    kind: "wrap",
    repeat: false,
    svg: svg(
      900,
      400,
      `<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d7e4ec"/><stop offset="1" stop-color="#f7efe2"/></linearGradient></defs>` +
        `<rect width="900" height="400" fill="url(#s)"/><circle cx="640" cy="120" r="46" fill="#fbe7c4"/>` +
        `<path d="M0 230 L110 160 L200 210 L330 120 L460 200 L560 150 L690 215 L800 165 L900 205 L900 400 L0 400 Z" fill="#a9bfcf"/>` +
        `<path d="M0 280 L130 215 L250 265 L380 190 L520 270 L650 220 L780 280 L900 240 L900 400 L0 400 Z" fill="#7a97ae"/>` +
        `<path d="M0 330 L160 270 L300 320 L450 260 L600 330 L740 285 L900 335 L900 400 L0 400 Z" fill="#4d6d88"/>` +
        `<path d="M0 375 L190 330 L360 370 L540 325 L720 372 L900 340 L900 400 L0 400 Z" fill="#2f4a63"/>`,
    ),
  },
  {
    slug: "sample-mid-century",
    name: "Mid-Century Shapes",
    kind: "wrap",
    repeat: false,
    svg: svg(
      900,
      400,
      `<rect width="900" height="400" fill="#efe3d0"/>` +
        `<circle cx="190" cy="170" r="120" fill="#d9894f"/><path d="M330 400 L330 250 A110 110 0 0 1 550 250 L550 400 Z" fill="#2f5d62"/>` +
        `<rect x="600" y="70" width="170" height="210" fill="#e2b84f"/><path d="M640 400 A120 120 0 0 1 880 400 Z" fill="#a3412f"/>` +
        `<circle cx="470" cy="110" r="38" fill="#a3412f"/><path d="M40 360 L290 360 M60 380 L250 380" stroke="#2f5d62" stroke-width="8" stroke-linecap="round"/>` +
        `<g fill="#2f5d62"><circle cx="660" cy="110" r="7"/><circle cx="700" cy="110" r="7"/><circle cx="740" cy="110" r="7"/><circle cx="660" cy="150" r="7"/><circle cx="700" cy="150" r="7"/><circle cx="740" cy="150" r="7"/></g>`,
    ),
  },
  {
    slug: "sample-coastal-haze",
    name: "Coastal Haze Mural",
    kind: "wrap",
    repeat: false,
    svg: svg(
      900,
      400,
      `<defs><linearGradient id="h" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4c9b3"/><stop offset=".55" stop-color="#f8e6d4"/><stop offset="1" stop-color="#cfe3e0"/></linearGradient></defs>` +
        `<rect width="900" height="400" fill="url(#h)"/><circle cx="260" cy="190" r="70" fill="#f7a986" opacity=".8"/>` +
        `<path d="M0 230 Q110 205 225 230 T450 230 T675 230 T900 230 L900 400 L0 400 Z" fill="#8fc0bb"/>` +
        `<path d="M0 280 Q110 250 225 280 T450 280 T675 280 T900 280 L900 400 L0 400 Z" fill="#5c9c99"/>` +
        `<path d="M0 335 Q110 305 225 335 T450 335 T675 335 T900 335 L900 400 L0 400 Z" fill="#2f6f73"/>`,
    ),
  },
];
