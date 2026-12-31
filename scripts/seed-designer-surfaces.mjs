// Seed designer surfaces for the shop's existing (non-4over) products so the
// online designer (public/designer.html) lists them and mockups know their size.
//
// For every product whose slug the designer already knows (the legacy keys
// hat/bc/wa/bn/rs/af/fl/po/bb), sets:
//   customizer_enabled = true
//   designer_key       = the legacy key (keeps the bespoke designer flow), or
//                        "generic" for banners, banner stands, rigid and yard signs
//   designer_surfaces  = print areas in inches, from designer.html's size tables
//   designer_constraints = { bleed_in, safe_in, min_dpi }
// Products that already have surfaces (e.g. from the 4over import) are skipped
// unless --force.
//
// DRY RUN by default (reads only, prints the plan). Writes only with --apply.
// Requires supabase/migrations/20261229000001_products_overhaul.sql (designer_key).
//
//   node --env-file=.env.local scripts/seed-designer-surfaces.mjs           # dry run
//   node --env-file=.env.local scripts/seed-designer-surfaces.mjs --apply   # write
//   ... --force   also overwrite products that already have surfaces

const APPLY = process.argv.includes("--apply");
const FORCE = process.argv.includes("--force");

const SB_URL = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
const SB_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!SB_URL || !SB_KEY) throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");

const headers = { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, "Content-Type": "application/json" };

// Slug → the legacy template whose sizes seed the surfaces (designer.html's old
// SLUG_TO_PRODUCT). Banners, banner stands, rigid signs and yard signs now run
// on the generic designer, so they get designer_key "generic" (GENERIC_SLUGS).
const SLUG_TO_KEY = {
  "a-frame-signs": "af", "a-frame": "af",
  "banners": "bn", "vinyl-banners": "bn", "mesh-banners": "bn",
  "step-repeat-banner": "bn", "retractable-banner-stands": "bn",
  "tension-fabric-display": "bn", "x-stand-banner": "bn",
  "tabletop-display": "bn", "pop-up-display": "bn", "pole-banner-set": "bn",
  "rigid-signs": "rs", "yard-signs": "rs", "foam-board-signs": "rs",
  "flags": "fl", "feather-flags": "fl",
  "wall-art": "wa", "canvas-prints": "wa", "framed-prints": "wa",
  "business-cards": "bc", "ultra-thick-business-cards": "bc",
  "die-cut-business-cards": "bc", "vision-art-chart": "bc",
  "posters": "po", "poster-printing": "po", "flyers": "po",
  "tundra-bike-bottle": "bb", "bike-bottle": "bb", "aluminum-bike-bottle": "bb",
};
const GENERIC_SLUGS = new Set([
  "banners", "vinyl-banners", "mesh-banners", "step-repeat-banner", "retractable-banner-stands",
  "tension-fabric-display", "x-stand-banner", "tabletop-display", "pop-up-display", "pole-banner-set",
  "rigid-signs", "yard-signs", "foam-board-signs",
]);

const surface = (key, label, width, height, extra = {}) => ({ key, label, width, height, unit: "in", shape: "rect", ...extra });
const SMALL = { bleed_in: 0.125, safe_in: 0.125, min_dpi: 300 };
const LARGE = { bleed_in: 0.5, safe_in: 1, min_dpi: 150 };
const SIGN = { bleed_in: 0.125, safe_in: 0.5, min_dpi: 150 };

// Defaults per legacy key (designer.html: SIZES, RS_SIZES, AF_SIZES, FL_SIZES, WA_SIZES, PO_SIZES, BB_IMPRINT, bn state).
const BY_KEY = {
  bc: { surfaces: [surface("front", "Front", 3.5, 2), surface("back", "Back", 3.5, 2)], constraints: SMALL },
  rs: { surfaces: [surface("front", "Front", 18, 24)], constraints: SIGN },
  af: { surfaces: [surface("front", "Front", 24, 36), surface("back", "Back", 24, 36)], constraints: SIGN },
  fl: { surfaces: [surface("front", "Front", 18, 75, { shape: "feather" })], constraints: LARGE },
  wa: { surfaces: [surface("front", "Print", 24, 36)], constraints: { bleed_in: 0.125, safe_in: 0.5, min_dpi: 150 } },
  po: { surfaces: [surface("front", "Front", 11, 17)], constraints: SMALL },
  bb: { surfaces: [surface("front", "Imprint", 2.5, 4.5)], constraints: { bleed_in: 0, safe_in: 0.125, min_dpi: 300 } },
  bn: {
    surfaces: [surface("front", "Front", 48, 96, { min_width: 6, max_width: 1800, min_height: 6, max_height: 600 })],
    constraints: LARGE,
  },
};

// Product-specific sizes where the slug says more than the key.
const BY_SLUG = {
  "yard-signs": { surfaces: [surface("front", "Front", 24, 18), surface("back", "Back", 24, 18)] },
  "foam-board-signs": { surfaces: [surface("front", "Front", 18, 24)] },
  "die-cut-business-cards": { surfaces: [surface("front", "Front", 3.5, 2, { shape: "rounded" }), surface("back", "Back", 3.5, 2, { shape: "rounded" })] },
  "step-repeat-banner": { surfaces: [surface("front", "Front", 96, 96, { min_width: 48, max_width: 240, min_height: 48, max_height: 120 })] },
  "retractable-banner-stands": { surfaces: [surface("front", "Front", 33.5, 80)] },
  "x-stand-banner": { surfaces: [surface("front", "Front", 24, 63)] },
  "tabletop-display": { surfaces: [surface("front", "Front", 24, 36)] },
  "tension-fabric-display": { surfaces: [surface("front", "Front", 96, 90)] },
  "pole-banner-set": { surfaces: [surface("front", "Front", 24, 36), surface("back", "Back", 24, 36)] },
  "vision-art-chart": { surfaces: [surface("front", "Front", 3.5, 2)] },
};

async function get(path) {
  const res = await fetch(`${SB_URL}/rest/v1/${path}`, { headers });
  const text = await res.text();
  return { ok: res.ok, status: res.status, body: text ? JSON.parse(text) : null };
}

const base = await get("products?select=id,sku,slug,name,active,customizer_enabled,designer_surfaces,designer_constraints&order=slug");
if (!base.ok) throw new Error(`Could not read products: ${base.status} ${JSON.stringify(base.body)}`);
const keys = await get("products?select=id,designer_key");
const hasDesignerKey = keys.ok;
const keyById = new Map(hasDesignerKey ? keys.body.map((r) => [r.id, r.designer_key]) : []);

const plan = [];
const skipped = [];
for (const p of base.body) {
  const key = SLUG_TO_KEY[String(p.slug || "").toLowerCase()];
  if (!key) { skipped.push(`${p.sku} (${p.slug}): not a legacy designer product`); continue; }
  const hasSurfaces = Array.isArray(p.designer_surfaces) && p.designer_surfaces.length > 0;
  if (hasSurfaces && !FORCE) { skipped.push(`${p.sku} (${p.slug}): already has ${p.designer_surfaces.length} surface(s); use --force to overwrite`); continue; }
  const def = { ...BY_KEY[key], ...(BY_SLUG[p.slug] || {}) };
  plan.push({
    product: p,
    current_key: keyById.get(p.id) ?? null,
    update: { customizer_enabled: true, designer_key: GENERIC_SLUGS.has(p.slug) ? "generic" : key, designer_surfaces: def.surfaces, designer_constraints: def.constraints },
  });
}

console.log(`${APPLY ? "APPLY" : "DRY RUN"}: ${plan.length} product(s) to update, ${skipped.length} skipped.\n`);
for (const { product: p, current_key, update } of plan) {
  const sizes = update.designer_surfaces.map((s) => `${s.label} ${s.width}×${s.height}"${s.shape !== "rect" ? ` ${s.shape}` : ""}${s.max_width ? ` (custom ${s.min_width}–${s.max_width} × ${s.min_height}–${s.max_height})` : ""}`).join(", ");
  const c = update.designer_constraints;
  console.log(
    `${p.sku.padEnd(6)} ${p.slug.padEnd(28)} key ${String(current_key ?? "∅").padEnd(3)}→${update.designer_key}  customizer ${p.customizer_enabled}→true  ${sizes}  bleed ${c.bleed_in}" safe ${c.safe_in}" ${c.min_dpi}dpi${p.active ? "" : "  (inactive)"}`,
  );
}
if (skipped.length) console.log(`\nSkipped:\n  ${skipped.join("\n  ")}`);
if (!hasDesignerKey) console.log("\nNOTE: products.designer_key does not exist yet; apply 20261229000001_products_overhaul.sql before --apply.");

if (!APPLY) {
  console.log("\nDry run only. Re-run with --apply to write.");
  process.exit(0);
}
if (!hasDesignerKey) throw new Error("Refusing to apply: the products overhaul migration hasn't been applied (designer_key is missing).");

let ok = 0;
for (const { product: p, update } of plan) {
  const res = await fetch(`${SB_URL}/rest/v1/products?id=eq.${p.id}`, {
    method: "PATCH",
    headers: { ...headers, Prefer: "return=minimal" },
    body: JSON.stringify(update),
  });
  if (!res.ok) console.error(`FAILED ${p.sku}: ${res.status} ${await res.text()}`);
  else ok += 1;
}
console.log(`\nUpdated ${ok}/${plan.length} product(s).`);
