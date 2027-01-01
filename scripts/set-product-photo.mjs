// Publish a local image as a product's main photo (same storage path, gallery
// and ai_mockups conventions as scripts/generate-product-photos.mjs), or take a
// bad photo out of a product's gallery. DRY RUN unless --apply.
//
//   node --env-file=.env.local scripts/set-product-photo.mjs --sku=bollard --file=C:/path/photo.jpg \
//        [--prefix=wrap] [--note="how it was made"] [--drop=<url>,<url>] --apply
//   node --env-file=.env.local scripts/set-product-photo.mjs --sku=<sku> --drop=<url> --apply
//
//   --file    the new main photo: uploaded to artwork/products/<sku>/<prefix>-<ts>.<ext>,
//             set as image_url, PREPENDED to photo_gallery, logged to ai_mockups
//             (kind product_photo) and recorded on product_showcase.image_url if a row exists
//   --drop    gallery URLs to remove (the storage files are kept). If image_url is
//             dropped without --file, the next gallery photo becomes image_url (or null).

import fs from "node:fs";
import path from "node:path";

const arg = (name) => {
  const hit = process.argv.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (!hit) return undefined;
  return hit.includes("=") ? hit.slice(hit.indexOf("=") + 1) : true;
};
const APPLY = arg("apply") === true;
const SKU = arg("sku");
const FILE = typeof arg("file") === "string" ? arg("file") : null;
const PREFIX = typeof arg("prefix") === "string" ? arg("prefix") : "photo";
const NOTE = typeof arg("note") === "string" ? arg("note") : "Local image published with scripts/set-product-photo.mjs";
const DROP = new Set(typeof arg("drop") === "string" ? arg("drop").split(",").map((s) => s.trim()).filter(Boolean) : []);
if (typeof SKU !== "string" || (!FILE && !DROP.size)) throw new Error("Usage: --sku=<sku> (--file=<image> and/or --drop=<url,…>) [--apply]");

const SB_URL = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
const SB_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!SB_URL || !SB_KEY) throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");
async function sb(q, { method = "GET", body, prefer } = {}) {
  if (method !== "GET" && !APPLY) throw new Error(`Refusing to ${method} without --apply`);
  const headers = { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}` };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (prefer) headers.Prefer = prefer;
  const res = await fetch(`${SB_URL}/rest/v1/${q}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  if (!res.ok) throw new Error(`Supabase ${method} ${q.split("?")[0]} → ${res.status}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

const [p] = await sb(`products?select=id,sku,name,image_url,photo_gallery&sku=eq.${encodeURIComponent(SKU)}&deleted_at=is.null`);
if (!p) throw new Error(`No product with sku ${SKU}`);
const urlOf = (g) => (typeof g === "string" ? g : g && typeof g === "object" ? g.url : null);
const gallery = Array.isArray(p.photo_gallery) ? p.photo_gallery : [];
const kept = gallery.filter((g) => !DROP.has(urlOf(g)));
console.log(`${p.sku} · ${p.name}\n  image_url: ${p.image_url}\n  gallery:   ${gallery.map(urlOf).join("\n             ")}`);
for (const u of DROP) if (!gallery.some((g) => urlOf(g) === u) && p.image_url !== u) console.warn(`  (not in gallery: ${u})`);

let newUrl = null;
let storagePath = null;
let contentType = null;
if (FILE) {
  const ext = path.extname(FILE).slice(1).toLowerCase().replace("jpeg", "jpg");
  contentType = ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";
  const safeSku = String(p.sku).replace(/[^a-z0-9._-]+/gi, "-");
  storagePath = `products/${safeSku}/${PREFIX}-${Date.now()}.${ext}`;
  newUrl = `${SB_URL}/storage/v1/object/public/artwork/${storagePath}`;
}
const objects = kept.length > 0 && kept.every((g) => g && typeof g === "object");
const nextGallery = newUrl ? [objects ? { url: newUrl } : newUrl, ...kept] : kept;
const nextImage = newUrl ?? (DROP.has(p.image_url) ? urlOf(kept[0]) ?? null : p.image_url);
console.log(`\n→ image_url: ${nextImage}\n→ gallery:   ${nextGallery.map(urlOf).join("\n             ")}`);

if (!APPLY) {
  console.log("\nDry run only. Re-run with --apply.");
  process.exit(0);
}
if (FILE) {
  const res = await fetch(`${SB_URL}/storage/v1/object/artwork/${storagePath}`, {
    method: "POST",
    headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, "Content-Type": contentType, "x-upsert": "false" },
    body: fs.readFileSync(FILE),
  });
  if (!res.ok) throw new Error(`Storage upload → ${res.status}: ${(await res.text()).slice(0, 300)}`);
  await sb("ai_mockups", {
    method: "POST",
    prefer: "return=minimal",
    body: { user_id: null, product_id: p.id, kind: "product_photo", scene: "catalog_auto", prompt: NOTE, model: "local-file", status: "succeeded", image_url: newUrl, storage_path: storagePath },
  }).catch((e) => console.warn(`(ai_mockups log skipped: ${e.message})`));
}
await sb(`products?id=eq.${p.id}`, { method: "PATCH", prefer: "return=minimal", body: { image_url: nextImage, photo_gallery: nextGallery } });
if (newUrl) {
  await sb(`product_showcase?product_id=eq.${p.id}`, { method: "PATCH", prefer: "return=minimal", body: { image_url: newUrl, generated_at: new Date().toISOString() } }).catch(() => {});
}
console.log("\nSaved.");
