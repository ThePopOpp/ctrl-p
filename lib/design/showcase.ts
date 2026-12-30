// Brand kits + design styles → sample artwork direction for product photos
// ("showcase") and the designer's Styles tool. Pure and dependency-free so the
// Node scripts (scripts/plan-showcase.mjs, generate-product-photos.mjs) can
// import it directly; callers pass the product kind from productKind() in
// lib/ai/design-prompts.ts. Tested in showcase.test.ts.

export type BrandPalette = { primary?: string; secondary?: string; accent?: string; ink?: string; paper?: string; describe?: string };
export type BrandSample = { headline: string; sub?: string };

export type BrandKit = {
  id?: string;
  slug: string;
  name: string;
  tagline?: string | null;
  industry?: string | null;
  palette?: BrandPalette | null;
  fonts?: { display?: string; body?: string } | null;
  phone?: string | null;
  website?: string | null;
  address?: string | null;
  logo_url?: string | null;
  logo_dark_url?: string | null;
  accent_family?: string | null;
  styles?: string[] | null;
  kinds?: string[] | null;
  samples?: Record<string, BrandSample> | null;
  active?: boolean;
};

export type DesignStyle = {
  id?: string;
  slug: string;
  name: string;
  look?: string | null;
  uses?: string | null;
  kinds?: string[] | null;
  palette?: string | null;
  type_direction?: string | null;
  prompt_recipe: string;
  fields?: string[] | null;
  artwork_only?: boolean;
  preview_url?: string | null;
  active?: boolean;
};

/** Print rules added after every style recipe (the image model draws any inches it sees, so none here). */
export const STYLE_SUFFIX =
  "Flat, front-facing print artwork filling the whole canvas, edge to edge. No mockup, no hands, no rulers, no dimension labels, no measurement text. Render text exactly as quoted, spelled correctly, and add no other words.";

export type RecipeVars = Partial<Record<"product" | "business" | "headline" | "sub" | "contact" | "phone" | "website" | "colors" | "details" | "industry", string | null>>;

/**
 * Fill a recipe. `{key}` → value, `{key|fallback}` → value or the fallback.
 * A quoted placeholder ("{phone}") with no value is removed together with the
 * comma or "and" before it, so no empty quotes reach the model.
 */
export function fillRecipe(recipe: string, vars: RecipeVars): string {
  const val = (key: string) => {
    const v = vars[key as keyof RecipeVars];
    return typeof v === "string" ? v.replace(/["“”]/g, "'").trim() : "";
  };
  let out = recipe.replace(/(,\s*|\s+and\s+|\s+)?"\{(\w+)\}"/g, (_m, pre: string | undefined, key: string) => {
    const v = val(key);
    return v ? `${pre ?? ""}"${v}"` : "";
  });
  out = out.replace(/\{(\w+)(?:\|([^}]*))?\}/g, (_m, key: string, fallback: string | undefined) => val(key) || fallback || "");
  return out
    .replace(/\s+([,.])/g, "$1")
    .replace(/,\s*,/g, ",")
    .replace(/:\s*\./g, ".")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** Every "quoted" string in a filled recipe: the only words allowed in the artwork. */
export function quotedText(filled: string): string[] {
  const words = [...filled.matchAll(/"([^"]+)"/g)].map((m) => m[1].trim()).filter(Boolean);
  return [...new Set(words)];
}

/** The brand's sample headline for a product kind. */
export function brandSample(brand: BrandKit, kind: string | null): BrandSample {
  const s = brand.samples ?? {};
  return (kind && s[kind]) || s.default || { headline: brand.tagline || brand.name, sub: "" };
}

/** The brand's best style for this kind: first preferred style that suits it, else the first preferred style. */
export function pickStyle(brand: BrandKit, kind: string | null, styles: DesignStyle[]): DesignStyle | null {
  const bySlug = new Map(styles.filter((s) => s.active !== false).map((s) => [s.slug, s]));
  const prefs = (brand.styles ?? []).map((slug) => bySlug.get(slug)).filter((s): s is DesignStyle => !!s && !s.artwork_only);
  return prefs.find((s) => kind && (s.kinds ?? []).includes(kind)) ?? prefs[0] ?? null;
}

/** "Business Cards" → "business card", "Canvas Prints (Unmounted)" → "canvas print": reads naturally in "a … design". */
export function productLabel(name: string): string {
  const base = name.replace(/\([^)]*\)/g, "").replace(/\s{2,}/g, " ").trim().toLowerCase();
  return base.replace(/(\w+)$/, (w) => (/(ss|us|is)$/.test(w) || !/s$/.test(w) ? w : w.replace(/ies$/, "y").replace(/s$/, "")));
}

/** Recipe variables for a brand on a product. */
export function brandVars(brand: BrandKit | null, sample: BrandSample | null, productLabel: string): RecipeVars {
  if (!brand) return { product: productLabel };
  let headline = sample?.headline ?? brand.tagline ?? brand.name;
  let sub = sample?.sub ?? "";
  // The business name is printed anyway: don't repeat it as the headline.
  if (headline.trim().toLowerCase() === brand.name.trim().toLowerCase() && sub.trim()) {
    headline = sub;
    sub = "";
  }
  return {
    product: productLabel,
    business: brand.name,
    headline,
    sub,
    contact: brand.phone || brand.website || "",
    phone: brand.phone ?? "",
    website: brand.website ?? "",
    colors: brand.palette?.describe ?? null,
    industry: brand.industry ?? null,
  };
}

export type ShowcaseArt = { design: string; text: string[] };

/**
 * Art direction for a product photo: the printed sample design (style recipe +
 * brand) and the exact words it may contain.
 */
export function showcaseArt(opts: { brand: BrandKit | null; style: DesignStyle; productLabel: string; headline?: string | null; sub?: string | null; kind: string | null }): ShowcaseArt {
  const { brand, style, productLabel, kind } = opts;
  const base = brand ? brandSample(brand, kind) : null;
  const sample = brand ? { headline: opts.headline?.trim() || base?.headline || brand.name, sub: opts.sub ?? base?.sub ?? "" } : null;
  const filled = fillRecipe(style.prompt_recipe, brandVars(brand, sample, productLabel));
  const display = brand?.fonts?.display;
  const body = brand?.fonts?.body && brand.fonts.body !== display ? brand.fonts.body : null;
  const fonts = display ? ` Typography inspired by ${display}${body ? ` with ${body}` : ""}.` : "";
  const text = style.artwork_only ? [] : quotedText(filled);
  const design = [
    `The printed artwork on the product is a sample design for ${brand ? `the real business "${brand.name}"` : "a gallery print"}: ${filled}${fonts}`,
    text.length ? `The only readable words in the artwork are: ${text.map((t) => `"${t}"`).join(", ")}. Spell them exactly; add no other words, numbers or web addresses.` : "The artwork has no readable words, letters or numbers.",
  ].join("\n");
  return { design, text };
}

/** A typical product for each kind, for previews when there's no real product. */
export const KIND_LABELS: Record<string, string> = {
  sign: "yard sign",
  banner: "vinyl banner",
  display: "retractable banner stand",
  card: "business card",
  apparel: "t-shirt",
  hat: "hat",
  drinkware: "mug",
  flag: "feather flag",
  window: "window decal",
  floor: "floor decal",
  wall: "wall decal",
  poster: "poster",
  table: "table cover",
  vehicle: "vehicle wrap",
  art: "canvas print",
};

/** Image shape for a kind's flat artwork. */
export function kindAspect(kind: string | null): string {
  if (kind === "flag" || kind === "display" || kind === "poster") return "3:4";
  if (kind === "banner" || kind === "vehicle" || kind === "table") return "16:9";
  if (kind === "card") return "3:2";
  if (kind === "apparel" || kind === "hat" || kind === "drinkware") return "1:1";
  return "4:3";
}

/**
 * Prompt for flat print artwork in a style (style previews, the designer's
 * Styles tool). `vars` are the business details; `extra` is free text from the
 * customer ("with a gold border"). The quoted words are the only words allowed.
 */
export function styleArtworkPrompt(style: DesignStyle, vars: RecipeVars, opts: { fonts?: { display?: string; body?: string } | null; extra?: string | null } = {}): { prompt: string; text: string[] } {
  const filled = fillRecipe(style.prompt_recipe, vars);
  const display = opts.fonts?.display;
  const body = opts.fonts?.body && opts.fonts.body !== display ? opts.fonts.body : null;
  const fonts = display ? `Typography inspired by ${display}${body ? ` with ${body}` : ""}.` : "";
  const extra = (opts.extra ?? "").replace(/\s+/g, " ").trim().slice(0, 400);
  const text = style.artwork_only ? [] : quotedText(filled);
  const words = style.artwork_only
    ? "The artwork has no readable words, letters or numbers."
    : text.length
      ? `The only readable words are: ${text.map((t) => `"${t}"`).join(", ")}.`
      : "";
  const prompt = [filled, fonts, extra ? `Also: ${extra}` : "", words, STYLE_SUFFIX].filter(Boolean).join("\n");
  return { prompt, text };
}

/** What a customer types into the designer's Styles tool. */
export type CustomerFields = Partial<Record<"business" | "headline" | "sub" | "phone" | "website" | "colors", string>>;
const FIELD_LIMITS: Record<keyof CustomerFields, number> = { business: 80, headline: 80, sub: 120, phone: 40, website: 100, colors: 120 };

/** Keep only known fields, trimmed, single-line and length-limited. */
export function readCustomerFields(raw: unknown): CustomerFields {
  const out: CustomerFields = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [key, max] of Object.entries(FIELD_LIMITS) as [keyof CustomerFields, number][]) {
    const v = (raw as Record<string, unknown>)[key];
    if (typeof v !== "string") continue;
    const t = v.replace(/\s+/g, " ").trim().slice(0, max);
    if (t) out[key] = t;
  }
  if (out.website) out.website = out.website.replace(/^https?:\/\//i, "").replace(/\/$/, "");
  return out;
}

/** Recipe variables from the customer's own details. */
export function customerVars(fields: CustomerFields, productLabel: string): RecipeVars {
  return {
    product: productLabel,
    business: fields.business ?? "",
    headline: fields.headline ?? fields.business ?? "",
    sub: fields.sub ?? "",
    phone: fields.phone ?? "",
    website: fields.website ?? "",
    contact: fields.phone || fields.website || "",
    colors: fields.colors ?? null,
  };
}

/** The brand to show in a style's preview: one that lists the style highest, else one that makes that kind of product. */
export function previewBrand(style: DesignStyle, brands: BrandKit[]): BrandKit | null {
  if (style.artwork_only) return null;
  const active = brands.filter((b) => b.active !== false);
  const rank = (b: BrandKit) => {
    const i = (b.styles ?? []).indexOf(style.slug);
    return i < 0 ? Infinity : i;
  };
  const listed = active.filter((b) => rank(b) < Infinity).sort((a, b) => rank(a) - rank(b));
  if (listed[0]) return listed[0];
  const kind = style.kinds?.[0];
  return active.find((b) => kind && (b.kinds ?? []).includes(kind)) ?? active[0] ?? null;
}

// ─── Planner ────────────────────────────────────────────────────────────────

export type PlanProduct = { id: string; sku?: string | null; name: string; category: string | null; kind: string | null };
export type PlanRow = { product_id: string; brand_slug: string | null; style_slug: string | null; headline: string | null; subline: string | null };

const ART_KINDS = new Set(["art"]);

/**
 * Give every product a brand + style. Products are taken in shop-grid order per
 * category. Each picks the brand that fits its kind best, preferring brands used
 * least so far (so every client appears), and never puts two "lime" brands next
 * to each other within a category. Art products get an artwork-only style.
 */
export function planShowcase(products: PlanProduct[], brands: BrandKit[], styles: DesignStyle[]): PlanRow[] {
  const active = brands.filter((b) => b.active !== false);
  const artStyles = styles.filter((s) => s.active !== false && s.artwork_only);
  const used = new Map<string, number>(active.map((b) => [b.slug, 0]));
  const rows: PlanRow[] = [];
  const byCategory = new Map<string, PlanProduct[]>();
  for (const p of products) {
    const key = p.category ?? "";
    byCategory.set(key, [...(byCategory.get(key) ?? []), p]);
  }
  let artTurn = 0;
  for (const list of byCategory.values()) {
    let prevLime = false;
    const inCategory = new Set<string>();
    for (const p of list) {
      if (p.kind && ART_KINDS.has(p.kind) && artStyles.length) {
        const style = artStyles[artTurn++ % artStyles.length];
        rows.push({ product_id: p.id, brand_slug: null, style_slug: style.slug, headline: null, subline: null });
        prevLime = false;
        continue;
      }
      const score = (b: BrandKit) => {
        const kinds = b.kinds ?? [];
        const rank = p.kind ? kinds.indexOf(p.kind) : -1;
        const fit = rank < 0 ? 10 : rank; // fits: 0 (best)…; doesn't fit: 10
        return fit * 3 + (used.get(b.slug) ?? 0) * 2 + (inCategory.has(b.slug) ? 6 : 0);
      };
      const candidates = active
        .filter((b) => !(prevLime && b.accent_family === "lime"))
        .sort((a, b) => score(a) - score(b) || (a.slug < b.slug ? -1 : 1));
      const brand = candidates[0] ?? active[0];
      if (!brand) {
        rows.push({ product_id: p.id, brand_slug: null, style_slug: null, headline: null, subline: null });
        continue;
      }
      const style = pickStyle(brand, p.kind, styles);
      const sample = brandSample(brand, p.kind);
      rows.push({ product_id: p.id, brand_slug: brand.slug, style_slug: style?.slug ?? null, headline: sample.headline, subline: sample.sub ?? "" });
      used.set(brand.slug, (used.get(brand.slug) ?? 0) + 1);
      inCategory.add(brand.slug);
      prevLime = brand.accent_family === "lime";
    }
  }
  return rows;
}
