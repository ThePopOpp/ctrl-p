// Import 4over wholesale pricing (signs & banners) into Ctrl+P products.
//
//   node --env-file=.env.local scripts/import-4over.mjs            # dry run: prints a report, writes NOTHING
//   node --env-file=.env.local scripts/import-4over.mjs --apply    # writes to Supabase
//
// Needs migration 20261229000001_products_overhaul.sql applied before --apply.
//
// Inputs
//   docs/vendor-pricing-4over/4over Signs and Banners - wholesale.csv   wholesale COST, one row per price line
//   docs/vendor-pricing-4over/4over_signs_banners.json                  add-ons (oc), turnaround (ta), size limits (ds)
//   data/4over-product-map.json                                         4over product → existing sku or new product
//
// What --apply does, per Ctrl+P product (existing mapped products and new ones):
//   - product_vendor_prices: inserts the new cost lines (batches of ≤ 500), then deletes the
//     product's previous lines, so a product is never left without prices mid-run.
//     addons: PriceAddon[] {key, group, label, price, unit: each|sq_ft}; turnaround:
//     PriceTurnaround[] {key, label, surcharge_pct, max_qty} (lib/pricing/product-price.ts).
//   - products: vendor='4over', vendor_sku, vendor_product_url, pricing_method, markup_pct=75,
//     rounding_rule='charm_99', base_price = from-price (same math as fromPrice()),
//     base_cost = lowest unit cost, sale_price cleared (a fixed sale price does not apply to
//     matrix-priced products; use sale_pct), import_sources, and these jsonb lists — all
//     arrays of plain strings, for display:
//       sizes             ["Custom size: 6\"×6\" up to 36\"×46\""] or ["18\" x 24\"", …]
//       materials         stock names, e.g. ["4mm White Coroplast"]
//       print_options     ["Full color, front only", "Full color, both sides"]
//       turnaround_times  ["Next Business Day · up to 400", "2 Business Days (+10%)", …]
//       finishing_options ["Grommets: All 4 Corners", "H-Stakes: Yes", …]
//     specifications [{label, value}] and features [{title, description}] are filled only when
//     the product has none yet (so staff edits survive a re-run).
//   - new products (matched by sku, so re-runs never duplicate): inserted with status='active',
//     active=true, customizer_enabled=true, designer_surfaces (DesignerSurface[]), a generated
//     short_description/description, specifications, features and tags. On a re-run only the
//     pricing, vendor and list fields above are refreshed.
//   - product_price_history: one 'import' row per product with old/new base_price, base_cost,
//     sale_price and line counts.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  buildVendorRows,
  csvObjects,
  dbRow,
  describe,
  designerSurfaces,
  features as buildFeatures,
  fromPriceOf,
  productListFields,
  quoteBase,
  sortRows,
  specifications as buildSpecs,
  summarize,
  tags as buildTags,
} from "./import-4over-lib.mjs";

const APPLY = process.argv.includes("--apply");
const MARKUP = 75;
const RULE = "charm_99";
const BATCH = 500;

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CSV_FILE = path.join(ROOT, "docs/vendor-pricing-4over/4over Signs and Banners - wholesale.csv");
const JSON_FILE = path.join(ROOT, "docs/vendor-pricing-4over/4over_signs_banners.json");
const MAP_FILE = path.join(ROOT, "data/4over-product-map.json");

const SB_URL = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
const SB_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!SB_URL || !SB_KEY) throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");

// ─── Supabase REST ───────────────────────────────────────────────────────────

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

// ─── Load inputs ─────────────────────────────────────────────────────────────

const csvRows = csvObjects(fs.readFileSync(CSV_FILE, "utf8"));
const vendorJson = JSON.parse(fs.readFileSync(JSON_FILE, "utf8"));
const map = JSON.parse(fs.readFileSync(MAP_FILE, "utf8"));
const stockLabels = map.stock_labels ?? {};

const byProduct = new Map();
for (const r of csvRows) {
  if (!r.Product) continue;
  if (!byProduct.has(r.Product)) byProduct.set(r.Product, []);
  byProduct.get(r.Product).push(r);
}

const jsonFor = (rows) => {
  try {
    return vendorJson[new URL(rows[0]["4over URL"]).pathname] ?? null;
  } catch {
    return null;
  }
};

// ─── Resolve the map into targets ────────────────────────────────────────────

const problems = [];
const entries = map.products ?? [];
const newDefs = new Map(entries.filter((e) => e.new).map((e) => [e.new.sku, e.new]));
const targets = new Map(); // sku → { sku, isNew, def, sources: [name] }
const mapped = new Set();

for (const e of entries) {
  const name = e["4over_product"];
  if (!byProduct.has(name)) {
    problems.push({ product: name, reason: "In the map but not in the CSV" });
    continue;
  }
  if (mapped.has(name)) problems.push({ product: name, reason: "Mapped twice; using the first entry" });
  if (mapped.has(name)) continue;
  const sku = e.new?.sku ?? e.target_sku;
  if (!sku) {
    problems.push({ product: name, reason: "Map entry has neither target_sku nor new" });
    continue;
  }
  mapped.add(name);
  if (!targets.has(sku)) targets.set(sku, { sku, isNew: newDefs.has(sku), def: newDefs.get(sku) ?? null, sources: [] });
  targets.get(sku).sources.push(name);
}
for (const [name, rows] of byProduct) {
  if (!mapped.has(name)) problems.push({ product: name, reason: `Not in data/4over-product-map.json (${rows.length} CSV rows skipped)` });
}

// ─── Build every target's vendor rows ────────────────────────────────────────

const built = [];
for (const t of targets.values()) {
  let rows = [];
  let method = null;
  for (const name of t.sources) {
    const src = byProduct.get(name);
    const res = buildVendorRows(src, jsonFor(src), { stockLabels });
    for (const p of res.problems) problems.push({ product: name, variant: p.row?.["Variant ID"], reason: p.reason });
    if (method && res.method && res.method !== method) {
      problems.push({ product: name, reason: `Pricing method ${res.method} differs from ${method} for sku ${t.sku}; skipped` });
      continue;
    }
    method = method ?? res.method;
    rows = rows.concat(res.rows);
  }
  if (!rows.length) {
    problems.push({ product: t.sources.join(" + "), reason: `No usable price lines for sku ${t.sku}` });
    continue;
  }
  sortRows(rows);
  const summary = summarize(rows, method);
  const firstSrc = byProduct.get(t.sources[0]);
  const json = jsonFor(firstSrc);
  built.push({
    ...t,
    method,
    rows,
    summary,
    fromRetail: fromPriceOf(rows, MARKUP, RULE),
    fromCost: fromPriceOf(rows, 0, "none"),
    vendorSku: json?.sku || firstSrc[0]["4over SKU"] || null,
    vendorUrl: firstSrc[0]["4over URL"] || null,
    sourceRowCount: t.sources.reduce((n, s) => n + byProduct.get(s).length, 0),
  });
}

// ─── Sample quotes ───────────────────────────────────────────────────────────

function sampleConfig(b) {
  const first = b.rows[0];
  const base = { stock: first.stock, colorspec: first.colorspec };
  if (b.method === "sq_in") {
    const fits = (w, h) =>
      b.rows.some((r) => r.stock === first.stock && r.colorspec === first.colorspec &&
        ((w >= r.width_min && w <= r.width_max && h >= r.height_min && h <= r.height_max) ||
         (h >= r.width_min && h <= r.width_max && w >= r.height_min && w <= r.height_max)));
    const [w, h] = fits(24, 36) ? [24, 36] : [first.width_min, first.height_min];
    return { ...base, width: w, height: h, qty: 1, label: `${w}×${h} in, qty 1` };
  }
  if (b.method === "run_size") return { ...base, size: first.fixed_size_label, qty: first.run_qty, label: `${first.fixed_size_label}, run of ${first.run_qty}` };
  return { ...base, size: first.fixed_size_label, qty: first.qty_from ?? 1, label: `${first.fixed_size_label}, qty ${first.qty_from ?? 1}` };
}

const money = (n) => (n === null || n === undefined ? "—" : `$${Number(n).toFixed(2)}`);
const pad = (s, n) => String(s ?? "").slice(0, n).padEnd(n);
const lpad = (s, n) => String(s ?? "").slice(0, n).padStart(n);

// ─── Live products (read-only) ───────────────────────────────────────────────

const baseSelect = "id,sku,slug,name,category,base_price,base_cost,sale_price,vendor,status,specifications,import_sources";
const live = await sb(`products?select=${APPLY ? `${baseSelect},features,pricing_method` : baseSelect}&order=sku`);
const liveBySku = new Map(live.map((p) => [p.sku, p]));
const liveBySlug = new Map(live.map((p) => [p.slug, p]));

for (const b of built) {
  if (!b.isNew && !liveBySku.has(b.sku)) problems.push({ product: b.sources.join(" + "), reason: `target_sku "${b.sku}" is not an existing product` });
  if (b.isNew) {
    const clash = liveBySlug.get(b.def.slug);
    if (clash && clash.sku !== b.sku) problems.push({ product: b.sources.join(" + "), reason: `slug "${b.def.slug}" is already used by sku ${clash.sku}` });
  }
}

// ─── Report ──────────────────────────────────────────────────────────────────

console.log(`4over import — ${APPLY ? "APPLY (writing to Supabase)" : "DRY RUN (nothing is written)"}`);
console.log(`CSV rows: ${csvRows.length} · 4over products: ${byProduct.size} · Ctrl+P products: ${built.length} (${built.filter((b) => !b.isNew).length} existing, ${built.filter((b) => b.isNew).length} new) · markup ${MARKUP}% · rounding ${RULE}\n`);

function quoteCols(b) {
  const c = sampleConfig(b);
  const cost = quoteBase(b.rows, b.method, 0, "none", c);
  const retail = quoteBase(b.rows, b.method, MARKUP, RULE, c);
  return { label: c.label, cost: cost.ok ? cost.total : cost.error, retail: retail.ok ? retail.total : retail.error };
}

console.log("EXISTING PRODUCTS (mapped)");
console.log(`${pad("sku", 6)} ${pad("name", 26)} ${pad("method", 8)} ${lpad("lines", 5)} ${lpad("old price", 10)} ${lpad("from", 9)} ${lpad("min cost", 9)}  sample → cost / retail`);
for (const b of built.filter((x) => !x.isNew)) {
  const p = liveBySku.get(b.sku);
  const q = quoteCols(b);
  console.log(`${pad(b.sku, 6)} ${pad(p?.name ?? "?", 26)} ${pad(b.method, 8)} ${lpad(b.rows.length, 5)} ${lpad(money(p?.base_price), 10)} ${lpad(money(b.fromRetail), 9)} ${lpad(money(b.fromCost), 9)}  ${q.label} → ${typeof q.cost === "number" ? money(q.cost) : q.cost} / ${typeof q.retail === "number" ? money(q.retail) : q.retail}`);
  console.log(`${" ".repeat(7)}← ${b.sources.join(" + ")}`);
}

console.log("\nNEW PRODUCTS");
console.log(`${pad("sku", 12)} ${pad("name", 38)} ${pad("category", 15)} ${pad("method", 8)} ${lpad("lines", 5)} ${lpad("from", 9)}  sample → cost / retail`);
for (const b of built.filter((x) => x.isNew)) {
  const q = quoteCols(b);
  const exists = liveBySku.has(b.sku) ? " (exists: will update)" : "";
  console.log(`${pad(b.sku, 12)} ${pad(b.def.name, 38)} ${pad(b.def.category, 15)} ${pad(b.method, 8)} ${lpad(b.rows.length, 5)} ${lpad(money(b.fromRetail), 9)}  ${q.label} → ${typeof q.cost === "number" ? money(q.cost) : q.cost} / ${typeof q.retail === "number" ? money(q.retail) : q.retail}${exists}`);
}

const totalLines = built.reduce((n, b) => n + b.rows.length, 0);
const collapsed = built.reduce((n, b) => n + (b.sourceRowCount - b.rows.length), 0);
console.log(`\nROW COUNTS: ${totalLines} product_vendor_prices rows from ${csvRows.length} CSV rows (${collapsed} rows merged: same price, free choice such as mount position or orientation → offered as an option instead).`);

// Sanity check from the brief: 4mm Coroplast 24×36, qty 1.
const ys = built.find((b) => b.sources.includes("4mm Coroplast Signs"));
if (ys) {
  const c = { stock: "4mm White Coroplast", colorspec: "4/0 (4 color front)", width: 24, height: 36, qty: 1 };
  const cost = quoteBase(ys.rows, "sq_in", 0, "none", c);
  const retail = quoteBase(ys.rows, "sq_in", MARKUP, RULE, c);
  console.log(`SANITY: 4mm Coroplast 24×36 qty 1 → cost ${money(cost.total)} · retail ${money(retail.total)} (expected ≈ $11.10 → $19.99)`);
}

console.log(`\nPROBLEMS (${problems.length})`);
if (!problems.length) console.log("  none — every CSV row was mapped and parsed");
const grouped = new Map();
for (const p of problems) {
  const k = `${p.product}: ${p.reason}`;
  grouped.set(k, (grouped.get(k) ?? 0) + 1);
}
for (const [k, n] of grouped) console.log(`  - ${k}${n > 1 ? ` (×${n})` : ""}`);

if (APPLY) await apply();
else console.log("\nDry run only. Re-run with --apply to write.");

// ─── Apply ───────────────────────────────────────────────────────────────────

async function apply() {
const blocking = problems.filter((p) => /not an existing product|already used by sku/.test(p.reason));
if (blocking.length) {
  console.error("\nStopping: fix the map problems above first.");
  process.exitCode = 1;
  return;
}

try {
  await sb("product_vendor_prices?select=id&limit=1");
} catch (e) {
  console.error(`\nproduct_vendor_prices is not readable — apply supabase/migrations/20261229000001_products_overhaul.sql first.\n${e.message}`);
  process.exitCode = 1;
  return;
}

const isEmpty = (v) => v === null || v === undefined || (Array.isArray(v) && !v.length) || (typeof v === "object" && !Array.isArray(v) && !Object.keys(v).length);
const now = new Date().toISOString();
let written = 0;

for (const b of built) {
  const lists = productListFields(b.summary);
  const pricing = {
    vendor: "4over",
    vendor_sku: b.vendorSku,
    vendor_product_url: b.vendorUrl,
    pricing_method: b.method,
    markup_pct: MARKUP,
    rounding_rule: RULE,
    base_price: b.fromRetail,
    base_cost: Math.round((b.fromCost ?? 0) * 100) / 100,
    sale_price: null,
    ...lists,
  };
  const source = { source: "4over", products: b.sources, url: b.vendorUrl, vendor_sku: b.vendorSku, lines: b.rows.length, imported_at: now };

  let product = liveBySku.get(b.sku);
  const oldValues = product
    ? { base_price: product.base_price, base_cost: product.base_cost, sale_price: product.sale_price, vendor: product.vendor, pricing_method: product.pricing_method ?? null }
    : {};

  if (!product) {
    // New product.
    const d = b.def;
    const text = describe(d.name, b.summary);
    const insert = {
      sku: d.sku,
      slug: d.slug,
      name: d.name,
      category: d.category,
      product_type: d.product_type ?? null,
      status: "active",
      active: true,
      customizer_enabled: true,
      designer_surfaces: designerSurfaces(b.rows, b.summary, d.category),
      short_description: text.short_description,
      description: text.description,
      specifications: buildSpecs(b.summary),
      features: buildFeatures(b.summary),
      tags: buildTags(d.category, d.product_type, b.summary),
      import_sources: [source],
      ...pricing,
    };
    [product] = await sb("products?select=id,sku,slug", { method: "POST", body: [insert], prefer: "return=representation" });
    console.log(`+ created ${d.sku} (${d.name})`);
  } else {
    const patch = {
      ...pricing,
      import_sources: [...(Array.isArray(product.import_sources) ? product.import_sources.filter((s) => s?.source !== "4over") : []), source],
    };
    if (isEmpty(product.specifications)) patch.specifications = buildSpecs(b.summary);
    if (isEmpty(product.features)) patch.features = buildFeatures(b.summary);
    await sb(`products?id=eq.${product.id}`, { method: "PATCH", body: patch, prefer: "return=minimal" });
    console.log(`~ updated ${b.sku}`);
  }

  // Replace the price lines: insert new, then delete the old ones by id.
  const oldIds = (await sb(`product_vendor_prices?select=id&product_id=eq.${product.id}`)).map((r) => r.id);
  const payload = b.rows.map((r) => ({ ...dbRow(r), product_id: product.id, imported_at: now }));
  for (let i = 0; i < payload.length; i += BATCH) {
    await sb("product_vendor_prices", { method: "POST", body: payload.slice(i, i + BATCH), prefer: "return=minimal" });
  }
  for (let i = 0; i < oldIds.length; i += 100) {
    await sb(`product_vendor_prices?id=in.(${oldIds.slice(i, i + 100).join(",")})`, { method: "DELETE", prefer: "return=minimal" });
  }
  written += payload.length;

  await sb("product_price_history", {
    method: "POST",
    prefer: "return=minimal",
    body: [{
      product_id: product.id,
      source: "import",
      old_values: { ...oldValues, line_count: oldIds.length },
      new_values: { base_price: pricing.base_price, base_cost: pricing.base_cost, sale_price: null, pricing_method: b.method, markup_pct: MARKUP, rounding_rule: RULE, line_count: payload.length },
      note: `4over wholesale import: ${b.sources.join(" + ")}`,
    }],
  });
}

console.log(`\nDone: ${built.length} products, ${written} price lines written.`);
}
