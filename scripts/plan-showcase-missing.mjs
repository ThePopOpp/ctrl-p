// Plan product_showcase rows (client brand + design style for the catalog
// photo) ONLY for active products that have no photo and no showcase row yet.
// Unlike scripts/plan-showcase.mjs this never touches existing rows, so brands
// already shown in published photos stay as they are.
//
// Hardware, replacement parts and shop supplies are left out: they have no
// print surface, so their photos are plain product shots (see --hardware-art).
//
// DRY RUN unless --apply (inserts only; existing rows are ignored on conflict).
//
//   node --env-file=.env.local scripts/plan-showcase-missing.mjs
//   node --env-file=.env.local scripts/plan-showcase-missing.mjs --apply
//   ... --hardware-art=<file.json>   also write an --art file for generate-product-photos.mjs
//                                    with an unbranded, no-graphic scene for each
//                                    hardware/supplies product without a photo
//   ... --skus-out=<file.json>       write { printable: {category: [sku…]}, hardware: [sku…], unbranded: [sku…] }
//   ... --include-unbranded          also plan products whose main photo is a generic, unbranded AI
//                                    photo (ai_mockups prompt used the generic placeholder design)
//                                    and whose showcase row has no generated photo yet
//   ... --replan-targets             re-plan the target products' rows too (only planner rows
//                                    with no generated photo; staff rows and done rows are kept)

import fs from "node:fs";

import { productKind } from "../lib/ai/design-prompts.ts";
import { planShowcase } from "../lib/design/showcase.ts";

const arg = (name) => {
  const hit = process.argv.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (!hit) return undefined;
  return hit.includes("=") ? hit.slice(hit.indexOf("=") + 1) : true;
};
const APPLY = arg("apply") === true;
const HARDWARE_ART = typeof arg("hardware-art") === "string" ? arg("hardware-art") : null;
const SKUS_OUT = typeof arg("skus-out") === "string" ? arg("skus-out") : null;
const INCLUDE_UNBRANDED = arg("include-unbranded") === true;
const REPLAN_TARGETS = arg("replan-targets") === true;
const ACCESSORIES = new Set(["hardware", "supplies"]);

const SB_URL = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
const SB_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!SB_URL || !SB_KEY) throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");

async function sb(pathAndQuery, { method = "GET", body, prefer } = {}) {
  if (method !== "GET" && !APPLY) throw new Error(`Refusing to ${method} without --apply`);
  const headers = { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}` };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (prefer) headers.Prefer = prefer;
  const res = await fetch(`${SB_URL}/rest/v1/${pathAndQuery}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  if (!res.ok) throw new Error(`Supabase ${method} ${pathAndQuery.split("?")[0]} → ${res.status}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

const galleryUrls = (g) =>
  (Array.isArray(g) ? g : []).map((x) => (typeof x === "string" ? x : x && typeof x === "object" ? x.url : null)).filter((u) => typeof u === "string" && /^https?:\/\//.test(u));
const hasPhoto = (p) => (typeof p.image_url === "string" && p.image_url.trim() !== "") || galleryUrls(p.photo_gallery).length > 0;

const [products, brands, styles, existing, mockups] = await Promise.all([
  sb("products?select=id,sku,name,category,featured,image_url,photo_gallery&active=eq.true&deleted_at=is.null&order=category.asc,name.asc"),
  sb("brand_kits?select=*&active=eq.true&order=sort"),
  sb("design_styles?select=*&active=eq.true&order=sort"),
  sb("product_showcase?select=product_id,source,image_url"),
  INCLUDE_UNBRANDED ? sb("ai_mockups?select=product_id,image_url,prompt&kind=eq.product_photo&status=eq.succeeded&limit=5000") : Promise.resolve([]),
]);
const rowOf = new Map(existing.map((r) => [r.product_id, r]));
const missing = products.filter((p) => !hasPhoto(p));
const printable = missing.filter((p) => !ACCESSORIES.has(p.category));
const hardware = missing.filter((p) => ACCESSORIES.has(p.category));
// Generic AI photo = the main image came from a generation whose prompt used the placeholder design.
const genericImage = new Set(mockups.filter((m) => /generic placeholder design/i.test(m.prompt ?? "")).map((m) => m.image_url));
const unbranded = INCLUDE_UNBRANDED
  ? products.filter((p) => hasPhoto(p) && !ACCESSORIES.has(p.category) && genericImage.has(p.image_url) && !rowOf.get(p.id)?.image_url && rowOf.get(p.id)?.source !== "staff")
  : [];
const replannable = (p) => { const r = rowOf.get(p.id); return !r || (REPLAN_TARGETS && r.source !== "staff" && !r.image_url); };
const toPlan = [...printable, ...unbranded].filter(replannable).sort((a, b) => (a.category ?? "").localeCompare(b.category ?? "") || a.name.localeCompare(b.name));

const plan = planShowcase(
  toPlan.map((p) => ({ id: p.id, sku: p.sku, name: p.name, category: p.category, kind: productKind({ category: p.category, productName: p.name }) })),
  brands,
  styles,
);
const byId = new Map(products.map((p) => [p.id, p]));
let category = null;
for (const r of plan) {
  const p = byId.get(r.product_id);
  if (p.category !== category) { category = p.category; console.log(`\n${category}`); }
  console.log(`  ${String(p.sku).padEnd(44)} → ${(r.brand_slug ?? "—").padEnd(24)} ${String(r.style_slug).padEnd(26)} ${r.headline ? `"${r.headline}"` : ""}`);
}
const dist = new Map();
for (const r of plan) dist.set(r.brand_slug ?? "(artwork)", (dist.get(r.brand_slug ?? "(artwork)") ?? 0) + 1);
console.log(`\nBrands: ${[...dist].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(" · ")}`);
console.log(`${missing.length} active product(s) without a photo: ${printable.length} printable, ${hardware.length} hardware/supplies (unbranded). ${unbranded.length} with a generic AI photo. ${toPlan.length} row(s) to plan.`);

if (SKUS_OUT) {
  const byCat = {};
  for (const p of printable) (byCat[p.category] ??= []).push(p.sku);
  fs.writeFileSync(SKUS_OUT, JSON.stringify({ printable: byCat, hardware: hardware.map((p) => p.sku), unbranded: unbranded.map((p) => p.sku) }, null, 2));
  console.log(`SKU lists → ${SKUS_OUT}`);
}

if (HARDWARE_ART) {
  const art = {};
  for (const p of hardware) {
    const n = p.name.toLowerCase();
    let scene;
    if (/bag|case/.test(n)) scene = `the ${p.name} on its own, closed and neatly shown standing on a clean light studio floor in a bright, minimal room`;
    else if (/tape|film|vinyl|canvas fabric/.test(n)) scene = `the ${p.name} shown as a fresh roll (and a short unrolled length where it helps) on a clean light work table in a bright, minimal print shop`;
    else if (/standoff|bracket|spike|base|sandbag|water bag|holder|clip|hanger|light|pole/.test(n)) scene = `the ${p.name} shown as sold, the parts neatly arranged or assembled on a clean light surface in a bright, minimal studio`;
    else scene = `the ${p.name}: the bare, fully assembled frame / hardware as sold, standing on a light floor in a bright, minimal room`;
    art[String(p.sku).toLowerCase()] = {
      scene,
      design:
        "This product is hardware or a supply item only: show it with NO printed graphic, no fabric print, no banner, no sign face, no artwork, no logos and no text at all. Plain, unprinted materials (aluminum, steel, plastic, fabric bag, roll) only.",
      size: null,
    };
  }
  fs.writeFileSync(HARDWARE_ART, JSON.stringify(art, null, 2));
  console.log(`Hardware art direction for ${hardware.length} product(s) → ${HARDWARE_ART}`);
}

if (!APPLY) {
  console.log(`\nDry run only. Re-run with --apply to insert ${plan.length} showcase row(s).`);
  process.exit(0);
}
const brandId = new Map(brands.map((b) => [b.slug, b.id]));
const styleId = new Map(styles.map((s) => [s.slug, s.id]));
const rows = plan.map((r) => ({
  product_id: r.product_id,
  brand_kit_id: r.brand_slug ? brandId.get(r.brand_slug) ?? null : null,
  style_id: r.style_slug ? styleId.get(r.style_slug) ?? null : null,
  headline: r.headline,
  subline: r.subline,
  source: "planner",
  updated_at: new Date().toISOString(),
}));
const resolution = REPLAN_TARGETS ? "merge-duplicates" : "ignore-duplicates";
if (rows.length) await sb("product_showcase?on_conflict=product_id", { method: "POST", body: rows, prefer: `resolution=${resolution},return=minimal` });
console.log(`Saved ${rows.length} showcase row(s) (${resolution}); rows outside the plan untouched.`);
