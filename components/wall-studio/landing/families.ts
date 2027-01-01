// Product families for the Wall Studio landing page (/studio).
//
// Everything numeric here (design counts, "from" prices, install rates) is
// derived from the live catalog (ws_products) and pricing rules
// (ws_pricing_rules). Only the marketing copy and the preferred example
// designs are written by hand; a pick that isn't in the catalog is skipped.

import type { CSSProperties } from "react";

import { tileBackgroundImage } from "@/lib/wall-studio/tiles";
import { WS_CATEGORIES, type PricingRules, type WsCategory, type WsProduct } from "@/lib/wall-studio/types";

type FamilyCopy = {
  /** What it is and where it goes, in one line. */
  line: string;
  /** Kinds of design in the family, shown as small tags. */
  includes: string[];
  /** Preferred example designs (slugs), in order. */
  picks: string[];
};

export const FAMILY_COPY: Record<WsCategory, FamilyCopy> = {
  wallpaper: {
    line: "Printed patterns and textures for bedrooms, powder rooms, nurseries and feature walls.",
    includes: ["Damask", "Grasscloth", "Botanical", "Geometric", "Stripes"],
    picks: ["wp-grasscloth-natural", "wp-damask-ivory", "wp-fern", "herr", "wp-scallop", "deco", "wp-moroccan", "palm"],
  },
  wall_wrap: {
    line: "Large-format printed vinyl (marble, concrete, metal and full murals) for offices, cafés, retail and accent walls.",
    includes: ["Marble", "Concrete", "Metal", "Murals", "Chalkboard"],
    picks: ["ww-calacatta", "ww-forest-mist", "ww-raw-concrete", "coffee-roastery-mural", "ww-nero-marquina", "terrazzo-confetti", "ww-brushed-steel", "ww-color-block"],
  },
  wall_panel: {
    line: "Acoustic slat, fluted, tambour, moulding and 3D panels. Slats are drawn true to size on your wall, from charred Shou Sugi Ban to color-match slats painted to match.",
    includes: ["Acoustic slat", "Shou Sugi Ban", "Color-match slat", "Fluted", "Tambour", "Moulding", "3D"],
    picks: ["wp-slat-oak", "wp-slat-shou-sugi-ban", "wp-slat-match-sage", "wp-fluted-white", "wp-tambour-walnut", "wp-slat-walnut", "wp-wainscot-navy", "wp-pyramid-white"],
  },
  roman_clay: {
    line: "A soft, matte lime-clay finish with cloudy trowel movement for living rooms, bedrooms and entryways.",
    includes: ["Matte", "Hand-troweled look", "Warm neutrals", "Earth tones"],
    picks: ["rc-bone", "rc-terracotta", "rc-sage", "rc-charcoal", "rc-sandstone", "rc-blush", "rc-ochre", "rc-slate"],
  },
  venetian_plaster: {
    line: "Polished, marble-like plaster with depth and sheen for statement walls, lobbies and dining rooms.",
    includes: ["Polished", "Marble veining", "Metallic glaze", "Deep color"],
    picks: ["vp-carrara", "vp-verde", "vp-midnight", "vp-gilded", "vp-travertine", "vp-nero", "vp-rosso", "vp-greige"],
  },
  cladding: {
    line: "Brick, stone, wood and metal looks for fireplaces, bars, storefronts and feature walls.",
    includes: ["Brick", "Ledgerstone", "Limestone", "Shiplap", "Reclaimed wood", "Corrugated metal", "Concrete"],
    picks: ["cl-brick-white", "cl-ledger-desert", "cl-reclaimed", "cl-concrete-panel", "cl-brick-red", "cl-shiplap-white", "cl-corrugated-rust", "cl-limestone"],
  },
  window_film: {
    line: "Frosted and decorative film for privacy on glass doors, office partitions and storefront windows.",
    includes: ["Frosted", "Privacy", "Decorative"],
    picks: ["fstripe", "fdot"],
  },
};

export type Family = {
  category: WsCategory;
  label: string;
  line: string;
  includes: string[];
  count: number;
  /** Lowest design price in the family, per sq ft. */
  fromPrice: number;
  /** Install labor base rate for the family, per sq ft. */
  installRate: number;
  /** The family's designs, example picks first. */
  designs: WsProduct[];
};

/** A family's designs with its preferred picks first, then the rest in catalog order. */
export function orderForShowcase(products: WsProduct[], category: WsCategory): WsProduct[] {
  const inCat = products.filter((p) => p.category === category);
  const picks = FAMILY_COPY[category].picks;
  const rank = (p: WsProduct) => {
    const i = picks.indexOf(p.slug);
    return i === -1 ? picks.length : i;
  };
  // Array.prototype.sort is stable, so non-picks keep catalog order.
  return [...inCat].sort((a, b) => rank(a) - rank(b));
}

/** Families that have at least one active design, in display order. */
export function buildFamilies(products: WsProduct[], rules: PricingRules): Family[] {
  return WS_CATEGORIES.flatMap((c) => {
    const designs = orderForShowcase(products, c.value);
    if (!designs.length) return [];
    return [
      {
        category: c.value,
        label: c.label,
        line: FAMILY_COPY[c.value].line,
        includes: FAMILY_COPY[c.value].includes,
        count: designs.length,
        fromPrice: Math.min(...designs.map((p) => p.price_per_sqft)),
        installRate: rules.installBaseRates[c.value],
        designs,
      },
    ];
  });
}

/** Background style that paints a design's tile, the way DesignCard does. */
export function swatchStyle(p: WsProduct, repeatSize = 110): CSSProperties {
  return {
    backgroundColor: p.accent_hex,
    backgroundImage: tileBackgroundImage(p),
    backgroundSize: p.repeat_pattern ? `${repeatSize}px` : "cover",
    backgroundPosition: "center",
  };
}

/** The id the gallery section uses, so other sections can scroll to it. */
export const GALLERY_ID = "ws-designs";
