import { DESIGN_FONTS, ICON_KEYS, SHAPE_KEYS, SYSTEM_FONTS } from "@/lib/designer/design-assets";

// The designer's element format (public/designer.html, dnAddElements): the
// layers of templates, styles, AI layouts and AI edits. Positions are fractions
// of the design box: xr/yr the centre (left/right-aligned text: the anchor
// edge), wr/hr the size, sizer the font size ÷ box width. Elements are listed
// back to front. sanitizeElement turns untrusted JSON (from the AI model or the
// browser) into a safe element, or null.

export type ElementCommon = { id?: string; name?: string; xr: number; yr: number; rot?: number; opacity?: number };

export type TextElement = ElementCommon & {
  type: "text";
  text: string;
  sizer: number;
  font: string;
  weight?: number;
  italic?: boolean;
  uppercase?: boolean;
  underline?: boolean;
  align?: "left" | "right";
  color: string;
  tracking?: number;
  lineHeight?: number;
  arch?: "over" | "under";
  bend?: number;
  outline?: number;
  outlineColor?: string;
  shadow?: boolean;
  shadowColor?: string;
  shadowBlur?: number;
  shadowOffset?: number;
  bg?: boolean;
  bgColor?: string;
  bgPad?: number;
};
export type RectElement = ElementCommon & { type: "rect"; wr: number; hr: number; color: string; rx?: number; stroke?: string; sw?: number; bleed?: boolean };
export type RuleElement = ElementCommon & { type: "rule"; wr: number; thick: number; color: string };
export type EllipseElement = ElementCommon & { type: "ellipse"; wr: number; hr?: number; color: string; stroke?: string; sw?: number };
export type PathElement = ElementCommon & { type: "path"; shape: string; wr: number; hr?: number; color: string; stroke?: string; sw?: number };
export type IconElement = ElementCommon & { type: "icon"; key: string; wr: number; color: string; solid?: boolean };
/** A layer already on the canvas that can be moved, resized, recoloured or removed but not redrawn (an upload, pattern, freehand shape). */
export type ShapeElement = ElementCommon & { type: "shape"; wr: number; hr: number; color?: string; stroke?: string };
export type ImageElement = ElementCommon & { type: "image"; wr: number; hr: number };

export type DesignElement = TextElement | RectElement | RuleElement | EllipseElement | PathElement | IconElement | ShapeElement | ImageElement;

/** Types the AI may create. "shape" and "image" only describe existing layers. */
export const DRAWABLE_TYPES = ["text", "rect", "rule", "ellipse", "path", "icon"] as const;

const num = (v: unknown, min: number, max: number, fallback: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
const round = (n: number, places = 4) => Math.round(n * 10 ** places) / 10 ** places;
const frac = (v: unknown, fallback: number, min = -0.25, max = 1.25) => round(num(v, min, max, fallback));
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
export const hexColor = (v: unknown, fallback: string) => (typeof v === "string" && HEX.test(v.trim()) ? v.trim().toLowerCase() : fallback);
const optHex = (v: unknown) => (typeof v === "string" && HEX.test(v.trim()) ? v.trim().toLowerCase() : undefined);
const fillColor = (v: unknown, fallback: string) => (v === "none" ? "none" : hexColor(v, fallback));
const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\r\n?/g, "\n").trim().slice(0, max) : "");
const ID = /^[A-Za-z0-9_-]{1,24}$/;

const FONT_LOOKUP = new Map<string, string>([...Object.keys(DESIGN_FONTS), ...SYSTEM_FONTS].map((f) => [f.toLowerCase(), f]));

/** An allowed font family for a model/browser value ("Georgia, serif" → "Georgia"), or null. */
export function resolveFont(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const first = v.split(",")[0].replace(/["']/g, "").trim().toLowerCase();
  return FONT_LOOKUP.get(first) ?? null;
}

/** The family's nearest available weight (system fonts: 400 or 700). */
export function nearestWeight(family: string, wanted: number): number {
  const weights = DESIGN_FONTS[family] ?? [400, 700];
  return weights.reduce((best, w) => (Math.abs(w - wanted) < Math.abs(best - wanted) ? w : best), weights[0]);
}

function common(e: Record<string, unknown>): ElementCommon {
  const out: ElementCommon = { xr: frac(e.xr, 0.5), yr: frac(e.yr, 0.5) };
  if (typeof e.id === "string" && ID.test(e.id)) out.id = e.id;
  const name = str(e.name, 40);
  if (name) out.name = name;
  const rot = num(e.rot, -360, 360, 0);
  if (rot) out.rot = round(rot, 2);
  const opacity = num(e.opacity, 0.05, 1, 1);
  if (opacity < 1) out.opacity = round(opacity, 3);
  return out;
}

function strokeFields(e: Record<string, unknown>) {
  const stroke = optHex(e.stroke);
  return stroke ? { stroke, sw: round(num(e.sw, 0.001, 0.05, 0.006)) } : {};
}

export type SanitizeOptions = {
  /** Allow the "shape"/"image" placeholders for existing layers. */
  existing?: boolean;
  /** Font to use when the value isn't an allowed family. */
  fallbackFont?: string;
};

export function sanitizeElement(raw: unknown, opts: SanitizeOptions = {}): DesignElement | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const e = raw as Record<string, unknown>;
  const base = common(e);
  switch (e.type) {
    case "text": {
      const text = str(e.text, 300);
      if (!text) return null;
      const font = resolveFont(e.font) ?? opts.fallbackFont ?? "Inter";
      const out: TextElement = { ...base, xr: frac(e.xr, 0.5, 0, 1), yr: frac(e.yr, 0.5, 0, 1), type: "text", text, sizer: round(num(e.sizer, 0.01, 0.4, 0.06)), font, color: fillColor(e.color, "#18181b") };
      const wanted = e.weight != null ? num(e.weight, 100, 900, 400) : e.bold === true ? 700 : null;
      if (wanted != null) out.weight = nearestWeight(font, wanted);
      if (e.italic === true) out.italic = true;
      if (e.uppercase === true) out.uppercase = true;
      if (e.underline === true) out.underline = true;
      if (e.align === "left" || e.align === "right") out.align = e.align;
      const tracking = num(e.tracking, -0.1, 1, 0);
      if (tracking) out.tracking = round(tracking, 3);
      if (e.lineHeight != null) out.lineHeight = round(num(e.lineHeight, 0.7, 3, 1.2), 2);
      if (e.arch === "over" || e.arch === "under") {
        out.arch = e.arch;
        out.bend = round(num(e.bend, 0.1, 8, 1), 2);
      }
      const outline = num(e.outline, 0, 0.3, 0);
      if (outline) {
        out.outline = round(outline, 3);
        out.outlineColor = hexColor(e.outlineColor, "#ffffff");
      }
      if (e.shadow === true) {
        out.shadow = true;
        const sc = optHex(e.shadowColor);
        if (sc) out.shadowColor = sc;
        out.shadowBlur = round(num(e.shadowBlur, 0, 40, 3), 1);
        out.shadowOffset = round(num(e.shadowOffset, 0, 40, 2), 1);
      }
      if (e.bg === true) {
        out.bg = true;
        out.bgColor = hexColor(e.bgColor, "#ffffff");
        out.bgPad = round(num(e.bgPad, 0, 2, 0.3), 2);
      }
      return out;
    }
    case "rect": {
      const out: RectElement = { ...base, type: "rect", wr: frac(e.wr, 0.6, 0.005, 1.5), hr: frac(e.hr, 0.15, 0.005, 1.5), color: fillColor(e.color, "#18181b"), ...strokeFields(e) };
      const rx = num(e.rx, 0, 0.5, 0);
      if (rx) out.rx = round(rx);
      if (e.bleed === true) out.bleed = true;
      return out;
    }
    case "rule":
      return { ...base, type: "rule", wr: frac(e.wr, 0.4, 0.01, 1.5), thick: round(num(e.thick, 0.5, 12, 1), 2), color: hexColor(e.color, "#e4e4e7") };
    case "ellipse": {
      const out: EllipseElement = { ...base, type: "ellipse", wr: frac(e.wr, 0.3, 0.005, 1.5), color: fillColor(e.color, "#18181b"), ...strokeFields(e) };
      if (e.hr != null) out.hr = frac(e.hr, 0.3, 0.005, 1.5);
      return out;
    }
    case "path": {
      const shape = typeof e.shape === "string" && SHAPE_KEYS.includes(e.shape) ? e.shape : null;
      if (!shape) return null;
      const out: PathElement = { ...base, type: "path", shape, wr: frac(e.wr, 0.3, 0.005, 1.5), color: fillColor(e.color, "#18181b"), ...strokeFields(e) };
      if (e.hr != null) out.hr = frac(e.hr, 0.3, 0.005, 1.5);
      return out;
    }
    case "icon": {
      const key = typeof e.key === "string" && ICON_KEYS.includes(e.key) ? e.key : null;
      if (!key) return null;
      const out: IconElement = { ...base, type: "icon", key, wr: frac(e.wr, 0.15, 0.01, 1.2), color: hexColor(e.color, "#18181b") };
      if (e.solid === true) out.solid = true;
      return out;
    }
    case "shape": {
      if (!opts.existing) return null;
      const out: ShapeElement = { ...base, type: "shape", wr: frac(e.wr, 0.3, 0.005, 2), hr: frac(e.hr, 0.3, 0.005, 2) };
      const color = e.color === "none" ? "none" : optHex(e.color);
      if (color) out.color = color;
      const stroke = optHex(e.stroke);
      if (stroke) out.stroke = stroke;
      return out;
    }
    case "image":
      if (!opts.existing) return null;
      return { ...base, type: "image", wr: frac(e.wr, 0.3, 0.005, 2), hr: frac(e.hr, 0.3, 0.005, 2) };
    default:
      return null;
  }
}

/** A compact font list for prompts: "Inter [300-900]; Rye [400]; …" grouped by nothing, alphabetical. */
export function fontListForPrompt(): string {
  return Object.entries(DESIGN_FONTS)
    .map(([family, w]) => `${family} [${w.length > 2 ? `${w[0]}-${w[w.length - 1]}` : w.join(",")}]`)
    .join("; ");
}
