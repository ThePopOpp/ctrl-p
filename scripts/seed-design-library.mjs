// Seed the design library: data/brand-kits.json → brand_kits and
// data/design-styles.json → design_styles, upserted by slug. Existing logo and
// preview URLs are kept (they come from scripts/import-brand-logos.mjs and the
// admin "Generate preview" button). DRY RUN unless --apply.
//
//   node --env-file=.env.local scripts/seed-design-library.mjs            # dry run
//   node --env-file=.env.local scripts/seed-design-library.mjs --apply

import fs from "node:fs";
import path from "node:path";

const APPLY = process.argv.includes("--apply");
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

const root = path.resolve(import.meta.dirname, "..");
const brands = JSON.parse(fs.readFileSync(path.join(root, "data/brand-kits.json"), "utf8")).brands;
const styles = JSON.parse(fs.readFileSync(path.join(root, "data/design-styles.json"), "utf8")).styles;

const brandRows = brands.map(({ logo_source, logo_dark_source, ...b }) => ({
  slug: b.slug, name: b.name, tagline: b.tagline ?? null, industry: b.industry ?? null, description: b.description ?? null,
  palette: b.palette ?? {}, fonts: b.fonts ?? {}, phone: b.phone ?? null, website: b.website ?? null, address: b.address ?? null,
  accent_family: b.accent_family ?? null, styles: b.styles ?? [], kinds: b.kinds ?? [], samples: b.samples ?? {}, sort: b.sort ?? 0, active: b.active ?? true,
  updated_at: new Date().toISOString(),
}));
const styleRows = styles.map((s, i) => ({
  slug: s.slug, name: s.name, look: s.look ?? null, uses: s.uses ?? null, kinds: s.kinds ?? [], palette: s.palette ?? null,
  type_direction: s.type_direction ?? null, prompt_recipe: s.prompt_recipe, fields: s.fields ?? [], artwork_only: !!s.artwork_only,
  sort: s.sort ?? (i + 1) * 10, active: s.active ?? true, updated_at: new Date().toISOString(),
}));

const [haveBrands, haveStyles] = await Promise.all([sb("brand_kits?select=slug"), sb("design_styles?select=slug")]);
const hb = new Set(haveBrands.map((r) => r.slug));
const hs = new Set(haveStyles.map((r) => r.slug));
console.log(`${APPLY ? "APPLY" : "DRY RUN"}: brands ${brandRows.length} (${brandRows.filter((r) => !hb.has(r.slug)).length} new), styles ${styleRows.length} (${styleRows.filter((r) => !hs.has(r.slug)).length} new)`);
for (const r of brandRows) console.log(`  brand ${hb.has(r.slug) ? "update" : "insert"} ${r.slug} · ${r.name} · styles ${r.styles.join(",")}`);
for (const r of styleRows) console.log(`  style ${hs.has(r.slug) ? "update" : "insert"} ${r.slug} · ${r.name} · ${r.kinds.join(",")}`);
if (!APPLY) {
  console.log("\nDry run only. Re-run with --apply.");
  process.exit(0);
}
// merge-duplicates upsert only touches the columns sent, so logo_url / preview_url stay.
await sb("brand_kits?on_conflict=slug", { method: "POST", body: brandRows, prefer: "resolution=merge-duplicates,return=minimal" });
await sb("design_styles?on_conflict=slug", { method: "POST", body: styleRows, prefer: "resolution=merge-duplicates,return=minimal" });
const [nb, ns] = await Promise.all([sb("brand_kits?select=slug"), sb("design_styles?select=slug")]);
console.log(`Done: ${nb.length} brand kits, ${ns.length} design styles.`);
