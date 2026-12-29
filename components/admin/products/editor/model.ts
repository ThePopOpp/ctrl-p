// The product editor's form model.
//
// toForm() turns an AdminProduct row into editable rows; fromForm() turns the
// rows back into a products payload. The jsonb columns have accumulated many
// shapes over the years (strings, {name, price}, {label, price_delta}, maps),
// so every row remembers the object it came from and the key names it used,
// and writes back with those same keys. Anything the editor can't represent as
// rows stays as raw JSON (edited in Advanced) and is written back untouched.
//
// Saves send only the keys that changed (diffPayload), so a field the owner
// never touched is never rewritten.

import type { AdminProduct, Json, ProductStatus } from "@/lib/products/admin-types";
import type { PricingMethod } from "@/lib/pricing/product-price";
import type { RoundingRule } from "@/lib/pricing/types";

type JsonObject = { [key: string]: Json };

let seq = 0;
/** React keys for rows. Never written to the database. */
export const rowId = () => `row-${Date.now().toString(36)}-${(seq++).toString(36)}`;

// ─── Row types ────────────────────────────────────────────────────────────────

/** Where a row came from: a bare string/number, or an object we keep the other keys of. */
type Origin = { kind: "string" | "object"; orig: JsonObject | null; keys: Record<string, string> };

export type OptionRow = Origin & { id: string; label: string; value: string; price_delta: string; note: string };
export type FeatureRow = Origin & { id: string; title: string; description: string; icon: string };
export type SpecRow = Origin & { id: string; label: string; value: string };
export type FaqRow = Origin & { id: string; question: string; answer: string };
export type TextRow = Origin & { id: string; text: string };
export type FileRow = Origin & { id: string; url: string; label: string };
export type TierRow = Origin & { id: string; quantity: string; price: string };
export type GalleryItem = Origin & { id: string; url: string };
export type SurfaceRow = Origin & {
  id: string;
  key: string;
  label: string;
  width: string;
  height: string;
  shape: string;
  min_width: string;
  max_width: string;
  min_height: string;
  max_height: string;
};

/** A list editor's value: rows, or raw JSON when the stored shape isn't recognized. */
export type Structured<T> = { mode: "rows"; rows: T[]; shape?: "array" | "object" } | { mode: "raw"; raw: string };

export type FileRequirements = { min_dpi: string; color_mode: string; formats: string[]; notes: string[]; extra: JsonObject };
export type DesignerConstraints = { bleed: string; safe_area: string; min_dpi: string; extra: JsonObject };
export type ProofingSettings = { proof_required: boolean; allow_auto_proof: boolean; extra: JsonObject };
export type ObjectField<T> = { mode: "fields"; value: T } | { mode: "raw"; raw: string };

export const OPTION_FIELDS = ["sizes", "materials", "print_options", "finishing_options", "turnaround_times", "shipping_options"] as const;
export type OptionField = (typeof OPTION_FIELDS)[number];

export const ADVANCED_FIELDS = ["meta", "attributes", "price_rules", "personalization_schema", "production_requirements", "product_assets", "import_sources"] as const;
export type AdvancedField = (typeof ADVANCED_FIELDS)[number];

export const DESIGNER_KEYS = ["af", "bn", "rs", "fl", "wa", "bc", "po", "bb", "hat"] as const;
export const SURFACE_SHAPES = ["rect", "rounded", "circle", "pennant", "feather", "teardrop"] as const;

export type ProductForm = {
  id: string | null;
  // Overview
  name: string;
  sku: string;
  slug: string;
  slugTouched: boolean;
  status: ProductStatus;
  category: string;
  product_type: string;
  tags: string[];
  tagline: string;
  short_description: string;
  description: string;
  featured: boolean;
  stock_status: string;
  // Media
  image_url: string;
  gallery: Structured<GalleryItem>;
  video_url: string;
  mockup_base_image_url: string;
  // Pricing
  pricing_method: PricingMethod;
  markup_pct: string;
  rounding_rule: RoundingRule;
  base_price: string;
  base_cost: string;
  sale_mode: "none" | "pct" | "price";
  sale_pct: string;
  sale_price: string;
  sale_starts_at: string;
  sale_ends_at: string;
  quantity_tiers: Structured<TierRow>;
  vendor: string;
  vendor_sku: string;
  vendor_product_url: string;
  coupon_code: string;
  // Options
  options: Record<OptionField, Structured<OptionRow>>;
  // Content
  features: Structured<FeatureRow>;
  specifications: Structured<SpecRow>;
  faqs: Structured<FaqRow>;
  tips: Structured<TextRow>;
  file_upload_requirements: ObjectField<FileRequirements>;
  template_files: Structured<FileRow>;
  // Designer
  customizer_enabled: boolean;
  designer_key: string;
  designer_surfaces: Structured<SurfaceRow>;
  designer_constraints: ObjectField<DesignerConstraints>;
  proofing_settings: ObjectField<ProofingSettings>;
  // SEO & shipping
  seo_title: string;
  seo_description: string;
  weight_lbs: string;
  dimension_length_in: string;
  dimension_width_in: string;
  dimension_height_in: string;
  shipping_class: string;
  tax_status: string;
  tax_class: string;
  // Advanced (raw JSON text)
  advanced: Record<AdvancedField, string>;
  /** Original ISO timestamps, so a date that wasn't edited keeps its exact time. */
  origSaleStarts: string | null;
  origSaleEnds: string | null;
};

// ─── Small helpers ───────────────────────────────────────────────────────────

export function slugify(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
}

const isPlainObject = (v: unknown): v is JsonObject => typeof v === "object" && v !== null && !Array.isArray(v);
const isScalar = (v: unknown): v is string | number | boolean => typeof v === "string" || typeof v === "number" || typeof v === "boolean";
const str = (v: unknown) => (v === null || v === undefined ? "" : String(v));
const numText = (v: unknown) => (v === null || v === undefined || v === "" ? "" : String(Number(v)));

/** A number from form text, or null for blank / not a number. */
export function parseNum(text: string): number | null {
  const t = String(text ?? "").trim().replace(/[$,]/g, "");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

const pretty = (v: unknown) => JSON.stringify(v ?? null, null, 2);

/** Undo a jsonb value that was stored as a JSON string. */
function unwrap(value: unknown): unknown {
  if (typeof value === "string") {
    const t = value.trim();
    if (t.startsWith("[") || t.startsWith("{")) {
      try {
        return JSON.parse(t);
      } catch {
        return value;
      }
    }
  }
  return value;
}

/** Pick the first present key from `candidates` on an object. */
function pick(obj: JsonObject, candidates: string[], allowObjects = false): { key: string; value: Json } | null {
  for (const key of candidates) {
    if (!(key in obj)) continue;
    const value = obj[key];
    if (value === null || isScalar(value) || allowObjects) return { key, value };
  }
  return null;
}

/**
 * Generic row reader. `fields` maps form field → candidate source keys, the
 * first candidate being canonical. Returns null when an object has none of the
 * `required` field.
 */
function readRow<F extends string>(
  item: unknown,
  fields: Record<F, string[]>,
  required: F,
): (Origin & Record<F, string>) | null {
  const names = Object.keys(fields) as F[];
  if (isScalar(item)) {
    const row = { kind: "string" as const, orig: null, keys: {} } as Origin & Record<F, string>;
    for (const f of names) (row as Record<string, unknown>)[f] = "";
    (row as Record<string, unknown>)[required] = String(item);
    return row;
  }
  if (!isPlainObject(item)) return null;
  const row = { kind: "object" as const, orig: item, keys: {} as Record<string, string> } as Origin & Record<F, string>;
  for (const f of names) {
    const hit = pick(item, fields[f]);
    (row as Record<string, unknown>)[f] = hit ? str(hit.value) : "";
    if (hit) row.keys[f] = hit.key;
  }
  if (!row.keys[required]) return null;
  return row;
}

type FieldKind = "text" | "number";

/** Write a row back, keeping its original object and key names. */
function writeRow<F extends string>(
  row: Origin & Record<F, string>,
  fields: Record<F, string[]>,
  primary: F,
  kinds: Partial<Record<string, FieldKind>> = {},
): Json {
  const names = Object.keys(fields) as F[];
  const others = names.filter((f) => f !== primary && String(row[f] ?? "").trim() !== "");
  if (row.kind === "string" && others.length === 0) return String(row[primary] ?? "").trim();
  const out: JsonObject = { ...(row.orig ?? {}) };
  for (const f of names) {
    const key = row.keys[f] ?? fields[f][0];
    const text = String(row[f] ?? "").trim();
    if (!text) {
      // Only drop a key we own; an untouched missing key stays missing.
      if (key in out && (out[key] === null || isScalar(out[key]))) delete out[key];
      continue;
    }
    const wasNumber = typeof row.orig?.[key] === "number";
    if (kinds[f] === "number" || wasNumber) {
      const n = parseNum(text);
      out[key] = n === null ? text : n;
    } else {
      out[key] = text;
    }
  }
  return out;
}

/** Read an array column into rows, or fall back to raw JSON. */
function readList<T>(value: unknown, read: (item: unknown) => Omit<T, "id"> | null): Structured<T> {
  const v = unwrap(value);
  if (v === null || v === undefined || (isPlainObject(v) && Object.keys(v).length === 0)) return { mode: "rows", rows: [] };
  if (!Array.isArray(v)) return { mode: "raw", raw: pretty(v) };
  const rows: T[] = [];
  for (const item of v) {
    const row = read(item);
    if (!row) return { mode: "raw", raw: pretty(v) };
    rows.push({ ...row, id: rowId() } as T);
  }
  return { mode: "rows", rows };
}

function writeList<T>(field: Structured<T>, write: (row: T) => Json, label: string): Json {
  if (field.mode === "raw") return parseRaw(field.raw, label);
  // A row left completely blank is dropped rather than saved as "".
  return field.rows.map(write).filter((x) => x !== "");
}

export class FormError extends Error {
  tab: string;
  constructor(message: string, tab: string) {
    super(message);
    this.tab = tab;
  }
}

function parseRaw(raw: string, label: string, tab = "advanced"): Json {
  const t = raw.trim();
  if (!t) return null;
  try {
    return JSON.parse(t) as Json;
  } catch {
    throw new FormError(`${label} isn't valid JSON.`, tab);
  }
}

/** Whether a raw JSON text parses (for inline validation messages). */
export function jsonError(raw: string): string | null {
  if (!raw.trim()) return null;
  try {
    JSON.parse(raw);
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : "Invalid JSON";
  }
}

// ─── Field definitions ───────────────────────────────────────────────────────

const OPTION_KEYS = {
  label: ["label", "name", "title", "size", "option"],
  value: ["value", "key", "code", "sku"],
  price_delta: ["price_delta", "price", "surcharge", "upcharge"],
  note: ["note", "description", "notes", "days"],
};
const FEATURE_KEYS = { title: ["title", "name", "label", "heading"], description: ["description", "text", "body", "detail"], icon: ["icon"] };
const SPEC_KEYS = { label: ["label", "name", "key", "title"], value: ["value", "text", "detail"] };
const FAQ_KEYS = { question: ["question", "q", "title"], answer: ["answer", "a", "body", "text"] };
const TEXT_KEYS = { text: ["text", "tip", "title", "body", "label"] };
const FILE_KEYS = { url: ["url", "href", "src", "file_url"], label: ["label", "name", "title"] };
const TIER_KEYS = { quantity: ["quantity", "qty", "min_qty", "min", "from"], price: ["price", "unit_price", "price_each", "amount"] };
const GALLERY_KEYS = { url: ["url", "src", "image_url", "href"] };
const SURFACE_KEYS = {
  key: ["key", "id", "name"],
  label: ["label", "title"],
  width: ["width", "width_in", "w"],
  height: ["height", "height_in", "h"],
  shape: ["shape"],
  min_width: ["min_width"],
  max_width: ["max_width"],
  min_height: ["min_height"],
  max_height: ["max_height"],
};

const readOption = (item: unknown) => readRow(item, OPTION_KEYS, "label") as Omit<OptionRow, "id"> | null;
const readFeature = (item: unknown) => readRow(item, FEATURE_KEYS, "title") as Omit<FeatureRow, "id"> | null;
const readFaq = (item: unknown) => (isPlainObject(item) ? (readRow(item, FAQ_KEYS, "question") as Omit<FaqRow, "id"> | null) : null);
const readText = (item: unknown) => readRow(item, TEXT_KEYS, "text") as Omit<TextRow, "id"> | null;
const readFile = (item: unknown) => readRow(item, FILE_KEYS, "url") as Omit<FileRow, "id"> | null;
const readTier = (item: unknown) => (isPlainObject(item) ? (readRow(item, TIER_KEYS, "quantity") as Omit<TierRow, "id"> | null) : null);
const readGallery = (item: unknown) => readRow(item, GALLERY_KEYS, "url") as Omit<GalleryItem, "id"> | null;
const readSurface = (item: unknown) => {
  if (!isPlainObject(item)) return null;
  const row = readRow(item, SURFACE_KEYS, "key") as Omit<SurfaceRow, "id"> | null;
  if (!row) return null;
  if (!row.label) row.label = row.key;
  return row;
};

function readSpecString(item: unknown): Omit<SpecRow, "id"> | null {
  if (isScalar(item)) {
    const text = String(item);
    const at = text.indexOf(":");
    return {
      kind: "string",
      orig: null,
      keys: {},
      label: at > 0 ? text.slice(0, at).trim() : text.trim(),
      value: at > 0 ? text.slice(at + 1).trim() : "",
    };
  }
  return readRow(item, SPEC_KEYS, "label") as Omit<SpecRow, "id"> | null;
}

function readSpecs(value: unknown): Structured<SpecRow> {
  const v = unwrap(value);
  // A {label: value} map: edit as rows, write back as a map.
  if (isPlainObject(v)) {
    const entries = Object.entries(v);
    if (entries.every(([, val]) => val === null || isScalar(val))) {
      return {
        mode: "rows",
        shape: "object",
        rows: entries.map(([label, val]) => ({ id: rowId(), kind: "object" as const, orig: null, keys: {}, label, value: str(val) })),
      };
    }
    return { mode: "raw", raw: pretty(v) };
  }
  const list = readList<SpecRow>(v, readSpecString);
  return list.mode === "rows" ? { ...list, shape: "array" } : list;
}

function writeSpecs(field: Structured<SpecRow>): Json {
  if (field.mode === "raw") return parseRaw(field.raw, "Specifications");
  const rows = field.rows.filter((r) => r.label.trim());
  if (field.shape === "object") {
    const out: JsonObject = {};
    for (const r of rows) out[r.label.trim()] = r.value.trim();
    return out;
  }
  return rows.map((r) =>
    r.kind === "string" ? (r.value.trim() ? `${r.label.trim()}: ${r.value.trim()}` : r.label.trim()) : writeRow(r, SPEC_KEYS, "label"),
  );
}

function readObject<T>(value: unknown, read: (obj: JsonObject) => T, empty: () => T): ObjectField<T> {
  const v = unwrap(value);
  if (v === null || v === undefined) return { mode: "fields", value: empty() };
  if (!isPlainObject(v)) return { mode: "raw", raw: pretty(v) };
  return { mode: "fields", value: read(v) };
}

function restOf(obj: JsonObject, keys: string[]): JsonObject {
  const out: JsonObject = {};
  for (const [k, v] of Object.entries(obj)) if (!keys.includes(k)) out[k] = v;
  return out;
}

const FILE_REQ_KEYS = ["min_dpi", "color_mode", "formats", "notes"];
function readFileRequirements(value: unknown): ObjectField<FileRequirements> {
  const v = unwrap(value);
  // A plain list of requirement strings: keep as notes.
  if (Array.isArray(v) && v.every(isScalar)) return { mode: "fields", value: { min_dpi: "", color_mode: "", formats: [], notes: v.map(String), extra: {} } };
  return readObject(
    v,
    (o) => {
      const list = (x: Json | undefined) => (Array.isArray(x) && x.every(isScalar) ? x.map(String) : null);
      const formats = list(o.formats);
      const notes = list(o.notes);
      // Keys we edit; anything else (or a key in a shape we can't edit) is kept as-is.
      const owned = FILE_REQ_KEYS.filter((k) => {
        if (o[k] === undefined || o[k] === null) return true;
        if (k === "formats") return formats !== null;
        if (k === "notes") return notes !== null;
        return isScalar(o[k]);
      });
      return {
        min_dpi: isScalar(o.min_dpi) ? numText(o.min_dpi) : "",
        color_mode: isScalar(o.color_mode) ? String(o.color_mode) : "",
        formats: formats ?? [],
        notes: notes ?? [],
        extra: restOf(o, owned),
      };
    },
    () => ({ min_dpi: "", color_mode: "", formats: [], notes: [], extra: {} }),
  );
}

function writeFileRequirements(field: ObjectField<FileRequirements>): Json {
  if (field.mode === "raw") return parseRaw(field.raw, "File upload requirements");
  const f = field.value;
  const out: JsonObject = { ...f.extra };
  const dpi = parseNum(f.min_dpi);
  if (dpi !== null) out.min_dpi = dpi;
  if (f.color_mode.trim()) out.color_mode = f.color_mode.trim();
  if (f.formats.length) out.formats = f.formats;
  if (f.notes.some((n) => n.trim())) out.notes = f.notes.map((n) => n.trim()).filter(Boolean);
  return out;
}

const CONSTRAINT_KEYS = ["bleed", "safe_area", "min_dpi"];
function readConstraints(value: unknown): ObjectField<DesignerConstraints> {
  return readObject(
    value,
    (o) => ({
      bleed: isScalar(o.bleed) ? numText(o.bleed) : "",
      safe_area: isScalar(o.safe_area) ? numText(o.safe_area) : "",
      min_dpi: isScalar(o.min_dpi) ? numText(o.min_dpi) : "",
      extra: restOf(o, CONSTRAINT_KEYS.filter((k) => o[k] === undefined || o[k] === null || isScalar(o[k]))),
    }),
    () => ({ bleed: "", safe_area: "", min_dpi: "", extra: {} }),
  );
}

function writeConstraints(field: ObjectField<DesignerConstraints>): Json {
  if (field.mode === "raw") return parseRaw(field.raw, "Designer constraints");
  const f = field.value;
  const out: JsonObject = { ...f.extra };
  for (const key of ["bleed", "safe_area", "min_dpi"] as const) {
    const n = parseNum(f[key]);
    if (n !== null) out[key] = n;
  }
  return out;
}

const PROOF_KEYS = ["proof_required", "allow_auto_proof"];
function readProofing(value: unknown): ObjectField<ProofingSettings> {
  return readObject(
    value,
    (o) => ({
      proof_required: o.proof_required === true,
      allow_auto_proof: o.allow_auto_proof === true,
      extra: restOf(o, PROOF_KEYS.filter((k) => o[k] === undefined || typeof o[k] === "boolean")),
    }),
    () => ({ proof_required: false, allow_auto_proof: false, extra: {} }),
  );
}

function writeProofing(field: ObjectField<ProofingSettings>, original: unknown): Json {
  if (field.mode === "raw") return parseRaw(field.raw, "Proofing settings");
  const f = field.value;
  const o = isPlainObject(unwrap(original)) ? (unwrap(original) as JsonObject) : {};
  const out: JsonObject = { ...f.extra };
  // Write a flag when it's on, or when the stored object already had it.
  if (f.proof_required || "proof_required" in o) out.proof_required = f.proof_required;
  if (f.allow_auto_proof || "allow_auto_proof" in o) out.allow_auto_proof = f.allow_auto_proof;
  return out;
}

// ─── Dates ───────────────────────────────────────────────────────────────────

/** ISO timestamp → local yyyy-mm-dd. */
export function isoToDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Local yyyy-mm-dd → ISO at the start (or end) of that day. */
export function dateToIso(date: string, endOfDay = false): string | null {
  if (!date) return null;
  const d = new Date(`${date}T${endOfDay ? "23:59:59" : "00:00:00"}`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

// ─── toForm / fromForm ───────────────────────────────────────────────────────

/** Defaults for a brand-new product. */
export function newProduct(): Partial<AdminProduct> {
  return {
    status: "draft",
    markup_pct: 75,
    rounding_rule: "charm_99",
    pricing_method: "flat",
    stock_status: "in_stock",
    tax_status: "taxable",
    vendor: "in_house",
    featured: false,
    customizer_enabled: false,
    tags: [],
  };
}

export function toForm(p: Partial<AdminProduct>): ProductForm {
  const salePrice = p.sale_price ?? null;
  const salePct = p.sale_pct ?? null;
  const options = {} as Record<OptionField, Structured<OptionRow>>;
  for (const f of OPTION_FIELDS) options[f] = readList<OptionRow>(p[f], readOption);
  const advanced = {} as Record<AdvancedField, string>;
  for (const f of ADVANCED_FIELDS) advanced[f] = p[f] === undefined || p[f] === null ? "" : pretty(p[f]);
  const tags = unwrap(p.tags);

  return {
    id: p.id ?? null,
    name: p.name ?? "",
    sku: p.sku ?? "",
    slug: p.slug ?? "",
    slugTouched: Boolean(p.id),
    status: p.status ?? "draft",
    category: p.category ?? "",
    product_type: p.product_type ?? "",
    tags: Array.isArray(tags) ? tags.map(String) : typeof tags === "string" && tags ? tags.split(",").map((t) => t.trim()).filter(Boolean) : [],
    tagline: p.tagline ?? "",
    short_description: p.short_description ?? "",
    description: p.description ?? "",
    featured: Boolean(p.featured),
    stock_status: p.stock_status ?? "in_stock",
    image_url: p.image_url ?? "",
    gallery: readList<GalleryItem>(p.photo_gallery, readGallery),
    video_url: p.video_url ?? "",
    mockup_base_image_url: p.mockup_base_image_url ?? "",
    pricing_method: p.pricing_method ?? "flat",
    markup_pct: numText(p.markup_pct ?? 75),
    rounding_rule: p.rounding_rule ?? "charm_99",
    base_price: numText(p.base_price),
    base_cost: numText(p.base_cost),
    sale_mode: salePrice !== null && Number(salePrice) > 0 ? "price" : salePct !== null && Number(salePct) > 0 ? "pct" : "none",
    sale_pct: numText(salePct),
    sale_price: numText(salePrice),
    sale_starts_at: isoToDate(p.sale_starts_at),
    sale_ends_at: isoToDate(p.sale_ends_at),
    quantity_tiers: readList<TierRow>(p.quantity_tiers, readTier),
    vendor: p.vendor ?? "in_house",
    vendor_sku: p.vendor_sku ?? "",
    vendor_product_url: p.vendor_product_url ?? "",
    coupon_code: p.coupon_code ?? "",
    options,
    features: readList<FeatureRow>(p.features, readFeature),
    specifications: readSpecs(p.specifications),
    faqs: readList<FaqRow>(p.faqs, readFaq),
    tips: readList<TextRow>(p.tips, readText),
    file_upload_requirements: readFileRequirements(p.file_upload_requirements),
    template_files: readList<FileRow>(p.template_files, readFile),
    customizer_enabled: Boolean(p.customizer_enabled),
    designer_key: p.designer_key ?? "",
    designer_surfaces: readList<SurfaceRow>(p.designer_surfaces, readSurface),
    designer_constraints: readConstraints(p.designer_constraints),
    proofing_settings: readProofing(p.proofing_settings),
    seo_title: p.seo_title ?? "",
    seo_description: p.seo_description ?? "",
    weight_lbs: numText(p.weight_lbs),
    dimension_length_in: numText(p.dimension_length_in),
    dimension_width_in: numText(p.dimension_width_in),
    dimension_height_in: numText(p.dimension_height_in),
    shipping_class: p.shipping_class ?? "",
    tax_status: p.tax_status ?? "taxable",
    tax_class: p.tax_class ?? "",
    advanced,
    origSaleStarts: p.sale_starts_at ?? null,
    origSaleEnds: p.sale_ends_at ?? null,
  };
}

const nullable = (v: string) => (v.trim() ? v.trim() : null);

/** The products payload for a form. Throws FormError (with the tab to show) when something can't be saved. */
export function fromForm(form: ProductForm, original: Partial<AdminProduct> = {}): Record<string, Json> {
  const name = form.name.trim();
  if (!name) throw new FormError("Give the product a name.", "overview");
  const sku = form.sku.trim();
  if (!sku) throw new FormError("Add a SKU.", "overview");
  const slug = slugify(form.slug || name);
  if (!slug) throw new FormError("Add a web address (slug).", "overview");

  const markup = parseNum(form.markup_pct);
  if (markup === null || markup < 0 || markup > 500) throw new FormError("Markup must be between 0% and 500%.", "pricing");

  let salePct: number | null = null;
  let salePrice: number | null = null;
  if (form.sale_mode === "pct") {
    salePct = parseNum(form.sale_pct);
    if (salePct === null || salePct <= 0 || salePct >= 100) throw new FormError("A percentage sale must be between 0% and 100%.", "pricing");
  } else if (form.sale_mode === "price") {
    salePrice = parseNum(form.sale_price);
    if (salePrice === null || salePrice <= 0) throw new FormError("Enter the sale price.", "pricing");
  }
  const keepIso = (date: string, orig: string | null, end: boolean) => (orig && isoToDate(orig) === date ? orig : dateToIso(date, end));
  const saleStarts = form.sale_mode === "none" ? null : keepIso(form.sale_starts_at, form.origSaleStarts, false);
  const saleEnds = form.sale_mode === "none" ? null : keepIso(form.sale_ends_at, form.origSaleEnds, true);
  if (saleStarts && saleEnds && new Date(saleEnds) <= new Date(saleStarts)) throw new FormError("The sale has to end after it starts.", "pricing");

  const numberOrNull = (text: string, label: string, tab: string) => {
    if (!text.trim()) return null;
    const n = parseNum(text);
    if (n === null || n < 0) throw new FormError(`${label} must be a number.`, tab);
    return n;
  };

  const options: Record<string, Json> = {};
  for (const f of OPTION_FIELDS) {
    options[f] = writeList(form.options[f], (r) => writeRow(r, OPTION_KEYS, "label", { price_delta: "number" }), `${f.replace(/_/g, " ")}`);
  }

  const advanced: Record<string, Json> = {};
  for (const f of ADVANCED_FIELDS) {
    const parsed = parseRaw(form.advanced[f], f.replace(/_/g, " "));
    // Blank means "leave as it was" for meta (nullable) and an empty default otherwise.
    advanced[f] = parsed ?? (f === "meta" ? (original.meta ?? null) : f === "production_requirements" ? {} : []);
  }

  return {
    name,
    sku,
    slug,
    status: form.status,
    category: form.category.trim() || "uncategorized",
    product_type: nullable(form.product_type),
    tags: [...new Set(form.tags.map((t) => t.trim()).filter(Boolean))],
    tagline: nullable(form.tagline),
    short_description: nullable(form.short_description),
    description: nullable(form.description),
    featured: form.featured,
    stock_status: form.stock_status || "in_stock",
    image_url: nullable(form.image_url),
    photo_gallery: writeList(form.gallery, (r) => writeRow(r, GALLERY_KEYS, "url"), "Gallery"),
    video_url: nullable(form.video_url),
    mockup_base_image_url: nullable(form.mockup_base_image_url),
    pricing_method: form.pricing_method,
    markup_pct: markup,
    rounding_rule: form.rounding_rule,
    base_price: numberOrNull(form.base_price, "Price", "pricing"),
    base_cost: numberOrNull(form.base_cost, "Cost", "pricing") ?? 0,
    sale_pct: salePct,
    sale_price: salePrice,
    sale_starts_at: saleStarts,
    sale_ends_at: saleEnds,
    quantity_tiers: writeList(form.quantity_tiers, (r) => writeRow(r, TIER_KEYS, "quantity", { quantity: "number", price: "number" }), "Quantity tiers"),
    vendor: form.vendor || "in_house",
    vendor_sku: nullable(form.vendor_sku),
    vendor_product_url: nullable(form.vendor_product_url),
    coupon_code: nullable(form.coupon_code),
    ...options,
    features: writeList(form.features, (r) => writeRow(r, FEATURE_KEYS, "title"), "Features"),
    specifications: writeSpecs(form.specifications),
    faqs: writeList(form.faqs, (r) => writeRow({ ...r, kind: "object" }, FAQ_KEYS, "question"), "FAQs"),
    tips: writeList(form.tips, (r) => writeRow(r, TEXT_KEYS, "text"), "Tips"),
    file_upload_requirements: writeFileRequirements(form.file_upload_requirements),
    template_files: writeList(form.template_files, (r) => writeRow(r, FILE_KEYS, "url"), "Template files"),
    customizer_enabled: form.customizer_enabled,
    designer_key: nullable(form.designer_key),
    designer_surfaces: writeList(
      form.designer_surfaces,
      (r) =>
        writeRow({ ...r, kind: "object" }, SURFACE_KEYS, "key", {
          width: "number",
          height: "number",
          min_width: "number",
          max_width: "number",
          min_height: "number",
          max_height: "number",
        }),
      "Designer surfaces",
    ),
    designer_constraints: writeConstraints(form.designer_constraints),
    proofing_settings: writeProofing(form.proofing_settings, original.proofing_settings),
    seo_title: nullable(form.seo_title),
    seo_description: nullable(form.seo_description),
    weight_lbs: numberOrNull(form.weight_lbs, "Weight", "seo"),
    dimension_length_in: numberOrNull(form.dimension_length_in, "Length", "seo"),
    dimension_width_in: numberOrNull(form.dimension_width_in, "Width", "seo"),
    dimension_height_in: numberOrNull(form.dimension_height_in, "Height", "seo"),
    shipping_class: nullable(form.shipping_class),
    tax_status: form.tax_status || "taxable",
    tax_class: nullable(form.tax_class),
    ...advanced,
  };
}

/** Deep JSON equality (key order independent). */
export function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== "object") {
    // 12 and "12" from numeric columns are the same value.
    if ((typeof a === "number" || typeof a === "string") && (typeof b === "number" || typeof b === "string") && a !== "" && b !== "") {
      return Number(a) === Number(b);
    }
    return false;
  }
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    const bb = b as unknown[];
    return a.length === bb.length && a.every((x, i) => sameJson(x, bb[i]));
  }
  const ao = a as Record<string, unknown>;
  const bo = b as Record<string, unknown>;
  const keys = new Set([...Object.keys(ao), ...Object.keys(bo)]);
  for (const k of keys) if (!sameJson(ao[k], bo[k])) return false;
  return true;
}

/** Only the keys whose value differs from the baseline payload. */
export function diffPayload(next: Record<string, Json>, base: Record<string, Json>): Record<string, Json> {
  const out: Record<string, Json> = {};
  for (const [k, v] of Object.entries(next)) if (!sameJson(v, base[k])) out[k] = v;
  return out;
}

/** The baseline payload for a loaded product: what fromForm would write if nothing changed. */
export function baselinePayload(form: ProductForm, original: Partial<AdminProduct>): Record<string, Json> {
  try {
    return fromForm(form, original);
  } catch {
    // A loaded product that wouldn't validate (e.g. no SKU): compare against the raw row instead.
    return original as Record<string, Json>;
  }
}

// ─── Converting raw JSON to rows (explicit, from the UI) ─────────────────────

/** Best-effort conversion of an unrecognized option value into rows. */
export function rawToOptionRows(raw: string): OptionRow[] {
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    v = raw;
  }
  const make = (label: string, value = ""): OptionRow => ({ id: rowId(), kind: value ? "object" : "string", orig: null, keys: {}, label, value, price_delta: "", note: "" });
  if (typeof v === "string") return v.split(/\r?\n|,/).map((s) => s.trim()).filter(Boolean).map((s) => make(s));
  if (Array.isArray(v)) {
    return v.map((item) => {
      if (isScalar(item)) return make(String(item));
      const row = readOption(item);
      if (row) return { ...row, id: rowId() };
      const firstText = isPlainObject(item) ? Object.values(item).find((x) => typeof x === "string") : undefined;
      return make(String(firstText ?? JSON.stringify(item)));
    });
  }
  if (isPlainObject(v)) return Object.entries(v).map(([k, val]) => (isScalar(val) ? make(String(val), k) : make(k)));
  return [];
}

/** Strings like "front" or {name:"Front"} → editable surfaces with blank sizes. */
export function rawToSurfaceRows(raw: string): SurfaceRow[] {
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(v)) return [];
  return v.map((item) => {
    const blank = { width: "", height: "", shape: "", min_width: "", max_width: "", min_height: "", max_height: "" };
    if (isScalar(item)) {
      const key = slugify(String(item)) || "front";
      return { id: rowId(), kind: "object" as const, orig: null, keys: {}, key, label: String(item), ...blank };
    }
    const row = readSurface(item);
    return row ? { ...row, id: rowId() } : { id: rowId(), kind: "object" as const, orig: isPlainObject(item) ? item : null, keys: {}, key: "front", label: "Front", ...blank };
  });
}

// ─── Blank rows ──────────────────────────────────────────────────────────────

const fresh = <T extends object>(fields: T): T & Origin & { id: string } => ({ id: rowId(), kind: "object", orig: null, keys: {}, ...fields });
export const blankOption = (): OptionRow => ({ ...fresh({ label: "", value: "", price_delta: "", note: "" }), kind: "string" });
export const blankFeature = (): FeatureRow => fresh({ title: "", description: "", icon: "" });
export const blankSpec = (): SpecRow => fresh({ label: "", value: "" });
export const blankFaq = (): FaqRow => fresh({ question: "", answer: "" });
export const blankText = (): TextRow => ({ ...fresh({ text: "" }), kind: "string" });
export const blankFile = (): FileRow => ({ ...fresh({ url: "", label: "" }), kind: "string" });
export const blankTier = (): TierRow => fresh({ quantity: "", price: "" });
export const galleryItem = (url: string): GalleryItem => ({ ...fresh({ url }), kind: "string" });
export const blankSurface = (key = "front", label = "Front"): SurfaceRow =>
  fresh({ key, label, width: "", height: "", shape: "rect", min_width: "", max_width: "", min_height: "", max_height: "" });

// ─── Completeness ────────────────────────────────────────────────────────────

export type ChecklistItem = { key: string; label: string; done: boolean; optional?: boolean; tab: string };

export function completeness(form: ProductForm, vendorRowCount: number): ChecklistItem[] {
  const surfaces = form.designer_surfaces.mode === "rows" ? form.designer_surfaces.rows : [];
  const hasSurface =
    form.designer_surfaces.mode === "raw" ||
    surfaces.some((s) => (parseNum(s.width) ?? 0) > 0 && (parseNum(s.height) ?? 0) > 0);
  const price = form.pricing_method === "flat" ? (parseNum(form.base_price) ?? 0) > 0 : vendorRowCount > 0;
  return [
    { key: "image", label: "Featured image", done: Boolean(form.image_url.trim()), tab: "media" },
    { key: "description", label: "Description", done: Boolean(form.description.trim() || form.short_description.trim()), tab: "overview" },
    { key: "price", label: form.pricing_method === "flat" ? "Price" : "Vendor price lines", done: price, tab: "pricing" },
    { key: "category", label: "Category", done: Boolean(form.category.trim()) && form.category.trim() !== "uncategorized", tab: "overview" },
    { key: "surface", label: "Designer print area", done: hasSurface, optional: !form.customizer_enabled, tab: "designer" },
  ];
}
