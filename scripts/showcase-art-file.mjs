// Build an --art file for scripts/generate-product-photos.mjs from product_showcase
// (brand + style), with product-specific SCENES for the B2Sign catalog (trade show
// booths, channel letters, tent walls, transfers, …) that the generic scene list
// does not describe. Read-only: it only reads the DB and writes local files.
//
//   node --env-file=.env.local scripts/showcase-art-file.mjs --skus=a,b,c --out=art.json --logos=<dir>
//   node --env-file=.env.local scripts/showcase-art-file.mjs --missing --out=art.json --logos=<dir>
//
//   --missing   every active product with a showcase row and no photo yet
//   --logos     folder for the brands' logo files (attached as references)
//
// Then: generate-product-photos.mjs --only=<skus> --art=art.json --apply
// (the art file replaces the showcase art, so the logo is passed as a local ref).

import fs from "node:fs";
import path from "node:path";

import { productKind } from "../lib/ai/design-prompts.ts";
import { productLabel, showcaseArt } from "../lib/design/showcase.ts";

const arg = (name) => {
  const hit = process.argv.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (!hit) return undefined;
  return hit.includes("=") ? hit.slice(hit.indexOf("=") + 1) : true;
};
const SKUS = typeof arg("skus") === "string" ? new Set(arg("skus").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean)) : null;
const MISSING = arg("missing") === true;
const OUT = typeof arg("out") === "string" ? arg("out") : null;
const LOGOS = typeof arg("logos") === "string" ? arg("logos") : null;
if (!OUT || !LOGOS || (!SKUS && !MISSING)) throw new Error("Usage: --skus=a,b | --missing, --out=<file.json>, --logos=<dir>");

const SB_URL = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
const SB_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!SB_URL || !SB_KEY) throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");
async function sb(q) {
  const res = await fetch(`${SB_URL}/rest/v1/${q}`, { headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}` } });
  if (!res.ok) throw new Error(`Supabase GET ${q.split("?")[0]} → ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return res.json();
}

const galleryUrls = (g) =>
  (Array.isArray(g) ? g : []).map((x) => (typeof x === "string" ? x : x && typeof x === "object" ? x.url : null)).filter((u) => typeof u === "string" && /^https?:\/\//.test(u));
const hasPhoto = (p) => (typeof p.image_url === "string" && p.image_url.trim() !== "") || galleryUrls(p.photo_gallery).length > 0;

// First match on "sku name category" wins. Only the scene changes; the brand art stays.
const SCENES = [
  [/20x20ft.*booth/, "a complete 20 ft × 20 ft island custom trade show booth in a clean, softly lit exhibition hall: tall printed fabric walls / towers, a branded reception counter and a hanging sign, the whole booth in frame, seen from the aisle at a slight angle, empty of people"],
  [/10x20ft.*booth/, "a complete 10 ft × 20 ft inline custom trade show booth in a clean, softly lit exhibition hall: a wide printed fabric backwall with side panels and a branded reception counter, the whole booth in frame, seen from the aisle, empty of people"],
  [/10x10ft.*booth/, "a complete 10 ft × 10 ft inline custom trade show booth in a clean, softly lit exhibition hall: a printed fabric backwall, a side panel and a branded reception counter, the whole booth in frame, seen from the aisle, empty of people"],
  [/seg backlit/, "a freestanding backlit SEG fabric display, the silicone-edge fabric graphic glowing evenly from inside its slim aluminum frame, standing in a softly lit exhibit space"],
  [/velcro.*pop up|pop.?up display graphics/, "a curved or straight fabric pop-up display (collapsible frame covered by a printed fabric graphic attached with velcro) standing in a clean, softly lit exhibit space"],
  [/podium/, "a portable trade-show podium / counter wrapped in a printed fabric graphic, with a flat top, standing on a light floor in a clean exhibit space"],
  [/custom seg fabric/, "a printed silicone-edge (SEG) fabric graphic installed taut in a slim aluminum wall frame in a bright, minimal lobby"],
  [/tension fabric/, "a large tension-fabric trade show backwall (pillowcase fabric graphic stretched over a tube frame) standing in a clean, softly lit exhibit space"],
  [/tent walls?/, "a 10 ft × 10 ft pop-up canopy tent outdoors on short grass with a printed full back wall and half side walls hanging from its frame, canopy in a matching solid color, plain sky"],
  [/tent flag/, "a small rectangular printed flag mounted on the corner leg of a pop-up canopy tent outdoors on short grass, plain sky"],
  [/laser cut metal/, "laser-cut brushed-metal letters and logo mark mounted with standoffs on a smooth light stone wall in a modern lobby"],
  [/channel letter|face.?lit|reverse.?lit|reverse acrylic/, "illuminated 3D channel-letter sign mounted on a clean modern storefront facade at dusk, the letters glowing evenly (halo glow behind the letters for reverse-lit), building softly out of focus"],
  [/dry.?erase/, "the sign with a glossy dry-erase laminate on a light wall / easel in a bright room, a clean blank write-on area in the design and a dry-erase marker resting on the ledge"],
  [/reflective car magnet/, "a reflective printed car door magnet on the front door of a clean white car parked outdoors, side view of the door"],
  [/reflective/, "the reflective sign outdoors on a clean post / stand, photographed with a soft fill flash so the retro-reflective print glows slightly, dusk background softly out of focus"],
  [/snap poster hanger/, "an aluminum snap-frame poster hanger (snap rails top and bottom) holding the printed poster on a light painted wall in a bright lobby"],
  [/poster stand/, "a floor-standing poster stand holding the printed poster at eye level in a bright, minimal lobby"],
  [/simposign/, "a white plastic SimpoSign sidewalk A-frame sign with printed inserts on both faces, standing on a clean sidewalk in front of a softly blurred storefront"],
  [/signicade|a-?frame/, "an A-frame sidewalk sign with printed panels standing on a clean sidewalk in front of a softly blurred storefront"],
  [/real estate frame/, "a metal real-estate yard-sign frame holding the printed sign panel on a neat front lawn, house softly out of focus far behind"],
  [/magnetic wood frame/, "a magnetic wooden poster hanger (natural wood rails top and bottom, hanging cord) holding the printed print on a light painted wall above a minimal sideboard"],
  [/hand.?held banner/, "a long hand-held fabric banner with two handle poles held up at a community event, only hands visible (no faces), softly blurred outdoor background"],
  [/round table cover/, "a fitted round custom-printed table cover on a round event table in a bright, minimal event space"],
  [/stretch table cover/, "a stretch spandex custom-printed table cover tightly fitted on a 6 ft event table in a bright, minimal event space"],
  [/solid color table throw/, "a plain solid-color table throw in the brand's main color draped over a 6 ft event table in a bright, minimal event space"],
  [/table cover/, "a fitted custom-printed table cover on a 6 ft event table, front panel printed, in a bright, minimal event space"],
  [/pole flag|rectangle flag/, "a rectangular printed flag flying on a flagpole against a clear sky, gentle breeze"],
  [/desktop teardrop/, "a small desktop teardrop flag on its mini stand on a clean reception desk, softly blurred office behind"],
  [/stock flag|convex flag/, "a tall feather flag flying on its fiberglass pole with a ground-spike base in short grass, gentle breeze shaping the fabric, plain sky and soft blurred background"],
  [/dtf transfers gang/, "a printed DTF transfer gang sheet (several copies of the design on clear film) lying on a light work table beside a folded t-shirt that has the same design heat-pressed on it"],
  [/uv dtf/, "a UV DTF transfer sticker of the design applied to a matte tumbler and a notebook on a clean light desk, a spare transfer sheet beside them"],
  [/vehicle wrap vinyl|ij180/, "a white cargo van in a clean parking lot wrapped with the printed vinyl design on its side, side view"],
  [/graphic vinyl|ij35/, "printed adhesive graphic vinyl applied to a storefront window and a wall inside a bright shop"],
  [/wallpaper mural/, "a full-wall printed non-woven wallpaper mural in a bright, modern office interior with a minimal bench in front"],
  [/wall fabric/, "a printed adhesive wall fabric covering one wall of a bright, modern office, subtle woven texture visible"],
  [/frosted|etched/, "a frosted / etched-glass look window film on an office glass partition, the design cut out of the frost, bright office behind"],
  [/clear vinyl|translucent vinyl|window vinyl|high performance/, "a printed adhesive vinyl graphic applied to a clean storefront glass window, seen from outside, faint natural reflections that never hide the print"],
  [/backlit banner/, "a backlit banner glowing evenly inside a large lightbox on a wall in a softly lit modern interior"],
];

const [products, rows, brands, styles] = await Promise.all([
  sb("products?select=id,sku,name,category,image_url,photo_gallery&active=eq.true&deleted_at=is.null"),
  sb("product_showcase?select=product_id,brand_kit_id,style_id,headline,subline"),
  sb("brand_kits?select=*"),
  sb("design_styles?select=*"),
]);
const bySku = new Map(products.map((p) => [String(p.sku).toLowerCase(), p]));
const rowByProduct = new Map(rows.map((r) => [r.product_id, r]));
const brandById = new Map(brands.map((b) => [b.id, b]));
const styleById = new Map(styles.map((s) => [s.id, s]));

const targets = SKUS
  ? [...SKUS].map((s) => bySku.get(s) ?? (console.warn(`no active product ${s}`), null)).filter(Boolean)
  : products.filter((p) => !hasPhoto(p) && rowByProduct.has(p.id));

fs.mkdirSync(LOGOS, { recursive: true });
async function logoFile(brand) {
  const url = brand.logo_url ?? brand.logo_dark_url;
  if (!url) return null;
  const file = path.join(LOGOS, `${brand.slug}${path.extname(new URL(url).pathname) || ".png"}`);
  if (!fs.existsSync(file)) {
    const res = await fetch(url);
    if (!res.ok) return null;
    fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  return file.replace(/\\/g, "/");
}

const art = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, "utf8")) : {};
for (const p of targets) {
  const row = rowByProduct.get(p.id);
  const style = row && styleById.get(row.style_id);
  if (!style) { console.warn(`${p.sku}: no showcase style, skipped`); continue; }
  const brand = brandById.get(row.brand_kit_id) ?? null;
  const kind = productKind({ category: p.category, productName: p.name });
  const words = `${p.sku} ${p.name} ${p.category}`.toLowerCase().replace(/-/g, " ");
  const scene = SCENES.find(([re]) => re.test(words))?.[1];
  let { design, text } = showcaseArt({ brand, style, productLabel: productLabel(p.name), kind, headline: row.headline, sub: row.subline });
  // Letters and cut metal spell the brand name, not a printed layout.
  if (brand && /channel letter|face lit|reverse lit|reverse acrylic|laser cut metal/.test(words)) {
    design = `The sign is for the real business "${brand.name}": fabricated letters spelling exactly "${brand.name}" with the business's logo mark beside them, in the brand colors (${brand.palette?.describe ?? "its brand colors"}). The only readable words are "${brand.name}".`;
    text = [brand.name];
  }
  if (/solid color table throw/.test(words)) {
    design = `The table throw is one solid color (${brand?.palette?.describe ?? "a deep brand color"}: use the main color) with no print, no logo and no text.`;
    text = [];
  }
  const entry = { design };
  if (scene) entry.scene = scene;
  if (text.length) entry.text = text.map((t) => `"${t}"`).join(", ");
  if (brand && !style.artwork_only && text.length) {
    const logo = await logoFile(brand);
    if (logo) {
      entry.refs = [logo];
      entry.refsNote = "The attached image is the business's real logo: reproduce it faithfully in the printed artwork (same shape, letters and colors), sized like a real logo, not distorted. Do not copy its background.";
    }
  }
  art[String(p.sku).toLowerCase()] = entry;
  console.log(`${p.sku.padEnd(44)} ${(brand?.slug ?? "(artwork)").padEnd(24)} ${scene ? "custom scene" : "default scene"}`);
}
fs.writeFileSync(OUT, JSON.stringify(art, null, 2));
console.log(`\n${targets.length} product(s) → ${OUT}`);
