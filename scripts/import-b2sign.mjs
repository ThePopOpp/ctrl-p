// Import B2Sign wholesale pricing into Ctrl+P products (Plan 1E).
//
//   node --env-file=.env.local scripts/import-b2sign.mjs            # dry run: report only, writes NOTHING
//   node --env-file=.env.local scripts/import-b2sign.mjs --apply    # writes to Supabase
//   … --only=b2-backlit-banner,b2-dtf-transfers-gang-sheets          # limit to some skus
//
// Needs migration 20261230000008_vendor_price_min_each.sql (product_vendor_prices.min_each).
//
// Inputs
//   data/b2sign/catalog.json        option structure from the logged-in crawl (scratchpad b2catalog.cjs)
//   data/b2sign/costs/*.json        sampled wholesale quotes (scratchpad b2costs.cjs + pass 2/3)
//   data/b2sign-product-map.json    reviewed with the owner: action per B2Sign product
//                                   new / review → create a Ctrl+P product, live in the shop
//                                   quote_only   → create a live quote-only product (no price lines)
//                                   overlap      → create a B2Sign DRAFT beside the 4over product it
//                                                  matches (attributes.compare_with_sku), for the owner
//                                                  to compare in /admin/products/compare and publish
//                                   switch       → replace our_sku's vendor lines with B2Sign's
//                                   skip         → untouched
//   Products B2Sign can't price right now (out of stock) are created as drafts, marked out of stock.
//
// --apply, per product:
//   - product_vendor_prices: insert the new cost lines (vendor 'b2sign'), then delete the old ones
//   - products: vendor 'b2sign', vendor_product_url, pricing_method, markup_pct 50, rounding charm_99,
//     base_price = from price, base_cost, import_sources, plus our own copy (b2sign-copy.mjs) on create.
//     Re-running updates prices only: status, copy and photos the owner has edited are left alone.
//   - product_price_history: one 'import' row

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { b2Content } from "./b2sign/b2sign-copy.mjs";
import { buildB2Rows, dbRow, fromPrice, sampleConfig, unitPrice } from "./b2sign/b2sign-lib.mjs";
import { kebab } from "./import-4over-lib.mjs";

const APPLY = process.argv.includes("--apply");
const ONLY = (() => { const a = process.argv.find((x) => x.startsWith("--only=")); return a ? new Set(a.slice(7).split(",")) : null; })();
const MARKUP = 50;
const RULE = "charm_99";
const BATCH = 500;

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "data/b2sign/catalog.json"), "utf8"));
const map = JSON.parse(fs.readFileSync(path.join(ROOT, "data/b2sign-product-map.json"), "utf8"));
const COSTS = path.join(ROOT, "data/b2sign/costs");
const costFor = (url) => {
  const f = path.join(COSTS, `${url.replace(/^\//, "").replace(/[^a-z0-9-]+/gi, "_")}.json`);
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : null;
};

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

const money = (n) => (n === null || n === undefined ? "—" : `$${Number(n).toFixed(2)}`);
const pad = (s, n) => String(s ?? "").slice(0, n).padEnd(n);
const lpad = (s, n) => String(s ?? "").slice(0, n).padStart(n);

// ─── Build ───────────────────────────────────────────────────────────────────

const itemByUrl = new Map(catalog.items.map((i) => [i.url, i]));
const problems = [];
const built = [];
// Overlap rows carry no sku/slug/name of their own: derive them like build-map does.
const overlapDef = (m) => ({ sku: `b2-${kebab(m.title)}`.slice(0, 40).replace(/-+$/, ""), slug: kebab(m.title), name: m.title });

for (const m of map.rows) {
  if (!["new", "switch", "quote_only", "review", "overlap"].includes(m.action)) continue;
  if (m.action === "overlap" && !m.our_sku) continue;
  const def = m.action === "overlap" ? overlapDef(m) : { sku: m.sku, slug: m.slug, name: m.name };
  const sku = m.action === "switch" ? m.our_sku : def.sku;
  if (ONLY && !ONLY.has(sku)) continue;
  const item = itemByUrl.get(m.b2sign_url);
  if (!item) { problems.push(`${m.b2sign_url}: not in catalog.json`); continue; }
  const res = buildB2Rows(item, costFor(item.url));
  const quoteOnly = m.action === "quote_only";
  const unpriced = !quoteOnly && !res.rows.length;
  if (unpriced && m.action === "switch") { problems.push(`${m.title}: no price lines (${res.notes.join("; ")})`); continue; }
  if (unpriced) problems.push(`${m.title}: no price lines (${res.notes.join("; ") || "out of stock"}), created as an out-of-stock draft`);
  built.push({
    map: m, def, item, sku, method: quoteOnly ? "quote_only" : res.method, rows: res.rows, notes: res.notes, unpriced,
    // Overlaps and unpriced items wait for the owner; everything else goes live.
    live: m.action !== "overlap" && !unpriced,
    fromRetail: fromPrice(res.rows, MARKUP, RULE), fromCost: fromPrice(res.rows, 0, "none"),
  });
}

const live = await sb("products?select=id,sku,slug,name,category,base_price,base_cost,vendor,status,active,pricing_method,import_sources&order=sku");
const liveBySku = new Map(live.map((p) => [p.sku, p]));
const liveBySlug = new Map(live.map((p) => [p.slug, p]));
for (const b of built) {
  if (b.map.action === "switch" && !liveBySku.has(b.sku)) problems.push(`${b.map.title}: our_sku ${b.sku} doesn't exist`);
  if (b.map.action !== "switch") {
    const clash = liveBySlug.get(b.def.slug);
    if (clash && clash.sku !== b.sku) {
      // Overlaps often share a name with the 4over product: keep both, suffix the B2Sign slug.
      if (b.map.action === "overlap" && !liveBySlug.has(`${b.def.slug}-b2sign`)) b.def = { ...b.def, slug: `${b.def.slug}-b2sign` };
      else problems.push(`${b.map.title}: slug ${b.def.slug} is taken by ${clash.sku}`);
    }
  }
}

// ─── Report ──────────────────────────────────────────────────────────────────

console.log(`B2Sign import — ${APPLY ? "APPLY (writing to Supabase)" : "DRY RUN (nothing is written)"} · markup ${MARKUP}% · ${RULE}`);
const count = (f) => built.filter(f).length;
console.log(`${built.length} products to write: ${count((b) => b.live)} live (${count((b) => b.live && b.map.action === "quote_only")} quote-only), ${count((b) => !b.live)} draft (${count((b) => b.map.action === "overlap")} beside a 4over product, ${count((b) => b.unpriced)} out of stock), ${count((b) => b.map.action === "switch")} switch\n`);
console.log(`${pad("sku", 40)} ${pad("slug", 34)} ${pad("category", 18)} ${pad("status", 6)} ${pad("method", 10)} ${lpad("lines", 5)} ${lpad("from", 8)}  sample → cost / retail`);
for (const b of built) {
  const c = sampleConfig(b.rows);
  const cost = c ? unitPrice(b.rows, c, 0, "none") : null;
  const retail = c ? unitPrice(b.rows, c, MARKUP, RULE) : null;
  console.log(`${pad(b.sku, 40)} ${pad(b.def.slug, 34)} ${pad(b.map.category, 18)} ${pad(b.live ? "live" : "draft", 6)} ${pad(b.method, 10)} ${lpad(b.rows.length, 5)} ${lpad(money(b.fromRetail), 8)}  ${c ? `${c.label} → ${money(cost)} / ${money(retail)}` : "—"}`);
}
if (process.argv.includes("--copy")) {
  console.log("\nCOPY");
  for (const b of built) {
    const t = b2Content({ name: b.def.name, category: b.map.category, item: b.item, rows: b.rows, method: b.method, quoteOnly: b.method === "quote_only" });
    console.log(`\n${b.def.name} [${b.map.category}] designer=${t.customizer_enabled}\n  ${t.short_description}\n  ${t.description}\n  ${t.specifications.map((x) => `${x.label}: ${x.value}`).join(" | ").slice(0, 300)}`);
  }
}

console.log(`\nPROBLEMS (${problems.length})`);
for (const p of problems) console.log(`  - ${p}`);

if (APPLY) await apply();
else console.log("\nDry run only. Re-run with --apply to write.");

// ─── Apply ───────────────────────────────────────────────────────────────────

async function apply() {
  if (problems.some((p) => /doesn't exist|is taken by|not in catalog/.test(p))) {
    console.error("\nStopping: fix the map problems above first.");
    process.exitCode = 1;
    return;
  }
  const now = new Date().toISOString();
  let written = 0;
  for (const b of built) {
    const vendorUrl = `https://www.b2sign.com${b.item.url}`;
    const source = { source: "b2sign", b2sign_id: b.item.id, url: vendorUrl, lines: b.rows.length, imported_at: now, notes: b.notes };
    const quoteOnly = b.method === "quote_only";
    const pricing = {
      vendor: "b2sign",
      vendor_sku: String(b.item.id),
      vendor_product_url: vendorUrl,
      pricing_method: quoteOnly ? "flat" : b.method,
      markup_pct: MARKUP,
      rounding_rule: RULE,
      base_price: quoteOnly || b.unpriced ? null : b.fromRetail,
      base_cost: quoteOnly || b.unpriced ? 0 : Math.round((b.fromCost ?? 0) * 100) / 100,
      sale_price: null,
    };
    const content = b2Content({ name: b.def.name, category: b.map.category, item: b.item, rows: b.rows, method: b.method, quoteOnly });
    let product = liveBySku.get(b.sku);
    const oldValues = product ? { base_price: product.base_price, base_cost: product.base_cost, vendor: product.vendor, pricing_method: product.pricing_method } : {};
    if (!product) {
      const attributes = {
        ...(quoteOnly ? { quote_only: true } : {}),
        ...(b.map.action === "overlap" ? { compare_with_sku: b.map.our_sku } : {}),
      };
      const insert = {
        sku: b.sku, slug: b.def.slug, name: b.def.name, category: b.map.category,
        status: b.live ? "active" : "draft", active: b.live,
        stock_status: b.unpriced ? "out_of_stock" : "in_stock",
        customizer_enabled: content.customizer_enabled && !b.unpriced,
        designer_surfaces: content.designer_surfaces,
        short_description: content.short_description,
        description: content.description,
        specifications: content.specifications,
        features: content.features,
        tags: content.tags,
        ...content.lists,
        attributes,
        import_sources: [source],
        ...pricing,
      };
      [product] = await sb("products?select=id,sku,slug", { method: "POST", body: [insert], prefer: "return=representation" });
      console.log(`+ created ${b.sku} (${b.live ? "live" : "draft"})`);
    } else {
      const patch = { ...pricing, import_sources: [...(Array.isArray(product.import_sources) ? product.import_sources.filter((s) => s?.source !== "b2sign") : []), source] };
      await sb(`products?id=eq.${product.id}`, { method: "PATCH", body: patch, prefer: "return=minimal" });
      console.log(`~ updated ${b.sku}`);
    }
    const oldIds = (await sb(`product_vendor_prices?select=id&product_id=eq.${product.id}`)).map((r) => r.id);
    const payload = b.rows.map((r) => ({ ...dbRow(r), product_id: product.id, vendor_sku: String(b.item.id), vendor_product_name: b.item.title, imported_at: now }));
    for (let i = 0; i < payload.length; i += BATCH) await sb("product_vendor_prices", { method: "POST", body: payload.slice(i, i + BATCH), prefer: "return=minimal" });
    for (let i = 0; i < oldIds.length; i += 100) await sb(`product_vendor_prices?id=in.(${oldIds.slice(i, i + 100).join(",")})`, { method: "DELETE", prefer: "return=minimal" });
    written += payload.length;
    await sb("product_price_history", {
      method: "POST", prefer: "return=minimal",
      body: [{ product_id: product.id, source: "import", old_values: { ...oldValues, line_count: oldIds.length }, new_values: { ...pricing, line_count: payload.length }, note: `B2Sign import: ${b.item.title}` }],
    });
  }
  console.log(`\nDone: ${built.length} products, ${written} price lines written.`);
}
