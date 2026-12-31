#!/usr/bin/env node
// In-house apparel price tables: Custom T-Shirts (sku tshirt) and Custom Hats (sku hat).
//
//   node --env-file=.env.local scripts/seed-apparel-pricing.mjs            # dry run: prints the price grid
//   node --env-file=.env.local scripts/seed-apparel-pricing.mjs --apply    # writes product_vendor_prices + products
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
/** Add-on in retail dollars. */
const addon = (group, label, price, unit = "each") => ({ key: `${slug(group)}-${slug(label)}`, group, label, price, unit });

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
const digitalTeeAddons = (qty) => [
  addon("Back Print", "Full color back print (up to 12\" × 14\")", qty < 12 ? 9 : qty < 48 ? 7 : 5),
  addon("Sleeve Print", "One sleeve", 5),
  addon("Sleeve Print", "Both sleeves", 9),
  addon("Neck Label", "Printed inside neck label", 2.5),
  addon("Packaging", "Bulk packed", 0),
  addon("Packaging", "Fold & bag individually", 1),
];
const screenTeeAddons = (colors) => [
  addon("Back Print", `${colors}-color back print`, colors === 1 ? 3.5 : 4.5),
  addon("Sleeve Print", "One sleeve (1 color)", 2.5),
  addon("Sleeve Print", "Both sleeves (1 color)", 4.5),
  addon("Neck Label", "Printed inside neck label", 1.5),
  addon("Packaging", "Bulk packed", 0),
  addon("Packaging", "Fold & bag individually", 1),
];
// Classic Cotton Tee, S–XL, front print. Garment and size add on top.
const TEE_METHODS = [
  { name: "DTG (Direct-to-Garment) – Full Color", tiers: tiers([[1, 24.99], [6, 21.99], [12, 18.99], [24, 15.99], [48, 13.99], [72, 12.49], [144, 10.99]]), addons: digitalTeeAddons, turnaround: DIGITAL_TURN },
  { name: "DTF (Direct-to-Film) Transfer – Full Color", tiers: tiers([[1, 24.99], [6, 21.99], [12, 18.49], [24, 15.49], [48, 13.49], [72, 11.99], [144, 10.49]]), addons: digitalTeeAddons, turnaround: DIGITAL_TURN },
  { name: "Screen Print – 1 Color (24 min)", tiers: tiers([[24, 13.99], [48, 10.99], [72, 9.49], [144, 7.99], [288, 6.99]]), addons: () => screenTeeAddons(1), turnaround: SCREEN_TURN },
  { name: "Screen Print – 2 Color (24 min)", tiers: tiers([[24, 15.99], [48, 12.99], [72, 11.49], [144, 9.99], [288, 8.99]]), addons: () => screenTeeAddons(2), turnaround: SCREEN_TURN },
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

const now = new Date().toISOString();
for (const p of PRODUCTS) {
  const [product] = await sb(`products?select=id,sku,name,base_price,base_cost,pricing_method,markup_pct,rounding_rule&sku=eq.${p.sku}`);
  if (!product) throw new Error(`No product with sku ${p.sku}`);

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
