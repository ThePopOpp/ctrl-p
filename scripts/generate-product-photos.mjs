// Generate a photorealistic catalog photo (Gemini) for every active, non-deleted
// product that has no featured image (products.image_url empty).
//
// Mirrors app/api/admin/products/[id]/generate-photo: same Gemini helper
// (lib/ai/gemini-image.ts), same material/size wording (lib/ai/mockup-prompts.ts),
// same storage bucket and path (artwork/products/<sku>/ai-<ts>.<ext>), an
// ai_mockups row per attempt (kind 'product_photo', user_id null), and the new
// photo becomes image_url (only when empty, unless --force) and is PREPENDED to
// photo_gallery (same entry shape as the existing gallery).
//
// DRY RUN by default: lists the products and the prompt each would get. Nothing
// is generated or written without --apply.
//
//   node --env-file=.env.local scripts/generate-product-photos.mjs                    # dry run
//   node --env-file=.env.local scripts/generate-product-photos.mjs --apply            # generate + save
//   ... --only=ys,vb      only these SKUs
//   ... --limit=3         at most N products
//   ... --force           also regenerate products that already have an image_url (replaces it)
//   ... --out=<dir>       local copy folder (default: $PRODUCT_PHOTOS_OUT or <os tmp>/ctrl-p-product-photos)
//   ... --delay=2000      ms between products (default 2000)
//   ... --art=<file.json> per-SKU art direction (implies regenerating those SKUs):
//         { "<sku>": { "scene": "...", "design": "...", "notes": ["..."],
//                      "refs": ["C:/path/ref1.png"], "refsNote": "...", "text": "..." } }
//         scene/design replace the defaults; notes are added; refs are local
//         style-reference images (the product's current photo is NOT reused);
//         text lists the only words allowed in the image (default: none);
//         size replaces the size line (null drops it).
//         With --only, draft/inactive products can be targeted too.
//   ... --showcase        print each product's showcase brand + style as the sample
//         artwork (product_showcase rows from scripts/plan-showcase.mjs or admin),
//         with the brand's logo attached; replaces the featured image and records
//         product_showcase.image_url. Products without a showcase row are skipped.
//
// Env: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, GEMINI_API_KEY,
// GEMINI_IMAGE_MODEL (optional). Needs Node >= 22.18 (imports the .ts helpers
// directly via type stripping). Cost: roughly $0.10–0.25 per image.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { fetchImageAsInline, GeminiImageError, generateImage, geminiConfigured, geminiImageModel } from "../lib/ai/gemini-image.ts";
import { productKind } from "../lib/ai/design-prompts.ts";
import { materialDescription, sizeDescription } from "../lib/ai/mockup-prompts.ts";
import { productLabel, showcaseArt } from "../lib/design/showcase.ts";

// ─── Args / env ──────────────────────────────────────────────────────────────

const arg = (name) => {
  const hit = process.argv.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (!hit) return undefined;
  return hit.includes("=") ? hit.slice(hit.indexOf("=") + 1) : true;
};
const APPLY = arg("apply") === true;
const FORCE = arg("force") === true;
const ONLY = typeof arg("only") === "string" ? new Set(arg("only").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean)) : null;
const LIMIT = Number(arg("limit")) > 0 ? Number(arg("limit")) : Infinity;
const DELAY_MS = Number(arg("delay")) >= 0 && arg("delay") !== undefined ? Number(arg("delay")) : 2000;
const OUT_DIR = path.resolve(typeof arg("out") === "string" ? arg("out") : process.env.PRODUCT_PHOTOS_OUT || path.join(os.tmpdir(), "ctrl-p-product-photos"));
const ART = typeof arg("art") === "string" ? JSON.parse(fs.readFileSync(arg("art"), "utf8")) : {};
const artFor = (sku) => ART[String(sku).toLowerCase()] ?? null;
const SHOWCASE = arg("showcase") === true;
const ASPECT = "4:3"; // product cards render aspect-[4/3] (components/products/product-card.tsx)

const SB_URL = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
const SB_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!SB_URL || !SB_KEY) throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");
const BUCKET = "artwork";

async function sb(pathAndQuery, { method = "GET", body, prefer } = {}) {
  if (method !== "GET" && !APPLY) throw new Error(`Refusing to ${method} ${pathAndQuery} without --apply`);
  const headers = { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}` };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (prefer) headers.Prefer = prefer;
  const res = await fetch(`${SB_URL}/rest/v1/${pathAndQuery}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  if (!res.ok) throw new Error(`Supabase ${method} ${pathAndQuery.split("?")[0]} → ${res.status}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

async function uploadToStorage(storagePath, buffer, contentType) {
  const res = await fetch(`${SB_URL}/storage/v1/object/${BUCKET}/${storagePath}`, {
    method: "POST",
    headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, "Content-Type": contentType, "x-upsert": "false" },
    body: buffer,
  });
  if (!res.ok) throw new Error(`Storage upload → ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return `${SB_URL}/storage/v1/object/public/${BUCKET}/${storagePath}`;
}

// ─── Prompt ──────────────────────────────────────────────────────────────────

// How each product is shown. First match on "sku name category" wins. Each scene
// is a clean, uncluttered catalog setting: the product is the hero, the context
// only explains how it is used.
const SCENES = [
  [/\brider\b/, "a small real-estate rider sign hanging from the bottom of a white real-estate yard-sign frame / post arm on a neat front lawn, house softly out of focus far behind"],
  [/\brepost\b|real estate post/, "a classic white real-estate post sign: a white square post with an arm, the printed sign panel hanging from the arm by small hooks, standing in a tidy front lawn, house softly out of focus far behind"],
  [/\bbollard\b/, "a corrugated plastic sign sleeve wrapped around a cylindrical yellow steel safety bollard in front of a store parking lot, the print curving around the post"],
  [/\bfancut\b|fan cut/, "a large contour-cut corrugated plastic fan cutout (an abstract star / burst shape) on a short wooden handle, held up by a single hand at the bottom of the frame, softly blurred stadium seats behind"],
  [/yard sign|\bys\b|\bbulkcoro\b/, "a corrugated plastic (Coroplast) yard sign standing on a thin galvanized wire H-stake pushed into a neatly trimmed green lawn, camera at the sign's height and far enough back that the whole sign and stake fit in frame, background softly blurred"],
  [/a-?frame/, "an A-frame sidewalk sign standing on a clean sidewalk in front of a softly blurred storefront"],
  [/\bfl\b|feather/, "a tall feather flag (curved top, straight pole side) flying on its fiberglass pole with a ground-spike base in short grass, gentle breeze shaping the fabric, plain sky and soft blurred background"],
  [/teardrop/, "a tall teardrop-shaped flag on its bent fiberglass pole with a cross base on a clean paved plaza, gentle breeze, plain softly blurred background"],
  [/retractable|\brb(deluxe|double)?\b/, "a retractable roll-up banner stand standing upright on a light floor in a bright, minimal room, the aluminum base cassette visible and the support pole hidden behind the printed graphic"],
  [/x-?stand|\bxs\b/, "an X-stand banner (the print held at its four corners by a lightweight X-shaped frame on a tripod-style base) standing on a light floor in a bright, minimal room"],
  [/tabletop|\btd\b/, "a small tabletop retractable banner display standing on a white table top in a bright, minimal room"],
  [/tension fabric|\btfd\b/, "a large curved tension-fabric trade show backwall (pillowcase fabric graphic stretched over a tube frame) standing in a clean, softly lit exhibit space"],
  [/segstand|freestanding seg/, "a freestanding SEG fabric display: a slim aluminum frame on two feet with a taut silicone-edge fabric graphic, standing on a light floor in a bright, minimal room"],
  [/segwall|wall-mounted seg/, "a slim wall-mounted aluminum SEG frame on a light painted wall with a taut silicone-edge fabric graphic, in a bright, minimal lobby"],
  [/ledframe|led backlit/, "a slim LED backlit frame display mounted on a wall, the backlit print glowing evenly and vividly, in a softly lit modern retail interior"],
  [/backlit poster|\bbacklit\b/, "a backlit poster film glowing inside a slim illuminated lightbox on a wall in a softly lit modern interior"],
  [/pole banner|\bpbs\b/, "a pair of vertical fabric pole banners hanging from brackets on a street light pole, clear sky behind, low angle"],
  [/step.?repeat|\bsrb\b/, "a step-and-repeat banner backdrop on a telescoping stand in a clean event space, the print a repeating grid of simple abstract placeholder marks (no real logos)"],
  [/blockout15ds|double-sided 15oz/, "a double-sided blockout vinyl banner hanging from a ceiling by cords in a bright retail space, slightly angled to show both its faces"],
  [/mesh/, "a mesh banner zip-tied taut to a chain-link fence outdoors, light passing through the tiny perforations"],
  [/polyester fabric banner|polybanner/, "a polyester fabric banner with hemmed edges and grommets, hung flat and taut on a light painted wall in a bright, minimal space"],
  [/banner/, "a vinyl banner with hemmed edges and metal grommets in every corner, hung flat and taut with bungee cords on a light-colored wall, soft daylight"],
  [/tablecloth/, "a fitted custom-printed tablecloth covering a standard 6 ft folding event table, front panel printed, in a bright, minimal event space"],
  [/runner/, "a printed fabric table runner draped over the center of a table covered with a plain black tablecloth, front drop printed, bright minimal event space"],
  [/\btent\b/, "a 10 ft × 10 ft pop-up event canopy tent with a printed canopy top and valances, standing on short grass outdoors, plain sky"],
  [/car door magnet|carmagnet|\bmagnet/, "a printed car door magnet on the front door of a clean white car parked outdoors, side view of the door"],
  [/perforated|\bperf\b/, "perforated one-way window film applied to a storefront window seen from outside: the print reads boldly while the tiny dot pattern is visible up close"],
  [/window cling|clingclear|clingstd|clingwhite/, "a printed static window cling applied to the inside of a clean storefront glass window, seen from outside, faint natural reflections that never hide the print"],
  [/window graphic|windowopaque/, "an opaque printed window graphic applied to a storefront glass window, seen from outside, faint natural reflections"],
  [/sidewalk|floormetal/, "a printed aluminum sidewalk graphic adhered flat to a clean concrete sidewalk outside a shop, seen from a standing person's eye level at an angle"],
  [/floor/, "a printed vinyl floor graphic adhered flat to a polished light store floor, seen from a standing person's eye level at an angle"],
  [/wall decal|walldecal|vinyldecal|adhesive vinyl decal/, "a printed adhesive vinyl decal applied directly to a smooth light painted wall in a bright, minimal interior"],
  [/counter card/, "a counter card standing on its easel back on a clean retail checkout counter, softly blurred shop interior behind"],
  [/canvasroll|unmounted/, "an unmounted printed canvas sheet partly rolled, lying on a clean light wooden table, the printed face visible"],
  [/wall art|framed|canvas/, "a gallery-wrapped canvas print hung on a light painted wall above a minimal sideboard"],
  [/metal print|metalprint/, "a high-gloss aluminum metal print with a float mount hung on a light gallery wall, subtle reflections on the glossy surface"],
  [/acrylic/, "a clear acrylic sign mounted with four brushed-steel standoffs on a light painted office wall"],
  [/poster/, "a printed poster hung flat on a light painted wall in a bright, minimal room"],
  [/business card/, "a few business cards casually arranged on a clean light surface, one in front at a slight angle showing the printed face, card thickness visible"],
  [/bottle/, "an aluminum water bottle standing upright on a clean light surface, imprint side facing the camera"],
  [/vision art chart|\bvac\b/, "the product on a clean light surface in a bright, minimal room"],
  [/sign|board|panel|rigid|styrene|gator|alum|acm|coro|eco/, "the flat rigid sign leaning against / mounted on a light painted wall in a bright, minimal room, one edge visible so its thickness reads"],
];

// Material wording the shared helper gets wrong for some stocks. Tested against
// "<stock> <product name>"; first match wins, else materialDescription().
const MATERIALS = [
  [/bottle/, "powder-coated aluminum drinkware: the imprint follows the curve of the cylinder with natural highlights"],
  [/\d+pt\b|c2s|cardstock/, "printed paper / card stock: true thickness visible at the edges, crisp trimmed edges"],
  [/polypropylene/, "10mil polypropylene banner film: smooth satin-matte, curl-resistant, crisp edges"],
  [/adhesive vinyl/, "thin printed adhesive vinyl with a matte laminate, applied perfectly smooth with no bubbles, crisp trimmed edges"],
  [/opaque window/, "opaque printed adhesive window vinyl, applied perfectly smooth to the glass"],
  [/aluminum floor|sidewalk/, "thin textured aluminum sheet with an anti-slip laminate, lying perfectly flat on the ground"],
  [/aluminum - gloss|metal print/, "high-gloss white aluminum print panel: perfectly flat, vivid colors, mirror-like glossy surface"],
  [/heavy duty/, "solid .080\" white aluminum sheet: perfectly flat, crisp edges and corners, subtle satin sheen"],
  [/unmounted/, "17mil artist canvas, unmounted and flexible, with visible canvas weave"],
  [/cling/, "thin flexible static-cling vinyl that holds to glass without adhesive"],
  [/see through|perforated/, "perforated one-way vision window vinyl with a fine regular dot pattern of tiny holes"],
  [/floor vinyl|flexible vinyl|floor graphic/, "thin flexible vinyl with an anti-slip matte laminate, lying perfectly flat"],
  [/backlit/, "translucent backlit film, glowing evenly when lit from behind"],
  [/styrene/, "thin white styrene plastic sheet: smooth semi-gloss, slightly flexible"],
  [/eco board/, "white eco board (recyclable fiber board): smooth matte surface, clean edges with visible thickness"],
  [/blockout/, "heavy opaque blockout vinyl banner material: satin sheen, no show-through, hemmed edges with metal grommets"],
  [/tent fabric/, "printed polyester tent canopy fabric stretched over a steel frame"],
];

const SAMPLE_DESIGN =
  "Print a tasteful, generic placeholder design on the printable surface: bold abstract shapes, soft gradients and color blocks in an attractive modern palette. Absolutely no readable words, letters, numbers, logos or brand names anywhere.";

const RULES = [
  "Ultra-photorealistic e-commerce catalog photograph, indistinguishable from a real DSLR photo: soft, even, natural light with gentle realistic shadows, true-to-life colors, clean and uncluttered composition.",
  "Correct real-world scale and proportions; realistic material texture, thickness, edges and hardware.",
  "The product is the hero: centered and in sharp focus, the ENTIRE product (every edge, its top, its stand/hardware) fully inside the frame with comfortable empty margin on all sides, never cropped; the surroundings are minimal, neutral and softly out of focus.",
  "No people's faces, no added text, captions, watermarks, borders, mock UI or brand names anywhere in the image.",
];

function firstMaterial(materials) {
  if (!Array.isArray(materials) || !materials.length) return null;
  const m = materials[0];
  if (typeof m === "string") return m;
  if (m && typeof m === "object") {
    const v = m.label ?? m.name ?? m.value;
    return typeof v === "string" ? v : null;
  }
  return null;
}

function buildPrompt(p) {
  const material = p.stocks[0] ?? firstMaterial(p.materials);
  const words = [p.sku, p.name, p.category, material, p.vendorNames.join(" ")].filter(Boolean).join(" ").toLowerCase();
  const scene = SCENES.find(([re]) => re.test(words))?.[1] ?? "displayed the way this product is normally used, in a bright, minimal setting";
  const surface = Array.isArray(p.designer_surfaces) ? p.designer_surfaces[0] : null;
  const size = surface ? sizeDescription(Number(surface.width), Number(surface.height)) : null;
  const matOverride = MATERIALS.find(([re]) => re.test(`${material || ""} ${p.name}`.toLowerCase()))?.[1];
  const materialText = matOverride ? (material ? `${material} — ${matOverride}` : matOverride) : materialDescription({ name: p.name, category: p.category, material });
  const doubleSided = p.colorspecs.some((c) => /4\/4|both sides|double/i.test(c)) && /double|ds\b/i.test(`${p.sku} ${p.name}`);
  const art = p.art ?? {};
  const textRule = art.text
    ? `No watermarks, borders, mock UI or brand names. The only readable text anywhere in the image is: ${art.text}. Spell it exactly.`
    : null;
  const lines = [
    `Create a photorealistic e-commerce product photograph of ${p.name}${p.category ? ` (${p.category.replace(/-/g, " ")})` : ""}, as sold by a professional print and sign shop.`,
    "size" in art ? (art.size ? `Size: ${art.size}.` : null) : size ? `Printed area: ${size}.` : null,
    `Material: ${materialText}.`,
    doubleSided ? "It is printed on both sides." : null,
    `Scene: ${art.scene ?? scene}.`,
    ...(art.notes ?? []),
    art.refs?.length
      ? art.refsNote ?? "The attached images are style references only: match their look, finish and mood, but create a new original photo."
      : null,
    art.logoUrl
      ? "The attached image is the business's real logo: reproduce it faithfully in the printed artwork (same shape, letters and colors), sized like a real logo, not distorted."
      : null,
    art.design
      ? art.design
      : p.hasReference
      ? "The attached image is a reference photo of this exact product. Keep its shape, construction and printed artwork the same (same colors and layout); only improve the photography and setting. Do not add any brand names or website text."
      : SAMPLE_DESIGN,
    ...(textRule ? RULES.map((r) => (r.startsWith("No people's faces") ? `No people's faces. ${textRule}` : r)) : RULES),
  ];
  return lines.filter(Boolean).join("\n");
}

// ─── Gallery helper (same shape rule as the generate-photo route) ───────────

function prependToGallery(gallery, url) {
  const list = Array.isArray(gallery) ? [...gallery] : [];
  const objects = list.length > 0 && list.every((g) => g && typeof g === "object");
  return [objects ? { url } : url, ...list];
}

const galleryUrls = (gallery) =>
  (Array.isArray(gallery) ? gallery : []).map((g) => (typeof g === "string" ? g : g && typeof g === "object" ? g.url : null)).filter((u) => typeof u === "string" && /^https?:\/\//.test(u));

// ─── Load products ───────────────────────────────────────────────────────────

const products = await sb(
  `products?select=id,sku,name,category,vendor,image_url,photo_gallery,materials,designer_surfaces${ONLY ? "" : "&active=eq.true"}&deleted_at=is.null&order=sku`,
);
const vendorRows = await sb("product_vendor_prices?select=product_id,stock,vendor_product_name,colorspec&limit=20000");
const byProduct = new Map();
for (const r of vendorRows) {
  const e = byProduct.get(r.product_id) ?? { stocks: new Set(), names: new Set(), colors: new Set() };
  if (r.stock) e.stocks.add(r.stock);
  if (r.vendor_product_name) e.names.add(r.vendor_product_name);
  if (r.colorspec) e.colors.add(r.colorspec);
  byProduct.set(r.product_id, e);
}

// --showcase: brand + style art direction from product_showcase (see lib/design/showcase.ts).
const showcaseByProduct = new Map();
if (SHOWCASE) {
  const [rows, brands, styles] = await Promise.all([
    sb("product_showcase?select=product_id,brand_kit_id,style_id,headline,subline"),
    sb("brand_kits?select=*"),
    sb("design_styles?select=*"),
  ]);
  const brandById = new Map(brands.map((b) => [b.id, b]));
  const styleById = new Map(styles.map((s) => [s.id, s]));
  for (const r of rows) {
    const style = styleById.get(r.style_id);
    if (!style) continue;
    showcaseByProduct.set(r.product_id, { row: r, brand: brandById.get(r.brand_kit_id) ?? null, style });
  }
}
function showcaseArtFor(p) {
  const sc = showcaseByProduct.get(p.id);
  if (!sc) return null;
  const kind = productKind({ category: p.category, productName: p.name });
  const art = showcaseArt({ brand: sc.brand, style: sc.style, productLabel: productLabel(p.name), kind, headline: sc.row.headline, sub: sc.row.subline });
  const logoUrl = sc.brand && !sc.style.artwork_only ? sc.brand.logo_url ?? sc.brand.logo_dark_url ?? null : null;
  return {
    design: art.design,
    text: art.text.length ? art.text.map((t) => `"${t}"`).join(", ") : undefined,
    logoUrl,
    showcase: `${sc.brand?.slug ?? "artwork"} · ${sc.style.slug}`,
  };
}

const hasImage = (p) => typeof p.image_url === "string" && p.image_url.trim() !== "";
let targets = SHOWCASE
  ? products.filter((p) => showcaseByProduct.has(p.id))
  : products.filter((p) => FORCE || artFor(p.sku) || !hasImage(p));
if (ONLY) targets = targets.filter((p) => ONLY.has(String(p.sku).toLowerCase()));
// No featured image but real photos already in the gallery: staff should pick one
// rather than replace it with an AI photo. Generated only when named in --only or with --force.
const galleryOnly = SHOWCASE ? [] : targets.filter((p) => !FORCE && !ONLY && !hasImage(p) && galleryUrls(p.photo_gallery).length > 0);
targets = targets.filter((p) => !galleryOnly.includes(p));
targets = targets.slice(0, LIMIT);

for (const p of targets) {
  const v = byProduct.get(p.id);
  p.stocks = v ? [...v.stocks] : [];
  p.vendorNames = v ? [...v.names] : [];
  p.colorspecs = v ? [...v.colors] : [];
  // Like the route, an existing image is the reference: image_url, else the first gallery photo.
  p.art = artFor(p.sku) ?? (SHOWCASE ? showcaseArtFor(p) : null);
  // With art direction the old photo is not a reference (it would carry its old artwork over).
  p.referenceUrl = p.art ? null : hasImage(p) ? p.image_url : galleryUrls(p.photo_gallery)[0] ?? null;
  p.hasReference = !!p.referenceUrl;
  p.prompt = buildPrompt(p);
}

const withImage = products.filter(hasImage).length;
console.log(
  `${APPLY ? "APPLY" : "DRY RUN"}: ${products.length} active product(s), ${withImage} with an image_url, ${targets.length} to generate` +
    `${ONLY ? ` (--only ${[...ONLY].join(",")})` : ""}${Number.isFinite(LIMIT) ? ` (--limit ${LIMIT})` : ""}${FORCE ? " (--force)" : ""}. Model: ${geminiImageModel()}, aspect ${ASPECT}.\n`,
);
for (const p of targets) {
  console.log(`── ${p.sku} · ${p.name} · ${p.category ?? "-"} · vendor ${p.vendor ?? "-"}${hasImage(p) ? " · HAS IMAGE (will replace)" : ""}`);
  console.log(`   stock: ${p.stocks.join(" | ") || firstMaterial(p.materials) || "-"}${p.vendorNames.length ? `   4over: ${p.vendorNames.join(" | ")}` : ""}`);
  if (p.referenceUrl) console.log(`   reference: ${p.referenceUrl}`);
  if (p.art?.showcase) console.log(`   showcase: ${p.art.showcase}${p.art.logoUrl ? ` · logo ${p.art.logoUrl}` : ""}`);
  if (!APPLY) console.log(p.prompt.split("\n").map((l) => `   > ${l}`).join("\n"));
}

for (const p of galleryOnly) {
  console.log(`-- skipped ${p.sku} · ${p.name}: no image_url but ${galleryUrls(p.photo_gallery).length} gallery photo(s) (${galleryUrls(p.photo_gallery)[0]}); pass --only=${p.sku} to generate anyway`);
}

if (!APPLY) {
  console.log(`\nDry run only. Re-run with --apply to generate ${targets.length} photo(s) (≈ $${(targets.length * 0.1).toFixed(2)}–$${(targets.length * 0.25).toFixed(2)}).`);
  process.exit(0);
}
if (!geminiConfigured()) throw new Error("GEMINI_API_KEY is not set; nothing generated.");

// ─── Generate ────────────────────────────────────────────────────────────────

fs.mkdirSync(OUT_DIR, { recursive: true });
console.log(`Local copies → ${OUT_DIR}\n`);

// Errors that will fail for every product: stop instead of burning through the list.
const FATAL = /not[_ ]?found|is not supported|RESOURCE_EXHAUSTED|quota|API[_ ]key|API_KEY_INVALID|PERMISSION_DENIED|UNAUTHENTICATED|billing|not_configured/i;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const results = [];
let stopped = null;
for (const [i, p] of targets.entries()) {
  if (i > 0) await sleep(DELAY_MS);
  const label = `[${i + 1}/${targets.length}] ${p.sku}`;
  const t0 = Date.now();
  let mockupId = null;
  try {
    const reference = p.referenceUrl ? await fetchImageAsInline(p.referenceUrl) : null;
    const artRefs = (p.art?.refs ?? []).map((file) => ({
      mimeType: /\.png$/i.test(file) ? "image/png" : /\.webp$/i.test(file) ? "image/webp" : "image/jpeg",
      data: fs.readFileSync(file).toString("base64"),
    }));
    if (p.art?.logoUrl) {
      const logo = await fetchImageAsInline(p.art.logoUrl);
      if (logo) artRefs.push(logo);
    }
    const prompt = reference ? p.prompt : p.hasReference ? buildPrompt({ ...p, hasReference: false }) : p.prompt;
    try {
      const row = await sb("ai_mockups?select=id", {
        method: "POST",
        prefer: "return=representation",
        body: { user_id: null, product_id: p.id, kind: "product_photo", scene: "catalog_auto", prompt, model: geminiImageModel(), status: "pending" },
      });
      mockupId = row?.[0]?.id ?? null;
    } catch (e) {
      console.warn(`${label}: (ai_mockups log skipped: ${e.message})`);
    }

    let image;
    let lastError;
    for (let attempt = 1; attempt <= 2 && !image; attempt++) {
      try {
        image = await generateImage({ prompt, images: reference ? [reference] : artRefs, aspectRatio: ASPECT });
      } catch (e) {
        lastError = e;
        const msg = e instanceof Error ? e.message : String(e);
        if ((e instanceof GeminiImageError && e.code === "not_configured") || FATAL.test(msg)) throw Object.assign(e, { fatal: true });
        if (attempt === 1) {
          console.warn(`${label}: attempt 1 failed (${msg}); retrying in 5s`);
          await sleep(5000);
        }
      }
    }
    if (!image) throw lastError;

    const ext = image.mimeType === "image/png" ? "png" : image.mimeType === "image/webp" ? "webp" : "jpg";
    const buffer = Buffer.from(image.data, "base64");
    const safeSku = String(p.sku || p.id).replace(/[^a-z0-9._-]+/gi, "-");
    fs.writeFileSync(path.join(OUT_DIR, `${safeSku}.${ext}`), buffer);
    fs.writeFileSync(path.join(OUT_DIR, `${safeSku}.prompt.txt`), prompt);

    const storagePath = `products/${safeSku}/ai-${Date.now()}.${ext}`;
    const imageUrl = await uploadToStorage(storagePath, buffer, image.mimeType);

    if (mockupId) {
      await sb(`ai_mockups?id=eq.${mockupId}`, {
        method: "PATCH",
        prefer: "return=minimal",
        body: { status: "succeeded", image_url: imageUrl, storage_path: storagePath, model: image.model, error: null },
      }).catch((e) => console.warn(`${label}: (ai_mockups update failed: ${e.message})`));
    }

    // Re-read right before writing so a photo staff added meanwhile is never overwritten.
    const [fresh] = await sb(`products?select=image_url,photo_gallery&id=eq.${p.id}`);
    const update = { photo_gallery: prependToGallery(fresh?.photo_gallery, imageUrl) };
    const replaced = hasImage(fresh ?? {});
    if (!replaced || FORCE || p.art) update.image_url = imageUrl;
    await sb(`products?id=eq.${p.id}`, { method: "PATCH", prefer: "return=minimal", body: update });
    if (p.art?.showcase) {
      await sb(`product_showcase?product_id=eq.${p.id}`, { method: "PATCH", prefer: "return=minimal", body: { image_url: imageUrl, generated_at: new Date().toISOString() } })
        .catch((e) => console.warn(`${label}: (product_showcase update failed: ${e.message})`));
    }

    const secs = ((Date.now() - t0) / 1000).toFixed(1);
    console.log(`${label}: OK ${secs}s ${(buffer.length / 1024).toFixed(0)} KB ${image.mimeType}${update.image_url ? "" : " (gallery only: image_url was set meanwhile)"}\n    ${imageUrl}`);
    results.push({ sku: p.sku, ok: true, url: imageUrl, featured: !!update.image_url });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error(`${label}: FAILED ${msg}`);
    if (mockupId) {
      await sb(`ai_mockups?id=eq.${mockupId}`, { method: "PATCH", prefer: "return=minimal", body: { status: "failed", error: msg.slice(0, 1000) } }).catch(() => {});
    }
    results.push({ sku: p.sku, ok: false, error: msg });
    if (e?.fatal) {
      stopped = msg;
      break;
    }
  }
}

// ─── Summary ─────────────────────────────────────────────────────────────────

const ok = results.filter((r) => r.ok);
const failed = results.filter((r) => !r.ok);
console.log(`\nSUMMARY: ${ok.length} generated, ${failed.length} failed, ${targets.length - results.length} not attempted (of ${targets.length}).`);
if (failed.length) console.log(`Failures:\n  ${failed.map((r) => `${r.sku}: ${r.error}`).join("\n  ")}`);
if (stopped) console.log(`\nSTOPPED EARLY on an error that would repeat for every product:\n  ${stopped}`);
console.log(`Local copies: ${OUT_DIR}`);
process.exit(failed.length ? 1 : 0);
