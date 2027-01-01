#!/usr/bin/env node
// In-house apparel price tables: Custom T-Shirts (sku tshirt) and Custom Hats (sku hat).
//
//   node --env-file=.env.local scripts/seed-apparel-pricing.mjs            # dry run: prints the price grid
//   node --env-file=.env.local scripts/seed-apparel-pricing.mjs --apply    # writes product_vendor_prices + products
//   ... --only=tshirt   just one product (tshirt or hat)
//
// T-shirt add-ons include the print locations (front size, front bottom, front
// zone 2, sleeves, back top / back print / back bottom, neck label): each has a
// print area ({ location, w, h, spot }) the designer and product page place on
// the shirt (lib/products/apparel-photos.ts TEE_LOCATIONS). DTF adds full front /
// full back (edge to edge). Print methods: DTG and DTF (full color), screen
// print by color count (1–4 colors, 24 minimum) with specialty inks, and
// 1-color heat-transfer vinyl.
//
// Apparel reuses the 4over-style "fixed" price lines, so the product page
// configurator, cart and checkout re-pricing all work unchanged:
//   size label → stock (garment / hat style) → color spec (print method / decoration)
//   → quantity tier (price each) → add-ons (back print, sleeves, patches…) → turnaround.
//
// Prices below are RETAIL. product_vendor_prices stores cost, so each retail
// price is divided by (1 + MARKUP/100) and the product gets markup_pct = MARKUP
// with rounding "none": the shop then shows exactly these retail prices. The
// implied cost (retail ÷ 2 at 100% markup) is a placeholder; put real blank +
// decoration costs in the admin product Pricing tab when you have them.
//
// Edit the tables and re-run with --apply to change prices. Re-running replaces
// the product's price lines (new lines in, old lines out) and logs history.

const APPLY = process.argv.includes("--apply");
const MARKUP = 100;

const SB_URL = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
const SB_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!SB_URL || !SB_KEY) throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");

async function sb(pathAndQuery, { method = "GET", body, prefer } = {}) {
  if (method !== "GET" && !APPLY) throw new Error(`Refusing to ${method} ${pathAndQuery} without --apply`);
  const headers = { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}` };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (prefer) headers.Prefer = prefer;
  const res = await fetch(`${SB_URL}/rest/v1/${pathAndQuery}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  if (!res.ok) throw new Error(`Supabase ${method} ${pathAndQuery.split("?")[0]} → ${res.status}: ${text}`);
  return text ? JSON.parse(text) : null;
}

const cents = (n) => Math.round(n * 100) / 100;
/** Price ending in 9 cents: 26.991 → 26.99, 22.79 → 22.79. */
const nine = (n) => cents(Math.round(n * 10) / 10 - 0.01);
const toCost = (retail) => Math.round((retail / (1 + MARKUP / 100)) * 1e6) / 1e6;
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Quantity tiers: [qty_from, unit retail] → rows with qty_to filled in. */
const tiers = (pairs) => pairs.map(([from, price], i) => ({ from, to: pairs[i + 1] ? pairs[i + 1][0] - 1 : null, price }));
/** Add-on in retail dollars. extra: { key } to keep an older key, { area } a print area, { hidden } a retired option. */
const addon = (group, label, price, unit = "each", extra = {}) => ({ key: extra.key ?? `${slug(group)}-${slug(label)}`, group, label, price, unit, ...(extra.area ? { area: extra.area } : {}), ...(extra.hidden ? { hidden: true } : {}) });
/** A print area in inches: location key (lib/products/apparel-photos.ts TEE_LOCATIONS), size, chest spot. */
const area = (location, w, h, spot) => ({ location, w, h, ...(spot ? { spot } : {}) });

// ─── T-shirts ────────────────────────────────────────────────────────────────

const TEE_SIZES = [
  ["S – XL", 0],
  ["2XL", 2],
  ["3XL", 3],
];
const TEE_GARMENTS = [
  ["Classic Cotton Tee", 0],
  ["Premium Soft Tee", 3],
  ["Long Sleeve Tee", 6],
];
const DIGITAL_TURN = [
  { key: "7-business-days", label: "7 Business Days", surcharge_pct: 0 },
  { key: "rush-3-business-days", label: "Rush – 3 Business Days", surcharge_pct: 25, max_qty: 72 },
  { key: "next-business-day", label: "Next Business Day", surcharge_pct: 50, max_qty: 12 },
];
const SCREEN_TURN = [
  { key: "10-business-days", label: "10 Business Days", surcharge_pct: 0 },
  { key: "rush-5-business-days", label: "Rush – 5 Business Days", surcharge_pct: 25, max_qty: 288 },
];
// Print locations. The base price includes one front print up to 12" × 14";
// every other location is its own option group (each its own canvas in the
// designer), so customers can pick several. A bigger front or back print costs
// more. `extra` is the upcharge for the small locations (bottom, zone 2,
// sleeves, back top); `front` / `back` the size steps.
//
// Full front / full back (edge to edge, spot "full-front" / "full-back", the
// ids the online designer uses): DTF only. 22" is the DTF film width, so a full
// print is a 22" × 30" transfer; DTG platens and standard screens don't reach
// that. `full` is the front upcharge; the full back is the back print + `full`.
const teeLocationAddons = ({ small, oversize, jumbo, full = 0, back, backLabel, backKey, sleeveNote }) => [
  addon("Front Print", "Standard (up to 12\" × 14\")", 0, "each", { area: area("front", 12, 14) }),
  addon("Front Print", "Oversize (up to 14\" × 16\")", oversize, "each", { area: area("front", 14, 16) }),
  addon("Front Print", "Jumbo (up to 16\" × 20\")", jumbo, "each", { area: area("front", 16, 20) }),
  ...(full ? [addon("Front Print", "Full front (edge to edge)", full, "each", { area: area("front", FULL.w, FULL.h, "full-front") })] : []),
  addon("Front Print", "Left chest logo (up to 4\" × 4\")", 0, "each", { area: area("front", 4, 4, "left-chest") }),
  addon("Front Print", "Right chest logo (up to 4\" × 4\")", 0, "each", { area: area("front", 4, 4, "right-chest") }),
  addon("Front Bottom", "Bottom of the shirt (up to 12\" × 4\")", small, "each", { area: area("front-bottom", 12, 4) }),
  // "Zone 2": a second front print under the main one (under a chest logo, or below a full front).
  addon("Front Zone 2", "Under the front print (up to 10\" × 4\")", small, "each", { area: area("front-zone-2", 10, 4) }),
  // Same key for every print method, so a sleeve stays chosen when the method changes.
  addon("Left Sleeve", `${sleeveNote}up to 3.5" × 3.5"`, small, "each", { key: "left-sleeve-up-to-3-5-3-5", area: area("left-sleeve", 3.5, 3.5) }),
  addon("Right Sleeve", `${sleeveNote}up to 3.5" × 3.5"`, small, "each", { key: "right-sleeve-up-to-3-5-3-5", area: area("right-sleeve", 3.5, 3.5) }),
  addon("Back Top", "Below the collar (up to 12\" × 4\")", small, "each", { area: area("back-top", 12, 4) }),
  addon("Back Print", backLabel, back, "each", { key: backKey, area: area("back", 12, 14) }),
  addon("Back Print", "Oversize back print (up to 14\" × 16\")", cents(back + oversize), "each", { area: area("back", 14, 16) }),
  addon("Back Print", "Jumbo back print (up to 16\" × 20\")", cents(back + jumbo), "each", { area: area("back", 16, 20) }),
  ...(full ? [addon("Back Print", "Full back (edge to edge)", cents(back + full), "each", { area: area("back", FULL.w, FULL.h, "full-back") })] : []),
  addon("Back Bottom", "Bottom of the back (up to 12\" × 4\")", small, "each", { area: area("back-bottom", 12, 4) }),
];
// Full print upcharge: the same price per square inch as the step from
// oversize (14×16 = 224 sq in) to jumbo (16×20 = 320 sq in), carried on to
// 22×30 = 660 sq in, rounded to 50¢. DTF: $7 + 340 × ($3 / 96) = $17.63 → $17.50.
const FULL = { w: 22, h: 30 };
const fullUpcharge = (oversize, jumbo) => Math.round((jumbo + (FULL.w * FULL.h - 16 * 20) * (jumbo - oversize) / (16 * 20 - 14 * 16)) * 2) / 2;
const digitalTeeAddons = (qty, { full = false } = {}) => [
  ...teeLocationAddons({
    small: 5, oversize: 4, jumbo: 7, full: full ? fullUpcharge(4, 7) : 0, back: qty < 12 ? 9 : qty < 48 ? 7 : 5, sleeveNote: "Full color, ",
    backLabel: "Full color back print (up to 12\" × 14\")", backKey: "back-print-full-color-back-print-up-to-12-14",
  }),
  addon("Neck Label", "Printed inside neck label", 2.5, "each", { area: area("neck", 3, 2) }),
  addon("Packaging", "Bulk packed", 0),
  addon("Packaging", "Fold & bag individually", 1),
  // Retired (Left / Right Sleeve replace them): still priced for carts made before.
  addon("Sleeve Print", "One sleeve", 5, "each", { hidden: true }),
  addon("Sleeve Print", "Both sleeves", 9, "each", { hidden: true }),
];
// Screen print: the back print is priced by the design's color count (one
// screen per color); the small spots (bottom, zone 2, sleeves, back top /
// bottom) are 1 color.
const screenTeeAddons = (colors) => [
  ...teeLocationAddons({
    small: 2.5, oversize: 2, jumbo: 3.5, back: cents(2.5 + colors), sleeveNote: "1 color, ",
    backLabel: `${colors}-color back print (up to 12" × 14")`, backKey: `back-print-${colors}-color-back-print`,
  }).map((a) => (["Front Bottom", "Front Zone 2", "Back Top", "Back Bottom"].includes(a.group) ? { ...a, label: a.label.replace(/^(.*?) \(/, "$1, 1 color (") } : a)),
  addon("Neck Label", "Printed inside neck label", 1.5, "each", { area: area("neck", 3, 2) }),
  // Specialty inks: one ink color of the design in the special ink, per shirt.
  addon("Specialty Ink", "Standard plastisol ink", 0),
  addon("Specialty Ink", "Water-based soft-hand ink", 0.75),
  addon("Specialty Ink", "Discharge ink (soft hand on dark cotton)", 1),
  addon("Specialty Ink", "Metallic gold or silver (1 color)", 1.5),
  addon("Specialty Ink", "Puff ink, raised (1 color)", 1.5),
  addon("Specialty Ink", "Glow-in-the-dark (1 color)", 2),
  addon("Packaging", "Bulk packed", 0),
  addon("Packaging", "Fold & bag individually", 1),
  addon("Sleeve Print", "One sleeve (1 color)", 2.5, "each", { hidden: true }),
  addon("Sleeve Print", "Both sleeves (1 color)", 4.5, "each", { hidden: true }),
];
// Heat-transfer vinyl: one solid color, cut and weeded per shirt (names,
// numbers, simple text). No screens, so no minimum; cheaper than DTF for
// one-color small runs, dearer than screen print from 24 pieces.
const vinylTeeAddons = () => [
  ...teeLocationAddons({
    small: 4, oversize: 3, jumbo: 6, back: 7, sleeveNote: "1 color vinyl, ",
    backLabel: "1-color vinyl back print (up to 12\" × 14\")", backKey: "back-print-1-color-vinyl-back-print",
  }),
  addon("Packaging", "Bulk packed", 0),
  addon("Packaging", "Fold & bag individually", 1),
];
// Screen print by color count (the design's ink colors; the shirt color doesn't
// count). Each color is a screen and a press station; its setup is spread over
// the run, so an extra color costs less per shirt the bigger the run.
const SCREEN_1_COLOR = [[24, 13.99], [48, 10.99], [72, 9.49], [144, 7.99], [288, 6.99]];
const SCREEN_EXTRA_COLOR = { 24: 2, 48: 1.5, 72: 1.25, 144: 1, 288: 0.75 };
const screenTiers = (colors) => tiers(SCREEN_1_COLOR.map(([from, p]) => [from, colors === 1 ? p : nine(p + (colors - 1) * SCREEN_EXTRA_COLOR[from])]));
const screenMethod = (colors) => ({ name: `Screen Print – ${colors} Color (24 min)`, tiers: screenTiers(colors), addons: () => screenTeeAddons(colors), turnaround: SCREEN_TURN });
// Classic Cotton Tee, S–XL, front print. Garment and size add on top.
const TEE_METHODS = [
  { name: "DTG (Direct-to-Garment) – Full Color", tiers: tiers([[1, 24.99], [6, 21.99], [12, 18.99], [24, 15.99], [48, 13.99], [72, 12.49], [144, 10.99]]), addons: digitalTeeAddons, turnaround: DIGITAL_TURN },
  { name: "DTF (Direct-to-Film) Transfer – Full Color", tiers: tiers([[1, 24.99], [6, 21.99], [12, 18.49], [24, 15.49], [48, 13.49], [72, 11.99], [144, 10.49]]), addons: (q) => digitalTeeAddons(q, { full: true }), turnaround: DIGITAL_TURN },
  screenMethod(1),
  screenMethod(2),
  screenMethod(3),
  screenMethod(4),
  { name: "Vinyl (HTV) – 1 Color", tiers: tiers([[1, 21.99], [6, 18.99], [12, 15.99], [24, 14.49]]), addons: vinylTeeAddons, turnaround: DIGITAL_TURN },
];

function teeLines() {
  const lines = [];
  for (const [size, sizeUp] of TEE_SIZES)
    for (const [garment, garmentUp] of TEE_GARMENTS)
      for (const m of TEE_METHODS)
        for (const t of m.tiers)
          lines.push({ size, stock: garment, colorspec: m.name, from: t.from, to: t.to, retail: cents(t.price + garmentUp + sizeUp), addons: m.addons(t.from), turnaround: m.turnaround });
  return lines;
}

// ─── Hats ────────────────────────────────────────────────────────────────────

const HAT_STYLES = [
  ["Flat Bill Snapback", 0],
  ["Curved Bill Snapback", 0],
  ["Trucker (Mesh Back)", 0],
  ["Dad Hat (Unstructured)", 0],
  ["Rope Hat", 3],
  ["Flexfit Fitted", 4],
  ["Beanie", 0], // Dad Hat prices; decorated on the front cuff (no bill, so no under-bill print)
];
const HAT_TIER_STEPS = [[1, 1], [6, 0.9], [12, 0.8], [24, 0.68], [48, 0.6], [144, 0.54]];
const scaled = (single) => tiers(HAT_TIER_STEPS.map(([from, f]) => [from, from === 1 ? single : nine(single * f)]));
const HAT_TURN = [
  { key: "7-business-days", label: "7 Business Days", surcharge_pct: 0 },
  { key: "rush-3-business-days", label: "Rush – 3 Business Days", surcharge_pct: 25, max_qty: 48 },
];
const PVC_TURN = [{ key: "15-business-days", label: "15 Business Days (custom mold)", surcharge_pct: 0 }];
const hatAddons = (qty) => [
  addon("Side Decoration", "Small side logo", qty < 24 ? 7 : 5),
  addon("Back Decoration", "Back embroidery / print", qty < 24 ? 7 : 5),
  addon("Under-Bill Print", "Full color under-bill print", 5),
  addon("Packaging", "Bulk packed", 0),
  addon("Packaging", "Individually bagged", 1),
];
// Flat Bill Snapback, single hat. Style adds on top.
const HAT_DECORATIONS = [
  { name: "Embroidery (up to 8,000 stitches)", tiers: scaled(29.99), turnaround: HAT_TURN },
  { name: "3D Puff Embroidery", tiers: scaled(33.99), turnaround: HAT_TURN },
  { name: "Embroidered / Woven Patch", tiers: scaled(32.99), turnaround: HAT_TURN },
  { name: "Leatherette Patch – Laser Engraved", tiers: scaled(31.99), turnaround: HAT_TURN },
  { name: "UV Printed Patch – Full Color", tiers: scaled(29.99), turnaround: HAT_TURN },
  { name: "3D-UV Textured Patch", tiers: scaled(33.99), turnaround: HAT_TURN },
  { name: "Engraved Acrylic Patch", tiers: scaled(34.99), turnaround: HAT_TURN },
  { name: "Full Color Print (DTF)", tiers: scaled(29.99), turnaround: HAT_TURN },
  { name: "PVC / Rubber Patch (24 min)", tiers: tiers([[24, 21.99], [48, 18.49], [144, 15.99], [288, 13.99]]), turnaround: PVC_TURN },
];

function hatLines() {
  const lines = [];
  for (const [style, styleUp] of HAT_STYLES)
    for (const d of HAT_DECORATIONS)
      for (const t of d.tiers)
        lines.push({ size: null, stock: style, colorspec: d.name, from: t.from, to: t.to, retail: cents(t.price + styleUp), addons: hatAddons(t.from).filter((a) => !(style === "Beanie" && a.group === "Under-Bill Print")), turnaround: d.turnaround });
  return lines;
}

// ─── Write ───────────────────────────────────────────────────────────────────

const PRODUCTS = [
  { sku: "tshirt", lines: teeLines(), name: "In-house apparel price table: T-shirts" },
  { sku: "hat", lines: hatLines(), name: "In-house apparel price table: Hats" },
];

// --only=tshirt (or hat): write just that product.
const ONLY = process.argv.find((a) => a.startsWith("--only="))?.slice(7) ?? null;

const now = new Date().toISOString();
for (const p of PRODUCTS.filter((x) => !ONLY || x.sku === ONLY)) {
  const [product] = await sb(`products?select=id,sku,name,base_price,base_cost,pricing_method,markup_pct,rounding_rule&sku=eq.${p.sku}`);
  if (!product) throw new Error(`No product with sku ${p.sku}`);

  // What changes against the live lines: base prices and turnarounds should
  // only move when the tables above did; add-ons are listed by key.
  const live = await sb(`product_vendor_prices?select=stock,colorspec,fixed_size_label,qty_from,qty_to,price_each,turnaround,addons&product_id=eq.${product.id}`);
  const lineKey = (size, stock, colorspec, from) => `${size ?? ""}|${stock}|${colorspec}|${from}`;
  const liveBy = new Map(live.map((r) => [lineKey(r.fixed_size_label, r.stock, r.colorspec, r.qty_from), r]));
  const canon = (v) => JSON.stringify(v, (_, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));
  let basesChanged = 0, turnChanged = 0, missing = 0;
  for (const l of p.lines) {
    const r = liveBy.get(lineKey(l.size, l.stock, l.colorspec, l.from));
    if (!r) { missing++; continue; }
    if (Math.abs(Number(r.price_each) - toCost(l.retail)) > 1e-6 || (r.qty_to ?? null) !== (l.to ?? null)) basesChanged++;
    if (canon(r.turnaround) !== canon(l.turnaround)) turnChanged++;
  }
  const liveKeys = new Set(live.flatMap((r) => (r.addons ?? []).map((a) => a.key)));
  const newKeys = new Set(p.lines.flatMap((l) => l.addons.map((a) => a.key)));
  console.log(`\n${p.sku}: ${live.length} live lines → ${p.lines.length}; base prices changed on ${basesChanged}, turnarounds on ${turnChanged}, new lines ${missing}`);
  console.log(`  add-on keys kept: ${[...liveKeys].filter((k) => newKeys.has(k)).length}, dropped: ${[...liveKeys].filter((k) => !newKeys.has(k)).join(", ") || "none"}, new: ${[...newKeys].filter((k) => !liveKeys.has(k)).length}`);

  const rows = p.lines.map((l, i) => ({
    product_id: product.id,
    vendor: "in_house",
    vendor_sku: `${p.sku}-${slug(l.stock)}-${slug(l.colorspec)}`.slice(0, 120),
    vendor_product_name: p.name,
    stock: l.stock,
    colorspec: l.colorspec,
    pricing_method: "fixed",
    fixed_size_label: l.size,
    qty_from: l.from,
    qty_to: l.to,
    price_each: toCost(l.retail),
    turnaround: l.turnaround,
    addons: l.addons.map((a) => ({ ...a, price: toCost(a.price) })),
    sort_order: i + 1,
    imported_at: now,
  }));

  const singles = p.lines.filter((l) => l.from === 1);
  const fromPrice = Math.min(...singles.map((l) => l.retail));
  const fromCost = toCost(fromPrice);
  console.log(`\n${product.name} (${p.sku}): ${rows.length} price lines, from $${fromPrice.toFixed(2)} for one`);
  for (const l of p.lines.filter((x) => (x.size ?? "S – XL") === "S – XL" && (x.stock === "Classic Cotton Tee" || x.stock === "Flat Bill Snapback"))) {
    console.log(`  ${l.colorspec.padEnd(44)} ${String(l.from).padStart(4)}${l.to ? `–${l.to}` : "+"}`.padEnd(60) + `$${l.retail.toFixed(2)} ea`);
  }
  // Print location and ink add-ons per method (first tier of the Classic Tee, S – XL).
  const seen = new Set();
  for (const l of p.lines.filter((x) => (x.size ?? "S – XL") === "S – XL" && x.stock === "Classic Cotton Tee")) {
    const show = l.addons.filter((a) => !a.hidden && (a.area?.spot?.startsWith("full-") || a.group === "Specialty Ink" || a.group === "Back Print"));
    const sig = `${l.colorspec}|${show.map((a) => `${a.key}:${a.price}`).join(",")}`;
    if (!show.length || seen.has(sig)) continue;
    seen.add(sig);
    console.log(`  ${l.colorspec} (${l.from}+): ${show.map((a) => `${a.label} +$${a.price.toFixed(2)}`).join(" · ")}`);
  }
  if (!APPLY) continue;

  const oldIds = (await sb(`product_vendor_prices?select=id&product_id=eq.${product.id}`)).map((r) => r.id);
  for (let i = 0; i < rows.length; i += 500) {
    await sb("product_vendor_prices", { method: "POST", body: rows.slice(i, i + 500), prefer: "return=minimal" });
  }
  for (let i = 0; i < oldIds.length; i += 100) {
    await sb(`product_vendor_prices?id=in.(${oldIds.slice(i, i + 100).join(",")})`, { method: "DELETE", prefer: "return=minimal" });
  }
  await sb(`products?id=eq.${product.id}`, {
    method: "PATCH",
    prefer: "return=minimal",
    body: { pricing_method: "fixed", markup_pct: MARKUP, rounding_rule: "none", base_price: fromPrice, base_cost: fromCost, updated_at: now },
  });
  await sb("product_price_history", {
    method: "POST",
    prefer: "return=minimal",
    body: [{
      product_id: product.id,
      source: "manual",
      old_values: { base_price: product.base_price, base_cost: product.base_cost, pricing_method: product.pricing_method, markup_pct: product.markup_pct, rounding_rule: product.rounding_rule, line_count: oldIds.length },
      new_values: { base_price: fromPrice, base_cost: fromCost, pricing_method: "fixed", markup_pct: MARKUP, rounding_rule: "none", line_count: rows.length },
      note: "Apparel price table (scripts/seed-apparel-pricing.mjs)",
    }],
  });
  console.log(`  written: ${rows.length} lines in, ${oldIds.length} old lines out`);
}
if (!APPLY) console.log("\nDry run. Re-run with --apply to write.");
