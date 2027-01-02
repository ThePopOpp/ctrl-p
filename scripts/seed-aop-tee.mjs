#!/usr/bin/env node
// All-Over Print T-Shirts (sku aop-tee): a sublimation tee printed edge to edge,
// front and back, sleeves included. The online designer draws it from the
// layered mockup in public/designer/mockups/aop-tee/ (attributes.layered_mockup
// = "aop-tee"; lib/products/layered-mockups.ts): the customer's art covers the
// whole shirt and is trimmed to the shirt on screen; the print file is the
// shirt's full bounding box (25.5" × 29", size L), cut to the pattern pieces in
// production. The shirt color is the printed ground color under the art.
//
//   node --env-file=.env.local scripts/seed-aop-tee.mjs            # dry run: prints the product and price grid
//   node --env-file=.env.local scripts/seed-aop-tee.mjs --apply    # creates (or updates) the product + its price lines
//
// The product is created as a HIDDEN DRAFT (active = false, status = "draft"):
// it stays out of the shop, search, the home page and the designer's product
// list until staff turn it on in the admin product editor. Re-running updates
// the copy, surfaces, colors and price lines but never changes active / status.
//
// ⚠ PROPOSAL: the prices below are a proposed starting point, not approved
// pricing. Review them before the product goes live. Prices are RETAIL; like
// scripts/seed-apparel-pricing.mjs, product_vendor_prices stores cost = retail ÷
// (1 + MARKUP/100) with markup_pct = MARKUP and rounding "none", so the shop
// shows exactly these retail prices. The implied cost is a placeholder.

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
const toCost = (retail) => Math.round((retail / (1 + MARKUP / 100)) * 1e6) / 1e6;
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const tiers = (pairs) => pairs.map(([from, price], i) => ({ from, to: pairs[i + 1] ? pairs[i + 1][0] - 1 : null, price }));
const addon = (group, label, price, unit = "each") => ({ key: `${slug(group)}-${slug(label)}`, group, label, price, unit });

// ─── Product ─────────────────────────────────────────────────────────────────

const SKU = "aop-tee";
// Print area = the shirt's bounding box on the mockup (lib/products/layered-mockups.ts).
const AREA = { width: 25.5, height: 29 };
const PRODUCT = {
  sku: SKU,
  slug: "all-over-print-t-shirts",
  name: "All-Over Print T-Shirts",
  category: "custom-merch",
  short_description: "Edge-to-edge sublimation tees: your art covers the whole shirt, sleeves included",
  description:
    "All-over print t-shirts, sublimated edge to edge on soft polyester. Your artwork covers the entire shirt, front and back, sleeves included, with no print box and no white borders. The colors are dyed into the fabric, so the print won't crack, peel or fade in the wash. Design it in the online designer: anything past the shirt's edge is trimmed, and the preview shows the folds and texture of the real shirt. Front and back printing is included.",
  vendor: "in_house",
  customizer_enabled: true,
  designer_key: "generic",
  designer_surfaces: [
    { key: "front", label: "Front", unit: "in", shape: "rect", width: AREA.width, height: AREA.height },
    { key: "back", label: "Back", unit: "in", shape: "rect", width: AREA.width, height: AREA.height },
  ],
  // The print area is already the whole shirt: no bleed or safe-area lines on the canvas.
  designer_constraints: { min_dpi: 150, safe_in: 0, bleed_in: 0 },
  sizes: ["XS", "S", "M", "L", "XL", "2XL", "3XL"],
  materials: ["100% polyester tee"],
  print_options: ["Sublimation, edge to edge, front and back"],
  attributes: {
    layered_mockup: "aop-tee",
    // The ground color printed under the art (shown on the designer's shirt).
    garment_colors: [
      { name: "White", hex: "#f4f4f3" },
      { name: "Black", hex: "#1c1c1e" },
      { name: "Navy", hex: "#1f2a44" },
      { name: "Royal Blue", hex: "#2a4ba0" },
      { name: "Red", hex: "#c8102e" },
      { name: "Forest Green", hex: "#1f4d33" },
      { name: "Heather Grey", hex: "#b9b9b6" },
      { name: "Sky Blue", hex: "#8ec5e8" },
    ],
  },
};

// ─── Prices (PROPOSAL) ───────────────────────────────────────────────────────

const STOCK = "All-Over Print Tee";
const METHOD = "Sublimation – Full Color, Front & Back";
// [size band, upcharge]: XS–XL one price, then 2XL and 3XL.
const SIZES = [["XS – XL", 0], ["2XL", 3], ["3XL", 4]];
// Front + back, edge to edge, included in every tier.
const TIERS = tiers([[1, 44.99], [12, 39.99], [24, 36.99], [48, 33.99]]);
const TURN = [
  { key: "10-business-days", label: "10 Business Days", surcharge_pct: 0 },
  { key: "rush-5-business-days", label: "Rush – 5 Business Days", surcharge_pct: 25, max_qty: 144 },
];
const ADDONS = [addon("Packaging", "Bulk packed", 0), addon("Packaging", "Fold & bag individually", 1)];

const LINES = SIZES.flatMap(([size, up]) => TIERS.map((t) => ({ size, stock: STOCK, colorspec: METHOD, from: t.from, to: t.to, retail: cents(t.price + up), addons: ADDONS, turnaround: TURN })));

// ─── Write ───────────────────────────────────────────────────────────────────

const now = new Date().toISOString();
const fromPrice = Math.min(...LINES.filter((l) => l.from === 1).map((l) => l.retail));
const fromCost = toCost(fromPrice);

console.log(`${PRODUCT.name} (${SKU}) — PROPOSED prices, ${LINES.length} price lines, from $${fromPrice.toFixed(2)}`);
for (const l of LINES) console.log(`  ${l.size.padEnd(8)} ${String(l.from).padStart(3)}${l.to ? `–${l.to}` : "+"}`.padEnd(20) + `$${l.retail.toFixed(2)} ea`);
console.log(`  Turnaround: ${TURN.map((t) => `${t.label}${t.surcharge_pct ? ` (+${t.surcharge_pct}%, up to ${t.max_qty})` : ""}`).join(" · ")}`);
console.log(`  Add-ons: ${ADDONS.map((a) => `${a.label}${a.price ? ` +$${a.price.toFixed(2)}` : ""}`).join(" · ")}`);
console.log(`  Print area: ${AREA.width}" × ${AREA.height}" front and back · colors: ${PRODUCT.attributes.garment_colors.map((c) => c.name).join(", ")}`);

const [existing] = await sb(`products?select=id,sku,name,active,status,base_price,base_cost,pricing_method,markup_pct,rounding_rule&sku=eq.${SKU}`);
console.log(existing ? `\nExisting product ${existing.id} (active=${existing.active}, status=${existing.status}): will update it (active / status unchanged).` : "\nNo product yet: will create it as a hidden draft (active=false, status=draft).");
if (!APPLY) console.log("\nDry run. Re-run with --apply to write.");
else await write();

async function write() {

  const fields = {
    ...PRODUCT,
    pricing_method: "fixed",
    markup_pct: MARKUP,
    rounding_rule: "none",
    base_price: fromPrice,
    base_cost: fromCost,
    updated_at: now,
  };
  let product = existing;
  if (existing) {
    await sb(`products?id=eq.${existing.id}`, { method: "PATCH", prefer: "return=minimal", body: fields });
  } else {
    [product] = await sb("products", { method: "POST", prefer: "return=representation", body: [{ ...fields, active: false, status: "draft" }] });
    console.log(`  created ${product.id} (hidden draft)`);
  }

  const rows = LINES.map((l, i) => ({
    product_id: product.id,
    vendor: "in_house",
    vendor_sku: `${SKU}-${slug(l.stock)}-${slug(l.colorspec)}`.slice(0, 120),
    vendor_product_name: "In-house apparel price table: All-over print tees",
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
  const oldIds = (await sb(`product_vendor_prices?select=id&product_id=eq.${product.id}`)).map((r) => r.id);
  await sb("product_vendor_prices", { method: "POST", body: rows, prefer: "return=minimal" });
  for (let i = 0; i < oldIds.length; i += 100) {
    await sb(`product_vendor_prices?id=in.(${oldIds.slice(i, i + 100).join(",")})`, { method: "DELETE", prefer: "return=minimal" });
  }
  await sb("product_price_history", {
    method: "POST",
    prefer: "return=minimal",
    body: [{
      product_id: product.id,
      source: "manual",
      old_values: existing ? { base_price: existing.base_price, base_cost: existing.base_cost, pricing_method: existing.pricing_method, markup_pct: existing.markup_pct, rounding_rule: existing.rounding_rule, line_count: oldIds.length } : {},
      new_values: { base_price: fromPrice, base_cost: fromCost, pricing_method: "fixed", markup_pct: MARKUP, rounding_rule: "none", line_count: rows.length },
      note: "All-over print tee price table, PROPOSAL (scripts/seed-aop-tee.mjs)",
    }],
  });
  console.log(`  written: ${rows.length} lines in, ${oldIds.length} old lines out`);
}
