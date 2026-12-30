// Validation for the admin design-library routes (brand kits, design styles,
// product showcase). Pure; tested in design-input.test.ts.

export const PRODUCT_KINDS = ["sign", "banner", "display", "card", "apparel", "hat", "drinkware", "flag", "window", "floor", "wall", "poster", "table", "vehicle", "art"] as const;
export const RECIPE_FIELDS = ["business", "headline", "sub", "contact", "phone", "website", "details", "industry"] as const;

type Result = { ok: true; values: Record<string, unknown> } | { ok: false; error: string };

const HEX = /^#[0-9a-f]{6}$/i;
const SLUG = /^[a-z0-9-]+$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const text = (v: unknown, max: number): string | null | undefined => {
  if (v === undefined) return undefined;
  if (v === null) return null;
  if (typeof v !== "string") return undefined;
  const t = v.trim().slice(0, max);
  return t || null;
};

function stringList(v: unknown, allowed?: readonly string[], max = 20): string[] | null {
  if (!Array.isArray(v)) return null;
  const out: string[] = [];
  for (const item of v) {
    if (typeof item !== "string") return null;
    const s = item.trim();
    if (!s) continue;
    if (allowed && !allowed.includes(s)) return null;
    if (!out.includes(s)) out.push(s);
  }
  return out.slice(0, max);
}

const KEYS = (o: Record<string, unknown>, keys: string[]) => keys.filter((k) => k in o);

/** PATCH /api/admin/design/brands/[id]. Unknown keys are ignored. */
export function validateBrandPatch(body: unknown, styleSlugs: string[]): Result {
  if (!body || typeof body !== "object") return { ok: false, error: "A JSON body is required." };
  const b = body as Record<string, unknown>;
  const values: Record<string, unknown> = {};
  if ("name" in b) {
    const name = text(b.name, 120);
    if (!name) return { ok: false, error: "The brand needs a name." };
    values.name = name;
  }
  for (const [key, max] of [["tagline", 200], ["industry", 120], ["description", 600], ["phone", 40], ["website", 200], ["address", 300]] as const) {
    if (key in b) {
      const v = text(b[key], max);
      if (v === undefined) return { ok: false, error: `${key} must be text.` };
      values[key] = v;
    }
  }
  if ("website" in values && values.website) values.website = String(values.website).replace(/^https?:\/\//i, "").replace(/\/$/, "");
  if ("palette" in b) {
    const p = b.palette as Record<string, unknown> | null;
    if (!p || typeof p !== "object" || Array.isArray(p)) return { ok: false, error: "palette must be an object." };
    const palette: Record<string, string> = {};
    for (const k of ["primary", "secondary", "accent", "ink", "paper"]) {
      if (p[k] === undefined || p[k] === null || p[k] === "") continue;
      if (typeof p[k] !== "string" || !HEX.test(String(p[k]).trim())) return { ok: false, error: `${k} must be a hex color like #1A2E3B.` };
      palette[k] = String(p[k]).trim().toUpperCase();
    }
    const describe = text(p.describe, 300);
    if (describe) palette.describe = describe;
    values.palette = palette;
  }
  if ("fonts" in b) {
    const f = b.fonts as Record<string, unknown> | null;
    if (!f || typeof f !== "object" || Array.isArray(f)) return { ok: false, error: "fonts must be an object." };
    values.fonts = { display: text(f.display, 60) ?? undefined, body: text(f.body, 60) ?? undefined };
  }
  if ("accent_family" in b) {
    if (b.accent_family !== null && b.accent_family !== "lime") return { ok: false, error: 'accent_family must be "lime" or null.' };
    values.accent_family = b.accent_family;
  }
  if ("styles" in b) {
    const styles = stringList(b.styles, styleSlugs);
    if (!styles) return { ok: false, error: "styles must be a list of existing style slugs." };
    values.styles = styles;
  }
  if ("kinds" in b) {
    const kinds = stringList(b.kinds, PRODUCT_KINDS);
    if (!kinds) return { ok: false, error: `kinds must be from: ${PRODUCT_KINDS.join(", ")}.` };
    values.kinds = kinds;
  }
  if ("samples" in b) {
    const s = b.samples as Record<string, unknown> | null;
    if (!s || typeof s !== "object" || Array.isArray(s)) return { ok: false, error: "samples must be an object." };
    const samples: Record<string, { headline: string; sub: string }> = {};
    for (const [kind, raw] of Object.entries(s)) {
      if (kind !== "default" && !(PRODUCT_KINDS as readonly string[]).includes(kind)) return { ok: false, error: `Unknown product kind "${kind}".` };
      const r = raw as Record<string, unknown> | null;
      const headline = r && typeof r === "object" ? text(r.headline, 80) : null;
      if (!headline) continue;
      samples[kind] = { headline, sub: (r && text(r.sub, 120)) || "" };
    }
    values.samples = samples;
  }
  if ("active" in b) {
    if (typeof b.active !== "boolean") return { ok: false, error: "active must be true or false." };
    values.active = b.active;
  }
  if ("sort" in b) {
    const n = Number(b.sort);
    if (!Number.isInteger(n)) return { ok: false, error: "sort must be a whole number." };
    values.sort = n;
  }
  if (!Object.keys(values).length) return { ok: false, error: "Nothing to update." };
  values.updated_at = new Date().toISOString();
  return { ok: true, values };
}

/** PATCH /api/admin/design/styles/[id]. */
export function validateStylePatch(body: unknown): Result {
  if (!body || typeof body !== "object") return { ok: false, error: "A JSON body is required." };
  const b = body as Record<string, unknown>;
  const values: Record<string, unknown> = {};
  if ("name" in b) {
    const name = text(b.name, 80);
    if (!name) return { ok: false, error: "The style needs a name." };
    values.name = name;
  }
  for (const [key, max] of [["look", 300], ["uses", 200], ["palette", 200], ["type_direction", 200]] as const) {
    if (key in b) {
      const v = text(b[key], max);
      if (v === undefined) return { ok: false, error: `${key} must be text.` };
      values[key] = v;
    }
  }
  if ("prompt_recipe" in b) {
    const r = text(b.prompt_recipe, 2000);
    if (!r) return { ok: false, error: "The recipe can't be empty." };
    if (!r.includes("{product}")) return { ok: false, error: "The recipe must mention {product}." };
    if (/\d+(?:\.\d+)?\s*(?:"|″|in\b|inch)/i.test(r)) return { ok: false, error: "Leave sizes out of the recipe: the image model draws any inches it sees." };
    values.prompt_recipe = r;
  }
  if ("kinds" in b) {
    const kinds = stringList(b.kinds, PRODUCT_KINDS);
    if (!kinds || !kinds.length) return { ok: false, error: `Pick at least one product kind (${PRODUCT_KINDS.join(", ")}).` };
    values.kinds = kinds;
  }
  if ("fields" in b) {
    const fields = stringList(b.fields, RECIPE_FIELDS);
    if (!fields) return { ok: false, error: `fields must be from: ${RECIPE_FIELDS.join(", ")}.` };
    values.fields = fields;
  }
  for (const key of ["active", "artwork_only"] as const) {
    if (key in b) {
      if (typeof b[key] !== "boolean") return { ok: false, error: `${key} must be true or false.` };
      values[key] = b[key];
    }
  }
  if ("sort" in b) {
    const n = Number(b.sort);
    if (!Number.isInteger(n)) return { ok: false, error: "sort must be a whole number." };
    values.sort = n;
  }
  if (!Object.keys(values).length) return { ok: false, error: "Nothing to update." };
  values.updated_at = new Date().toISOString();
  return { ok: true, values };
}

/** PUT /api/admin/products/[id]/showcase. Saving marks the row as staff-edited (the planner keeps it). */
export function validateShowcaseInput(body: unknown): Result {
  if (!body || typeof body !== "object") return { ok: false, error: "A JSON body is required." };
  const b = body as Record<string, unknown>;
  const id = (v: unknown, label: string): string | null | Error => {
    if (v === null || v === undefined || v === "") return null;
    return typeof v === "string" && UUID.test(v) ? v : new Error(`${label} is not valid.`);
  };
  const brand = id(b.brand_kit_id, "The brand");
  const style = id(b.style_id, "The style");
  if (brand instanceof Error) return { ok: false, error: brand.message };
  if (style instanceof Error) return { ok: false, error: style.message };
  if (!style) return { ok: false, error: "Choose a style." };
  const headline = b.headline === undefined ? null : text(b.headline, 80);
  const subline = b.subline === undefined ? null : text(b.subline, 120);
  if (headline === undefined || subline === undefined) return { ok: false, error: "Headline and subline must be text." };
  if (headline && headline.split(/\s+/).length > 8) return { ok: false, error: "Keep the headline to 8 words or fewer: the image model spells short text best." };
  return { ok: true, values: { brand_kit_id: brand, style_id: style, headline, subline, source: "staff", updated_at: new Date().toISOString() } };
}

export const isSlug = (v: unknown): v is string => typeof v === "string" && SLUG.test(v);
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
export { KEYS as presentKeys };

/** Same roles as the product editor: these routes change what the shop shows and can spend money on Gemini. */
export const DESIGN_EDITOR_ROLES = ["super_admin", "admin", "employee", "staff", "production_manager"];
