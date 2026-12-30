// Copy each client's logo (data/brand-kits.json logo_source / logo_dark_source,
// public URLs on the client's own site) into the public "templates" bucket as
// PNG (SVGs are rasterized with sharp, because Gemini only takes bitmaps), then
// set brand_kits.logo_url / logo_dark_url. One polite request per file with a
// generic User-Agent. DRY RUN unless --apply. --only=slug,slug to limit.
//
//   node --env-file=.env.local scripts/import-brand-logos.mjs --apply

import fs from "node:fs";
import path from "node:path";

import sharp from "sharp";

const APPLY = process.argv.includes("--apply");
const onlyArg = process.argv.find((a) => a.startsWith("--only="));
const ONLY = onlyArg ? new Set(onlyArg.slice(7).split(",")) : null;
const SB_URL = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
const SB_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!SB_URL || !SB_KEY) throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");
const UA = "Mozilla/5.0 (compatible; CtrlP-AssetFetcher/1.0)";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const root = path.resolve(import.meta.dirname, "..");
const brands = JSON.parse(fs.readFileSync(path.join(root, "data/brand-kits.json"), "utf8")).brands.filter((b) => !ONLY || ONLY.has(b.slug));

/** Download a logo and return a PNG buffer (max 1200 px wide, transparent background kept). */
async function fetchPng(url) {
  const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "image/*,*/*;q=0.8" }, redirect: "follow" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const type = res.headers.get("content-type") || "";
  const isSvg = /svg/i.test(type) || /\.svg(\?|$)/i.test(url) || buf.subarray(0, 300).toString("utf8").includes("<svg");
  if (!isSvg && !/^image\//i.test(type)) throw new Error(`not an image (${type || "unknown type"})`);
  const img = isSvg ? sharp(buf, { density: 300 }) : sharp(buf);
  return img.resize({ width: 1200, height: 1200, fit: "inside", withoutEnlargement: !isSvg }).png().toBuffer();
}

async function upload(storagePath, buffer) {
  const res = await fetch(`${SB_URL}/storage/v1/object/templates/${storagePath}`, {
    method: "POST",
    headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, "Content-Type": "image/png", "x-upsert": "true" },
    body: buffer,
  });
  if (!res.ok) throw new Error(`storage ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return `${SB_URL}/storage/v1/object/public/templates/${storagePath}`;
}

async function patchBrand(slug, body) {
  const res = await fetch(`${SB_URL}/rest/v1/brand_kits?slug=eq.${encodeURIComponent(slug)}`, {
    method: "PATCH",
    headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`brand_kits PATCH ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

console.log(`${APPLY ? "APPLY" : "DRY RUN"}: ${brands.length} brand(s)`);
const report = [];
for (const b of brands) {
  const update = {};
  for (const [field, src, file] of [["logo_url", b.logo_source, "logo.png"], ["logo_dark_url", b.logo_dark_source, "logo-dark.png"]]) {
    if (!src) continue;
    if (!APPLY) { console.log(`  ${b.slug} ${field} ← ${src}`); continue; }
    try {
      const png = await fetchPng(src);
      const meta = await sharp(png).metadata();
      update[field] = await upload(`brands/${b.slug}/${file}`, png);
      console.log(`  ${b.slug} ${field}: OK ${meta.width}×${meta.height}`);
      report.push({ slug: b.slug, field, ok: true });
    } catch (e) {
      console.log(`  ${b.slug} ${field}: FAILED ${e.message}`);
      report.push({ slug: b.slug, field, ok: false, error: e.message });
    }
    await sleep(800);
  }
  if (APPLY && Object.keys(update).length) await patchBrand(b.slug, update);
}
if (APPLY) console.log(`\n${report.filter((r) => r.ok).length} saved, ${report.filter((r) => !r.ok).length} failed.`);
