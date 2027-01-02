// Garment colors for apparel (shirts, hats). Stored on the product as
// products.attributes.garment_colors, edited in the admin product editor
// (Options tab), shown as swatches on the product page configurator and in the
// designer (public/designer.html, via /api/designer/products), and recorded
// with the order as config.color (checked again at checkout). Colors don't
// change the price.
//
//   [{ "name": "Black / White", "hex": "#111111", "hex2": "#ffffff",
//      "styles": ["Trucker (Mesh Back)"],
//      "images": { "Trucker (Mesh Back)": "https://…/trucker-black-white.webp" } }]
//
// hex2 is a second color (two-tone hats: the mesh back). styles limits a color
// to some garments / hat styles (the price line's stock); empty means all.
// image / images are photos of the blank garment in this color (front view,
// transparent background): images per style, image for any other style. A
// style without a photo is drawn (the designer's outline) in hex.
// back_images are back-view photos per style (same frame as the front photo,
// so back prints line up); a style without one draws its back.

export type GarmentColor = {
  name: string;
  hex: string;
  hex2: string | null;
  styles: string[];
  /** Photo for styles not listed in images (https only). */
  image: string | null;
  /** Photo per style (the price line's stock), https only. */
  images: Record<string, string>;
  /** Back-view photo per style, https only (the front photo's frame). */
  back_images?: Record<string, string>;
};

const HEX = /^#[0-9a-f]{6}$/i;

function hex(v: unknown): string | null {
  if (typeof v !== "string") return null;
  let s = v.trim();
  if (/^#[0-9a-f]{3}$/i.test(s)) s = `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
  return HEX.test(s) ? s.toLowerCase() : null;
}

/** An https image URL, normalized (quotes and angle brackets come back percent-encoded), else null. */
export function photoUrl(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  if (!s || s.length > 600 || /\s/.test(s)) return null;
  try {
    const u = new URL(s);
    return u.protocol === "https:" && !u.username && !u.password ? u.href : null;
  } catch {
    return null;
  }
}

function photoMap(v: unknown): Record<string, string> {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  const out: Record<string, string> = {};
  for (const [k, url] of Object.entries(v as Record<string, unknown>).slice(0, 40)) {
    const style = k.trim().slice(0, 80);
    const u = photoUrl(url);
    if (style && u) out[style] = u;
  }
  return out;
}

/** The product's garment colors, validated (bad entries dropped, names unique). */
export function garmentColors(attributes: unknown): GarmentColor[] {
  const attrs = attributes && typeof attributes === "object" && !Array.isArray(attributes) ? (attributes as Record<string, unknown>) : {};
  const raw = Array.isArray(attrs.garment_colors) ? attrs.garment_colors : [];
  const out: GarmentColor[] = [];
  for (const item of raw.slice(0, 80)) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const name = typeof o.name === "string" ? o.name.trim().slice(0, 60) : "";
    const h = hex(o.hex);
    if (!name || !h || out.some((c) => c.name.toLowerCase() === name.toLowerCase())) continue;
    const styles = Array.isArray(o.styles) ? o.styles.filter((s): s is string => typeof s === "string" && !!s.trim()).map((s) => s.trim()) : [];
    out.push({ name, hex: h, hex2: hex(o.hex2), styles, image: photoUrl(o.image), images: photoMap(o.images), back_images: photoMap(o.back_images) });
  }
  return out;
}

/** Colors offered for one garment / hat style (the price line's stock). */
export function colorsForStyle(colors: GarmentColor[], style: string | null | undefined): GarmentColor[] {
  const s = (style ?? "").trim().toLowerCase();
  return colors.filter((c) => !c.styles.length || (!!s && c.styles.some((x) => x.toLowerCase() === s)));
}

/** The chosen color if it's offered for this style, otherwise the first one (or null). */
export function resolveColor(colors: GarmentColor[], style: string | null | undefined, chosen: string | null | undefined): GarmentColor | null {
  const list = colorsForStyle(colors, style);
  const want = (chosen ?? "").trim().toLowerCase();
  return list.find((c) => c.name.toLowerCase() === want) ?? list[0] ?? null;
}

/**
 * The photo of this color in this style: its own style photo, else the color's
 * default photo, else null (draw it instead). public/designer.html genColorImage mirrors this.
 */
export function colorImage(color: Pick<GarmentColor, "image" | "images"> | null | undefined, style: string | null | undefined): string | null {
  if (!color) return null;
  const s = (style ?? "").trim().toLowerCase();
  const images = color.images ?? {};
  const own = s ? Object.keys(images).find((k) => k.toLowerCase() === s) : undefined;
  return (own ? images[own] : null) ?? color.image ?? null;
}

/** The back-view photo of this color in this style, or null (draw the back). public/designer.html genColorBackImage mirrors this. */
export function colorBackImage(color: Pick<GarmentColor, "back_images"> | null | undefined, style: string | null | undefined): string | null {
  if (!color) return null;
  const s = (style ?? "").trim().toLowerCase();
  const map = color.back_images ?? {};
  const own = s ? Object.keys(map).find((k) => k.toLowerCase() === s) : undefined;
  return own ? map[own] : null;
}

/** "Hat Color" / "Sign Color" / "Shirt Color" (public/designer.html genColorLabel mirrors this). */
export function colorLabel(productName: string): string {
  if (/\b(hats?|caps?|beanies?)\b/i.test(productName)) return "Hat Color";
  if (/\bsigns?\b/i.test(productName)) return "Sign Color";
  return /bag|tote/i.test(productName) ? "Color" : "Shirt Color";
}
