// ─── Wall Studio domain types ───────────────────────────────────────────────

export type WsCategory =
  | "wallpaper"
  | "wall_wrap"
  | "wall_panel"
  | "roman_clay"
  | "venetian_plaster"
  | "cladding"
  | "window_film";
export type WsBlendMode = "multiply" | "normal";

/** A catalog design (row of ws_products, or the client-side shape). */
export type WsProduct = {
  id: string;
  slug: string;
  name: string;
  category: WsCategory;
  price_per_sqft: number;
  install_rate_per_sqft: number;
  accent_hex: string;
  blend_mode: WsBlendMode;
  repeat_pattern: boolean;
  tile_url: string | null;
  tile_svg: string | null;
  active: boolean;
  /** Look tag for the style filter (see WS_STYLES). */
  style?: string | null;
  /** One-line description shown on the design card. */
  description?: string | null;
};

/** Categories in display order, with a short line for chips and tooltips. */
export const WS_CATEGORIES: ReadonlyArray<{ value: WsCategory; label: string; blurb: string }> = [
  { value: "wallpaper", label: "Wallpaper", blurb: "Printed patterns and textures" },
  { value: "wall_wrap", label: "Wall wrap", blurb: "Large-format vinyl, stone and murals" },
  { value: "wall_panel", label: "Wall panels", blurb: "Fluted, slat, moulding and 3D panels" },
  { value: "roman_clay", label: "Roman clay", blurb: "Soft, matte lime-clay finish" },
  { value: "venetian_plaster", label: "Venetian plaster", blurb: "Polished marble-like plaster" },
  { value: "cladding", label: "Cladding", blurb: "Brick, stone, wood and metal" },
  { value: "window_film", label: "Window film", blurb: "Frosted and decorative glass film" },
];

/** Human-facing category labels (used for chips + install-rate lookup by label). */
export const WS_CATEGORY_LABEL: Record<WsCategory, string> = Object.fromEntries(
  WS_CATEGORIES.map((c) => [c.value, c.label]),
) as Record<WsCategory, string>;

/** Style tags, in filter-chip order. */
export const WS_STYLES = ["Minimal", "Modern", "Organic", "Classic", "Luxe", "Bold", "Industrial", "Coastal"] as const;

/** A fractional point (0..1) within the visualizer stage. */
export type Corner = { x: number; y: number };

/** A freeform cutout — a polygon of fractional stage points. Never affects price. */
export type Cutout = { pts: Corner[] };

/** A line in the cart: a design sized to a wall. */
export type WsCartItem = {
  productId: string;
  w: number; // wall width, ft
  h: number; // wall height, ft
  sqft: number; // billed sqft = max(raw, min_sqft)
};

// ─── Pricing ─────────────────────────────────────────────────────────────────

export type InstallLocation = "int" | "ext";
export type SurfaceCondition = "good" | "textured" | "damaged";

/** User-selected job factors for the installation quote. */
export type InstallFactors = {
  location: InstallLocation;
  condition: SurfaceCondition;
  obstacles: number;
  miles: number;
  removal: boolean;
  cleaning: boolean;
  access: boolean;
  rush: boolean;
};

export type InstallLine = { label: string; amount: number };
export type InstallEstimate = { lines: InstallLine[]; total: number };

/**
 * All pricing constants — sourced from ws_pricing_rules so rates are editable
 * without a deploy. `DEFAULT_PRICING_RULES` (in pricing.ts) holds the v1 seed.
 */
export type PricingRules = {
  minSqft: number;
  installBaseRates: Record<WsCategory, number>;
  heightLadderThreshold: number;
  heightLadderPct: number;
  heightLiftThreshold: number;
  heightLiftPct: number;
  heightLiftFlat: number;
  exteriorPct: number;
  texturedPct: number;
  repairPct: number;
  repairFlat: number;
  removalPerSqft: number;
  cleaningPerSqft: number;
  obstacleEach: number;
  accessFlat: number;
  travelFreeMiles: number;
  travelPerMile: number;
  rushPct: number;
  rushWindowDays: number;
  serviceFloor: number;
};

/** Inputs to the installation computation (derived from the cart or visualizer). */
export type InstallInputs = {
  sqft: number;
  maxHeightFt: number;
  blendedBaseRate: number;
  factors: InstallFactors;
};
