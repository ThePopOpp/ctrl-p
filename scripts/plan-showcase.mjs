// Plan which client brand + design style each product's catalog photo shows
// (product_showcase), using planShowcase() in lib/design/showcase.ts: best-fit
// brand per product kind, every brand used, no two "lime" brands side by side in
// a category (shop grid order: featured first, then name), wall art gets an
// artwork-only style. Rows staff edited in admin (source 'staff') are kept
// unless --replan. DRY RUN unless --apply.
//
//   node --env-file=.env.local scripts/plan-showcase.mjs            # print the plan
//   node --env-file=.env.local scripts/plan-showcase.mjs --apply    # save it
//   ... --replan    also replace staff-edited rows

import { productKind } from "../lib/ai/design-prompts.ts";
import { planShowcase } from "../lib/design/showcase.ts";

const APPLY = process.argv.includes("--apply");
const REPLAN = process.argv.includes("--replan");
const SB_URL = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
const SB_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!SB_URL || !SB_KEY) throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");

async function sb(pathAndQuery, { method = "GET", body, prefer } = {}) {
  const headers = { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}` };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (prefer) headers.Prefer = prefer;
  const res = await fetch(`${SB_URL}/rest/v1/${pathAndQuery}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  if (!res.ok) throw new Error(`Supabase ${method} ${pathAndQuery.split("?")[0]} → ${res.status}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

const [products, brands, styles, existing] = await Promise.all([
  sb("products?select=id,sku,name,category,featured&active=eq.true&deleted_at=is.null&order=featured.desc,name.asc"),
  sb("brand_kits?select=*&active=eq.true&order=sort"),
  sb("design_styles?select=*&active=eq.true&order=sort"),
  sb("product_showcase?select=product_id,source"),
]);
const staffRows = new Set(existing.filter((r) => r.source === "staff").map((r) => r.product_id));
const plan = planShowcase(
  products.map((p) => ({ id: p.id, sku: p.sku, name: p.name, category: p.category, kind: productKind({ category: p.category, productName: p.name }) })),
  brands,
  styles,
);
const brandId = new Map(brands.map((b) => [b.slug, b.id]));
const styleId = new Map(styles.map((s) => [s.slug, s.id]));
const byId = new Map(products.map((p) => [p.id, p]));

const counts = new Map();
let category = null;
for (const r of plan) {
  const p = byId.get(r.product_id);
  if (p.category !== category) { category = p.category; console.log(`\n${category}`); }
  const keep = staffRows.has(r.product_id) && !REPLAN;
  counts.set(r.brand_slug ?? "(artwork)", (counts.get(r.brand_slug ?? "(artwork)") ?? 0) + 1);
  console.log(`  ${String(p.sku).padEnd(16)} ${p.name.slice(0, 34).padEnd(34)} → ${(r.brand_slug ?? "—").padEnd(24)} ${String(r.style_slug).padEnd(26)} ${r.headline ? `"${r.headline}"` : ""}${keep ? "  (staff row kept)" : ""}`);
}
console.log(`\nBrands: ${[...counts].map(([k, v]) => `${k} ${v}`).join(" · ")}`);

if (!APPLY) {
  console.log(`\nDry run only. Re-run with --apply to save ${plan.length} showcase rows.`);
  process.exit(0);
}
const rows = plan
  .filter((r) => REPLAN || !staffRows.has(r.product_id))
  .map((r) => ({
    product_id: r.product_id,
    brand_kit_id: r.brand_slug ? brandId.get(r.brand_slug) ?? null : null,
    style_id: r.style_slug ? styleId.get(r.style_slug) ?? null : null,
    headline: r.headline,
    subline: r.subline,
    source: "planner",
    updated_at: new Date().toISOString(),
  }));
await sb("product_showcase?on_conflict=product_id", { method: "POST", body: rows, prefer: "resolution=merge-duplicates,return=minimal" });
console.log(`Saved ${rows.length} showcase rows.`);
