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
//                                   new        → create a Ctrl+P product (inactive until reviewed)
//                                   switch     → replace our_sku's vendor lines with B2Sign's
//                                   quote_only → create a quote-only product (no price lines)
//                                   overlap / review / skip → untouched
//
// --apply, per product:
//   - product_vendor_prices: insert the new cost lines (vendor 'b2sign'), then delete the old ones
//   - products: vendor 'b2sign', vendor_product_url, pricing_method, markup_pct 50, rounding charm_99,
//     base_price = from price, base_cost, import_sources; new products are created with
//     status 'draft' and active=false so nothing goes live before the owner reviews it
//   - product_price_history: one 'import' row

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { buildB2Rows, dbRow, fromPrice, sampleConfig, unitPrice } from "./b2sign/b2sign-lib.mjs";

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
for (const m of map.rows) {
  if (!["new", "switch", "quote_only"].includes(m.action)) continue;
  const sku = m.action === "switch" ? m.our_sku : m.sku;
  if (ONLY && !ONLY.has(sku)) continue;
  const item = itemByUrl.get(m.b2sign_url);
  if (!item) { problems.push(`${m.b2sign_url}: not in catalog.json`); continue; }
  const res = buildB2Rows(item, costFor(item.url));
  if (m.action !== "quote_only" && !res.rows.length) { problems.push(`${m.title}: no price lines (${res.notes.join("; ")})`); continue; }
  built.push({
    map: m, item, sku, method: m.action === "quote_only" ? "quote_only" : res.method, rows: res.rows, notes: res.notes,
    fromRetail: fromPrice(res.rows, MARKUP, RULE), fromCost: fromPrice(res.rows, 0, "none"),
  });
}

const live = await sb("products?select=id,sku,slug,name,category,base_price,base_cost,vendor,status,active,pricing_method,import_sources&order=sku");
const liveBySku = new Map(live.map((p) => [p.sku, p]));
const liveBySlug = new Map(live.map((p) => [p.slug, p]));
for (const b of built) {
  if (b.map.action === "switch" && !liveBySku.has(b.sku)) problems.push(`${b.map.title}: our_sku ${b.sku} doesn't exist`);
  if (b.map.action !== "switch") {
    const clash = liveBySlug.get(b.map.slug);
    if (clash && clash.sku !== b.sku) problems.push(`${b.map.title}: slug ${b.map.slug} is taken by ${clash.sku}`);
  }
}

// Comparison for overlaps: B2Sign at our markup vs what we charge now (4over) for the same config.
const overlaps = ONLY ? [] : map.rows.filter((m) => m.action === "overlap" && m.our_sku);
const ourRows = new Map();
if (overlaps.length) {
  const ids = [...new Set(overlaps.map((m) => liveBySku.get(m.our_sku)?.id).filter(Boolean))];
  for (let i = 0; i < ids.length; i += 40) {
    const rows = await sb(`product_vendor_prices?select=product_id,stock,colorspec,pricing_method,fixed_size_label,width_min,width_max,height_min,height_max,qty_from,qty_to,rate_sq_in,min_each,price_each&product_id=in.(${ids.slice(i, i + 40).join(",")})`);
    for (const r of rows) { if (!ourRows.has(r.product_id)) ourRows.set(r.product_id, []); ourRows.get(r.product_id).push(r); }
  }
}

// ─── Report ──────────────────────────────────────────────────────────────────

console.log(`B2Sign import — ${APPLY ? "APPLY (writing to Supabase)" : "DRY RUN (nothing is written)"} · markup ${MARKUP}% · ${RULE}`);
console.log(`${built.length} products to write (${built.filter((b) => b.map.action === "new").length} new, ${built.filter((b) => b.map.action === "switch").length} switch, ${built.filter((b) => b.map.action === "quote_only").length} quote-only)\n`);
console.log(`${pad("sku", 34)} ${pad("category", 18)} ${pad("method", 10)} ${lpad("lines", 5)} ${lpad("from", 8)}  sample → cost / retail   notes`);
for (const b of built) {
  const c = sampleConfig(b.rows);
  const cost = c ? unitPrice(b.rows, c, 0, "none") : null;
  const retail = c ? unitPrice(b.rows, c, MARKUP, RULE) : null;
  console.log(`${pad(b.sku, 34)} ${pad(b.map.category, 18)} ${pad(b.method, 10)} ${lpad(b.rows.length, 5)} ${lpad(money(b.fromRetail), 8)}  ${c ? `${c.label} → ${money(cost)} / ${money(retail)}` : "—"}   ${b.notes.join("; ").slice(0, 160)}`);
}

if (overlaps.length) {
  console.log(`\nALREADY SOLD VIA 4OVER — B2Sign at ${MARKUP}% vs our current price (same size, qty 1, base only)`);
  console.log(`${pad("our sku", 12)} ${pad("B2Sign product", 40)} ${pad("config", 22)} ${lpad("B2 cost", 9)} ${lpad("B2 retail", 10)} ${lpad("ours now", 9)}`);
  for (const m of overlaps) {
    const item = itemByUrl.get(m.b2sign_url);
    const res = item ? buildB2Rows(item, costFor(item.url)) : { rows: [] };
    const p = liveBySku.get(m.our_sku);
    const mine = p ? ourRows.get(p.id) ?? [] : [];
    const c = sampleConfig(res.rows);
    const b2c = c ? unitPrice(res.rows, c, 0, "none") : null;
    const b2r = c ? unitPrice(res.rows, c, MARKUP, RULE) : null;
    const ours = c && mine.length ? unitPrice(mine, { ...c, stock: null, colorspec: null }, Number(p.markup_pct ?? 75), "charm_99") : null;
    console.log(`${pad(m.our_sku, 12)} ${pad(m.title, 40)} ${pad(c?.label ?? "—", 22)} ${lpad(money(b2c), 9)} ${lpad(money(b2r), 10)} ${lpad(money(ours), 9)}`);
  }
}

console.log(`\nPROBLEMS (${problems.length})`);
for (const p of problems) console.log(`  - ${p}`);

if (APPLY) await apply();
else console.log("\nDry run only. Re-run with --apply to write.");

// ─── Apply ───────────────────────────────────────────────────────────────────

async function apply() {
  if (problems.some((p) => /doesn't exist|is taken by/.test(p))) {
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
      base_price: quoteOnly ? null : b.fromRetail,
      base_cost: quoteOnly ? null : Math.round((b.fromCost ?? 0) * 100) / 100,
      sale_price: null,
    };
    let product = liveBySku.get(b.sku);
    const oldValues = product ? { base_price: product.base_price, base_cost: product.base_cost, vendor: product.vendor, pricing_method: product.pricing_method } : {};
    if (!product) {
      const insert = {
        sku: b.sku, slug: b.map.slug, name: b.map.name, category: b.map.category,
        status: "draft", active: false, customizer_enabled: !quoteOnly,
        attributes: quoteOnly ? { quote_only: true } : {},
        import_sources: [source],
        ...pricing,
      };
      [product] = await sb("products?select=id,sku,slug", { method: "POST", body: [insert], prefer: "return=representation" });
      console.log(`+ created ${b.sku} (draft)`);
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
