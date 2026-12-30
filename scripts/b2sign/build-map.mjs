#!/usr/bin/env node
// Plan 1C: propose how each B2Sign product lands on Controlp.io.
//
//   node scripts/b2sign/build-map.mjs            → writes data/b2sign-product-map.json
//
// Reads data/b2sign/catalog.json (structure from the logged-in crawl) and, when
// present, data/b2sign/costs/*.json (sampled wholesale costs). Every row gets:
//   action      new | overlap (we already sell it via 4over) | quote_only | review
//   category    our products.category slug (new ones marked in NEW_CATEGORIES)
//   method      sq_in | fixed | quote_only (how lib/pricing will price it)
//   our_sku     the existing product, for overlaps
// The file is reviewed with the owner before scripts/import-b2sign.mjs runs.

import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..", "..");
const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "data/b2sign/catalog.json"), "utf8"));
const COSTS = path.join(ROOT, "data/b2sign/costs");
const MARKUP_PCT = 50;

// Categories that don't exist yet (department in components/shop/shop-categories.ts).
export const NEW_CATEGORIES = {
  "dry-erase": { label: "Dry Erase", department: "signage" },
  "reflective-signs": { label: "Reflective Signs", department: "signage" },
  "channel-letters": { label: "Channel Letters & Metal Signs", department: "signage" },
  "trade-show-booths": { label: "Trade Show Booths", department: "displays" },
  hardware: { label: "Hardware & Replacement Parts", department: "displays" },
  "vehicle-graphics": { label: "Vehicle Graphics", department: "graphics" },
  transfers: { label: "DTF & UV DTF Transfers", department: null },
  supplies: { label: "Shop Supplies", department: null },
};

// B2Sign products we already sell (4over listing) → our SKU. Owner decides keep/switch.
const OVERLAP = {
  "/13oz-vinyl-banner": "bn",
  "/vinyl-banner-18oz-blockout": "blockout18",
  "/mesh-banners": "mb",
  "/fabric-banner-9oz-wrinkle-free": "polybanner",
  "/pole-banner-set": "pbs",
  "/step-repeat-backdrop": "srb",
  "/canvas-roll": "canvasroll",
  "/posters": "poster",
  "/backlit-film": "backlit",
  "/coroplast": "ys",
  "/yard-sign-and-h-stake": "ys",
  "/aluminum-sandwich-board": "acm",
  "/gatorfoam": "gator",
  "/styrene": "styrene",
  "/foamcore": "fbs",
  "/pvc-board": "rs",
  "/magnets": "carmagnet",
  "/floor-graphics": "floor",
  "/adhesive-window-perf": "perf",
  "/premium-window-cling": "clingwhite",
  "/adhesive-vinyl": "vinyldecal",
  "/clear-acrylic-transparent": "acrylic",
  "/clear-acrylic-spot-white": "acrylicwhite",
  "/standard-retractable": "rb",
  "/deluxe-retractable": "rbdeluxe",
  "/x-stand": "xs",
  "/table-top-banner-display": "td",
  "/straight-tension-fabric-displays": "tfd",
  "/10ft-seg-fabric-display": "segstand",
  "/20ft-seg-fabric-display": "segstand",
  "/3ft-seg-fabric-stand": "segstand",
  "/wall_mount_seg": "segwall",
  "/feather-angled-flag": "fl",
  "/econo-feather-flag": "fl",
  "/teardrop-flag": "teardrop",
  "/event-tent-canopy-graphic": "tent",
  "/10x15-event-tent": "tent",
  "/10x20-event-tent": "tent",
  "/4ft-table-cover": "tablecloth",
  "/6ft-table-cover": "tablecloth",
  "/8ft-table-cover": "tablecloth",
  "/table-runner": "runner",
  "/real-estate-post": "repost",
  "/white-standard-signicade": "af",
  "/canvas-wrap": "wa",
  "/framed-prints": "wa",
};

// Our category for the SKUs above (products.category, 2026-12-30).
const OUR_CATEGORY = {
  bn: "banners", blockout18: "banners", mb: "banners", polybanner: "banners", pbs: "displays", srb: "banners",
  canvasroll: "canvas", poster: "posters", backlit: "posters", ys: "signage", acm: "rigid-signs", gator: "rigid-signs",
  styrene: "rigid-signs", fbs: "signage", rs: "signage", carmagnet: "magnets", floor: "floor-graphics", perf: "window-graphics",
  clingwhite: "window-graphics", vinyldecal: "wall-graphics", acrylic: "rigid-signs", acrylicwhite: "wall-art", rb: "displays",
  rbdeluxe: "banner-stands", xs: "displays", td: "displays", tfd: "displays", segstand: "displays", segwall: "displays",
  fl: "flags", teardrop: "flags", tent: "tents", tablecloth: "table-covers", runner: "table-covers", repost: "real-estate",
  af: "signage", wa: "wall-art",
};

// Category for new products: first matching rule on url/title, then by B2Sign menu.
const RULES = [
  [/custom-booth/, "trade-show-booths"],
  [/channel-letter|face-lit|reverse(-acrylic)?-lit|metal-sign/, "channel-letters"],
  [/^\/(direct-to-film|uv-dtf)$/, "transfers"],
  [/dry-erase/, "dry-erase"],
  [/reflective/, "reflective-signs"],
  [/vehicle-wrap|3mij35c/, "vehicle-graphics"],
  [/hardware|pole-set|-pole$|poles$|base$|spike|water-bag|carry-bag|carrying-bag|sandbag|hard-case|led-light|-frame-only|post-only|tent-frame|sidewall-kit|flag-holder|half-wall|bracket|back-drop-large-tube/, "hardware"],
  [/tent/, "tents"],
  [/table-(cover|throw|runner)|table-cover|tablecover|solid-color-table/i, "table-covers"],
  [/retractable|x-stand|table-top-banner/, "banner-stands"],
  [/flag/, "flags"],
  [/seg|tension-fabric|pop-up|popup-display|podium/, "displays"],
  [/signicade|simposign|a-frame|sidewalk|poster-stand|snap-poster/, "signage"],
  [/real-estate/, "real-estate"],
  [/canvas|framed|frame-hanger/, "wall-art"],
  [/wallpap|wall-graphics/, "wall-graphics"],
  [/window|cling|perf|frosted|clear-vinyl|translucent/, "window-graphics"],
  [/floor/, "floor-graphics"],
  [/acrylic|aluminum|coroplast|foam|gator|pvc|styrene|magnet|sign/, "rigid-signs"],
  [/banner|hand-banner/, "banners"],
  [/popup|backlit|poster/, "posters"],
  [/adhesive|vinyl/, "wall-graphics"],
];
const BY_MENU = { Material: "supplies", "Hardware Only": "hardware", "Large Format": "posters", "Adhesive Products": "wall-graphics" };

function categoryFor(item) {
  if (item.menu === "Material" || /^Material/.test(item.path[0] || "")) return "supplies";
  const url = item.url.toLowerCase();
  const title = item.title.toLowerCase();
  for (const [re, cat] of RULES) if (re.test(url) || re.test(title)) return cat;
  return BY_MENU[item.menu] || BY_MENU[item.path[0]] || "displays";
}

// Our product names where B2Sign's title reads oddly on a storefront.
const NAMES = {
  "/popup": "Pop-Up Display Graphics",
  "/hand-banner": "Hand-Held Banners (Set of 10)",
  "/super-smooth-indoor-banner": "Indoor Smooth Banners",
  "/fabric-block-out": "Blockout Fabric Banners (9.5 oz)",
  "/vehicle-wrap-3m-cast": "3M IJ180Cv3 Vehicle Wrap Vinyl",
  "/3mij35c": "3M IJ35C Graphic Vinyl",
  "/direct-to-film": "DTF Transfers (Gang Sheets)",
  "/uv-dtf": "UV DTF Transfers",
  "/non_woven_wallpapper": "Non-Woven Wallpaper Murals",
  "/wall-graphics": "Adhesive Wall Fabric",
  "/etched-printable-frosted-vinyl": "Frosted (Etched) Window Vinyl",
  "/clear-acrylic-white-backing": "Clear Acrylic Prints – Full White Backing",
  "/teardrop-carry-bag": "Flag Carry Bag",
  "/spike": "Flag Ground Spike",
  "/water-bag": "Flag Base Water Bag",
  "/square-base": "Flag Square Base",
  "/cross-base": "Flag Cross Base",
  "/tent-frame": "Event Tent Frame (Hardware Only)",
  "/sandbag-set": "Event Tent Sandbags",
  "/back-drop-large-tube": "Step and Repeat Backdrop Frame (Hardware Only)",
  "/white-standard-signicade-hardware": "Signicade A-Frame (Hardware Only)",
  "/Fitted-Table-Cover": "Fitted Table Covers",
  "/metal-sign": "Laser-Cut Metal Signs",
};
const kebab = (s) => String(s).toLowerCase().replace(/[™®"'’“”]/g, "").replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const nameFor = (item) => NAMES[item.url] ?? item.title.replace(/[™®]/g, "").replace(/\s+/g, " ").trim();

function methodFor(item) {
  if (item.attrs.some((a) => ["channel_letter", "metal_sign"].includes(a.component))) return "quote_only";
  if (item.attrs.some((a) => a.component === "size") && Number(item.sqft_rate) > 0) return "sq_in";
  return "fixed";
}

function costSummary(url) {
  const f = path.join(COSTS, `${url.replace(/^\//, "").replace(/[^a-z0-9-]+/gi, "_")}.json`);
  if (!fs.existsSync(f)) return null;
  const c = JSON.parse(fs.readFileSync(f, "utf8"));
  const base = c.sizes?.[0]?.quotes?.[0];
  const refSize = c.sizes?.find((s) => s.size && c.ref_size && s.size[0] === c.ref_size[0] && s.size[1] === c.ref_size[1]) || c.sizes?.[0];
  const ref = refSize?.quotes?.[0];
  return {
    from_cost: base ? base.subtotal / (base.qty?.[0] || 1) : null,
    ref_size: refSize?.size ?? null,
    ref_cost: ref ? ref.subtotal : null,
    ref_retail: ref ? Math.round(ref.subtotal * (1 + MARKUP_PCT / 100) * 100) / 100 : null,
    samples: (c.sizes?.length || 0) + (c.options?.length || 0) + (c.turnaround?.length || 0),
    errors: c.errors?.length || 0,
  };
}

const rows = catalog.items.map((item) => {
  const method = methodFor(item);
  const overlap = OVERLAP[item.url] || null;
  const cat = overlap ? OUR_CATEGORY[overlap] : categoryFor(item);
  let action = overlap ? "overlap" : method === "quote_only" ? "quote_only" : cat === "supplies" ? "review" : "new";
  const notes = [];
  if (cat === "trade-show-booths") notes.push("high-ticket fixed-price kit");
  if (item.printable === false) notes.push("no print (hardware/stock item)");
  const presets = item.attrs.find((a) => a.key === "hot_size" || (a.component === "select" && /^size$/i.test(a.key)));
  if (method === "sq_in" && presets) notes.push(`preset sizes + custom (${presets.options.length})`);
  const name = nameFor(item);
  return {
    b2sign_id: item.id,
    name: overlap ? null : name,
    sku: overlap ? null : `b2-${kebab(name)}`.slice(0, 40).replace(/-$/, ""),
    slug: overlap ? null : kebab(name),
    b2sign_url: item.url,
    title: item.title,
    b2sign_section: [item.menu, ...item.path].filter(Boolean).join(" > ") || null,
    action,
    our_sku: overlap,
    category: cat,
    new_category: !!NEW_CATEGORIES[cat],
    method,
    min_cost: item.minimum ?? null,
    sqft_cost: item.sqft_rate || null,
    option_groups: item.attrs.filter((a) => a.component !== "hidden" && a.component !== "size").map((a) => a.label || a.key),
    cost: costSummary(item.url),
    notes,
  };
});

const order = { new: 0, quote_only: 1, overlap: 2, review: 3 };
rows.sort((a, b) => order[a.action] - order[b.action] || a.category.localeCompare(b.category) || a.title.localeCompare(b.title));
const out = {
  generated_at: new Date().toISOString().slice(0, 10),
  markup_pct: MARKUP_PCT,
  new_categories: NEW_CATEGORIES,
  counts: rows.reduce((m, r) => ((m[r.action] = (m[r.action] || 0) + 1), m), {}),
  rows,
};
fs.writeFileSync(path.join(ROOT, "data/b2sign-product-map.json"), JSON.stringify(out, null, 1));
console.log(JSON.stringify(out.counts));
const byCat = {};
for (const r of rows) if (r.action === "new" || r.action === "quote_only") byCat[r.category] = (byCat[r.category] || 0) + 1;
console.log(JSON.stringify(byCat));
