#!/usr/bin/env node
// Vision Art Chart (sku vac): sizes × materials × quantity tiers as "fixed"
// price lines, with the frames as a per-line "Frame" add-on group.
//
//   node --env-file=.env.local scripts/seed-vision-art-chart-options.mjs            # dry run: reads only, prints the plan
//   node --env-file=.env.local scripts/seed-vision-art-chart-options.mjs --apply    # writes product_vendor_prices + products
//
// The catalog, rules and RETAIL prices live in lib/products/vision-art-chart.ts
// (loaded here with Node's TypeScript type stripping, Node 22.18+ / 23.6+).
// The builder (public/vision-art-chart.html) and this script read the same
// tables, so the cart price, the product page and checkout agree.
//
// How the rules land in the database (same shape as scripts/seed-apparel-pricing.mjs):
//   size label (fixed_size_label) → material (stock) → quantity tier (price each)
//   → "Frame" add-ons on that line → turnaround.
// Add-ons are per line, so a material that can't take a frame (coroplast,
// vinyl banner, acrylic, metal) simply has no Frame group, canvas only offers
// the float frame, and paper / styrene / foam board offer the standard frames
// up to their largest size. Sizes outside a material's window and the custom
// frame have no line at all: they are quote-only, so checkout refuses them and
// the builder sends them to a quote request instead.
//
// Prices below are RETAIL. product_vendor_prices stores cost, so each retail
// price is divided by (1 + MARKUP/100) and the product gets markup_pct = MARKUP
// with rounding "none": the shop then shows exactly these retail prices. The
// implied cost is a placeholder, not a vendor cost; put real costs in the admin
// product Pricing tab when you have them.
//
// Re-running with --apply replaces the product's price lines (new lines in, old
// lines out) and logs product_price_history. It does not touch the legacy
// product_variants / product_options rows (the matrix prices the product).

import { FRAMES, QTY_TIERS, SUBSTRATES, TURNAROUNDS, VAC_SIZES, VAC_SLUG, frameAvailability, framePrice, priceLines, printPrice, sizeAvailability } from "../lib/products/vision-art-chart.ts";

const APPLY = process.argv.includes("--apply");
const MARKUP = 100;

const SB_URL = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
const SB_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!SB_URL || !SB_KEY) throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required (run with --env-file=.env.local)");

async function sb(pathAndQuery, { method = "GET", body, prefer } = {}) {
  if (method !== "GET" && !APPLY) throw new Error(`Refusing to ${method} ${pathAndQuery.split("?")[0]} without --apply`);
  const headers = { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}` };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (prefer) headers.Prefer = prefer;
  const res = await fetch(`${SB_URL}/rest/v1/${pathAndQuery}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  if (!res.ok) throw new Error(`Supabase ${method} ${pathAndQuery.split("?")[0]} → ${res.status}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

const money = (n) => `$${Number(n).toFixed(2)}`;
const toCost = (retail) => Math.round((retail / (1 + MARKUP / 100)) * 1e6) / 1e6;
const pad = (s, n) => String(s).padEnd(n);
const padL = (s, n) => String(s).padStart(n);

// ─── The product as it is now ────────────────────────────────────────────────

const [product] = await sb(`products?select=id,sku,slug,name,active,base_price,base_cost,pricing_method,markup_pct,rounding_rule&slug=eq.${VAC_SLUG}`);
if (!product) throw new Error(`No product with slug ${VAC_SLUG}`);
const live = await sb(`product_vendor_prices?select=id,stock,colorspec,fixed_size_label,qty_from,qty_to,price_each,addons,vendor&product_id=eq.${product.id}&order=sort_order`);
const liveMarkup = Number(product.markup_pct ?? 75);

console.log(`\n${product.name} (sku ${product.sku}, /shop/${product.slug}) — ${product.active ? "active" : "inactive"}`);
console.log(`  now: pricing_method=${product.pricing_method}, markup_pct=${product.markup_pct}, rounding=${product.rounding_rule}, base_price=${money(product.base_price)}, ${live.length} price line(s)`);
for (const r of live) {
  // Retail as the shop shows it today (cost × markup), never the cost itself.
  console.log(`    ${pad(r.fixed_size_label ?? "(any size)", 12)} ${pad(r.stock ?? "(no material)", 16)} qty ${r.qty_from}${r.qty_to ? `–${r.qty_to}` : "+"}  ${money(Number(r.price_each) * (1 + liveMarkup / 100))} retail, ${(r.addons ?? []).length} add-on(s), vendor ${r.vendor ?? "—"}`);
}

// ─── The new lines ───────────────────────────────────────────────────────────

const lines = priceLines();
const now = new Date().toISOString();
const rows = lines.map((l, i) => ({
  product_id: product.id,
  vendor: "in_house",
  vendor_sku: `vac-${l.substrate}-${l.size.replace(/[^0-9x]/g, "")}`.slice(0, 120),
  vendor_product_name: "In-house price table: Vision Art Chart",
  stock: l.stock,
  colorspec: null,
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

const fromPrice = Math.min(...lines.filter((l) => l.from === 1).map((l) => l.retail));
const fromCost = toCost(fromPrice);

console.log(`\nWould write ${rows.length} price lines (${lines.length / QTY_TIERS.length} size × material combinations × ${QTY_TIERS.length} quantity tiers)`);
console.log(`  quantity tiers: ${QTY_TIERS.map((t) => `${t.from}${t.to ? `–${t.to}` : "+"}${t.pct ? ` −${t.pct}%` : ""}`).join(", ")} (on the print; frames aren't discounted)`);
console.log(`  turnaround: ${TURNAROUNDS.map((t) => `${t.label}${t.surcharge_pct ? ` +${t.surcharge_pct}%` : ""}${t.max_qty ? ` (up to ${t.max_qty})` : ""}`).join("; ")}`);
console.log(`  product: pricing_method=fixed, markup_pct=${MARKUP}, rounding_rule=none, base_price=${money(fromPrice)} (from price, one ${lines.find((l) => l.retail === fromPrice && l.from === 1)?.size} print)`);

// Price grid: one print, no frame. "quote" = outside the material's online window.
const COL = 9;
console.log(`\nRetail, one print, no frame (quote = made by request only):`);
console.log(`  ${pad("size", 9)}${SUBSTRATES.map((s) => padL(s.label.replace("Premium ", "").slice(0, COL - 1), COL)).join("")}`);
for (const z of VAC_SIZES) {
  console.log(`  ${pad(z.key, 9)}${SUBSTRATES.map((s) => padL(sizeAvailability(s, z).status === "ok" ? printPrice(s, z).toFixed(2) : "quote", COL)).join("")}`);
}

console.log(`\nFrame add-on, retail per piece ("Frame" group on the line):`);
const priced = FRAMES.filter((f) => f.addonKey);
console.log(`  ${pad("size", 9)}${priced.map((f) => padL(f.label.replace(" Frame", ""), 14)).join("")}`);
for (const z of VAC_SIZES) {
  console.log(`  ${pad(z.key, 9)}${priced.map((f) => padL(f.limits && (Math.min(z.w, z.h) > f.limits.maxShort || Math.max(z.w, z.h) > f.limits.maxLong) ? "quote" : framePrice(f, z).toFixed(2), 14)).join("")}`);
}

console.log(`\nFraming rules (which Frame add-ons each material's lines carry):`);
for (const s of SUBSTRATES) {
  const by = { ok: [], quote: [], unavailable: [] };
  for (const f of FRAMES) by[frameAvailability(s, f).status].push(f.label);
  console.log(`  ${pad(s.label, 14)} limits ${s.limits.minShort}"–${s.limits.maxShort}×${s.limits.maxLong}" · online: ${by.ok.join(", ")}${by.quote.length ? ` · quote: ${by.quote.join(", ")}` : ""}${by.unavailable.length ? ` · not possible (${s.noFrameReason}): ${by.unavailable.join(", ")}` : ""}`);
}
const quoteCombos = SUBSTRATES.flatMap((s) => VAC_SIZES.filter((z) => sizeAvailability(s, z).status !== "ok").map((z) => `${s.key} ${z.key}`));
console.log(`\nQuote-only (no price line, checkout refuses, builder shows "Request a quote"):`);
console.log(`  Custom Frame on any material; Float Frame on metal; standard frames over 40×60; float frames over 48×72`);
console.log(`  ${quoteCombos.length} size × material combinations outside the online window: ${quoteCombos.join(", ")}`);

// What changes against the live lines.
const liveKeys = new Set(live.map((r) => `${r.fixed_size_label}|${r.stock}|${r.qty_from}`));
const kept = rows.filter((r) => liveKeys.has(`${r.fixed_size_label}|${r.stock}|${r.qty_from}`)).length;
console.log(`\nChange: ${live.length} live line(s) out (they have no material, so none carry over as-is), ${rows.length} in${kept ? ` (${kept} same key)` : ""}.`);
console.log(`  The ${VAC_SIZES.length} sizes include the 17 legacy product_variants sizes and the live 11x17 / 18x24 / 24x36 lines; variants are left untouched.`);

if (!APPLY) {
  console.log("\nDry run: nothing was written. Re-run with --apply (after approval) to write.");
  process.exit(0);
}

// ─── Write ───────────────────────────────────────────────────────────────────

const oldIds = live.map((r) => r.id);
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
    note: "Vision Art Chart sizes × materials × frames (scripts/seed-vision-art-chart-options.mjs)",
  }],
});
console.log(`\nWritten: ${rows.length} lines in, ${oldIds.length} old lines out.`);
