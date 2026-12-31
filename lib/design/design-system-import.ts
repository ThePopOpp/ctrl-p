// Turns a customer's existing design system (pasted text or an uploaded file)
// into a brand kit the online designer can use: colours (with guessed roles),
// heading / body / mono fonts mapped to fonts the designer can load, a corner
// radius and a logo URL.
//
// Reads, without eval:
//   - W3C Design Tokens (DTCG) JSON ($value / $type, group $type inheritance)
//   - Tokens Studio JSON (sets, value / type, {alias} references, $themes)
//   - Figma Variables exports (REST "variables/local", plugin exports with
//     valuesByMode / resolvedValuesByMode, RGBA 0-1 floats, VARIABLE_ALIAS)
//   - Style Dictionary JSON ({ value } leaves, {a.b.value} references)
//   - CSS custom properties (:root / .dark / @theme / prefers-color-scheme),
//     shadcn themes (hsl(), bare "222.2 47.4% 11.2%" triplets, oklch())
//   - Tailwind config text (theme / extend colors, fontFamily, borderRadius)
//     parsed by a small object-literal reader
//   - Markdown / plain text answers from AI chats ("Primary: #1E40AF",
//     "Heading font: Playfair Display", token tables, fenced code blocks)
//
// The designer (plain JS) runs a generated copy of this file:
// public/designer/js/design-system-import.js. Regenerate it after editing:
//   node scripts/gen-design-system-import.cjs
// design-system-import.test.ts fails when the copy is out of date.

import { DESIGN_FONTS, SYSTEM_FONTS } from "@/lib/designer/design-assets";

export type DesignSystemSource =
  | "dtcg"
  | "tokens-studio"
  | "figma"
  | "style-dictionary"
  | "json"
  | "shadcn"
  | "css"
  | "tailwind"
  | "markdown"
  | "text";

export type ColorRole =
  | "primary"
  | "secondary"
  | "accent"
  | "background"
  | "foreground"
  | "surface"
  | "muted"
  | "border"
  | "success"
  | "warning"
  | "error"
  | "info";

export interface ImportedColor {
  name: string;
  /** #rrggbb, lowercase. */
  value: string;
  role?: ColorRole;
}

export interface ImportedFonts {
  heading?: string;
  body?: string;
  mono?: string;
}

export interface ImportedDesignSystem {
  name: string;
  source: DesignSystemSource;
  colors: ImportedColor[];
  /** Fonts the designer can load (closest match when the original isn't available). */
  fonts: ImportedFonts;
  /** The font names as written in the input. */
  requestedFonts: ImportedFonts;
  /** Corner radius in px. */
  radius?: number;
  logoUrl?: string;
  warnings: string[];
}

export interface ParseOptions {
  /** Overrides the detected name. */
  name?: string;
  /** Uploaded file name: a fallback name and a format hint. */
  fileName?: string;
  /** Fonts the designer can load. Defaults to the designer's font list. */
  availableFonts?: string[];
  maxColors?: number;
}

export const MAX_INPUT_LENGTH = 1000000;
export const MAX_COLORS = 24;
export const MAX_NAME_LENGTH = 120;
export const MAX_LOGO_URL_LENGTH = 400000;

export const DESIGN_SYSTEM_SOURCE_LABELS: Record<DesignSystemSource, string> = {
  dtcg: "Design Tokens (W3C)",
  "tokens-studio": "Tokens Studio",
  figma: "Figma variables",
  "style-dictionary": "Style Dictionary",
  json: "JSON",
  shadcn: "shadcn theme",
  css: "CSS variables",
  tailwind: "Tailwind config",
  markdown: "AI chat / Markdown",
  text: "Text",
};

export const COLOR_ROLES: ColorRole[] = ["primary", "secondary", "accent", "background", "foreground", "surface", "muted", "border", "success", "warning", "error", "info"];

const DEFAULT_NAMES: Record<DesignSystemSource, string> = {
  dtcg: "Design tokens",
  "tokens-studio": "Tokens Studio theme",
  figma: "Figma variables",
  "style-dictionary": "Style Dictionary tokens",
  json: "Imported design system",
  shadcn: "shadcn theme",
  css: "CSS theme",
  tailwind: "Tailwind theme",
  markdown: "Imported design system",
  text: "Imported design system",
};

function defaultFonts(): string[] {
  return Object.keys(DESIGN_FONTS).concat(Array.from(SYSTEM_FONTS));
}

// ─── Colour maths ───────────────────────────────────────────────────────────

const NAMED_COLORS: Record<string, string> = {
  white: "#ffffff", black: "#000000", red: "#ff0000", green: "#008000", blue: "#0000ff", yellow: "#ffff00",
  orange: "#ffa500", purple: "#800080", gray: "#808080", grey: "#808080", navy: "#000080", teal: "#008080",
  maroon: "#800000", olive: "#808000", silver: "#c0c0c0", lime: "#00ff00", aqua: "#00ffff", cyan: "#00ffff",
  fuchsia: "#ff00ff", magenta: "#ff00ff", pink: "#ffc0cb", brown: "#a52a2a", gold: "#ffd700", indigo: "#4b0082",
  violet: "#ee82ee", coral: "#ff7f50", salmon: "#fa8072", beige: "#f5f5dc", ivory: "#fffff0", crimson: "#dc143c",
  turquoise: "#40e0d0", tan: "#d2b48c", khaki: "#f0e68c", lavender: "#e6e6fa", plum: "#dda0dd", chocolate: "#d2691e",
  tomato: "#ff6347", orchid: "#da70d6", slategray: "#708090", slategrey: "#708090", whitesmoke: "#f5f5f5",
  gainsboro: "#dcdcdc", lightgray: "#d3d3d3", lightgrey: "#d3d3d3", darkgray: "#a9a9a9", darkgrey: "#a9a9a9",
  dimgray: "#696969", dimgrey: "#696969", rebeccapurple: "#663399", midnightblue: "#191970", royalblue: "#4169e1",
  steelblue: "#4682b4", skyblue: "#87ceeb", forestgreen: "#228b22", seagreen: "#2e8b57", darkgreen: "#006400",
  firebrick: "#b22222", darkred: "#8b0000", goldenrod: "#daa520", hotpink: "#ff69b4", deeppink: "#ff1493",
  snow: "#fffafa", linen: "#faf0e6", honeydew: "#f0fff0", mintcream: "#f5fffa", aliceblue: "#f0f8ff",
};

const clamp01 = (n: number) => (n < 0 ? 0 : n > 1 ? 1 : n);

/** RGB 0-1 floats (+ alpha) to #rrggbb; translucent colours are mixed onto white (paper). */
export function rgbToHex(r: number, g: number, b: number, a = 1): string {
  const alpha = clamp01(isFinite(a) ? a : 1);
  const ch = (v: number) => {
    const mixed = clamp01(v) * alpha + (1 - alpha);
    const n = Math.round(mixed * 255);
    return (n < 16 ? "0" : "") + n.toString(16);
  };
  return "#" + ch(r) + ch(g) + ch(b);
}

export function hslToHex(h: number, s: number, l: number, a = 1): string {
  const hue = (((h % 360) + 360) % 360) / 60;
  const sat = clamp01(s);
  const lig = clamp01(l);
  const c = (1 - Math.abs(2 * lig - 1)) * sat;
  const x = c * (1 - Math.abs((hue % 2) - 1));
  const m = lig - c / 2;
  let rgb: number[];
  if (hue < 1) rgb = [c, x, 0];
  else if (hue < 2) rgb = [x, c, 0];
  else if (hue < 3) rgb = [0, c, x];
  else if (hue < 4) rgb = [0, x, c];
  else if (hue < 5) rgb = [x, 0, c];
  else rgb = [c, 0, x];
  return rgbToHex(rgb[0] + m, rgb[1] + m, rgb[2] + m, a);
}

const gammaEncode = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);

export function oklabToHex(L: number, a: number, b: number, alpha = 1): string {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;
  const r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const bl = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
  return rgbToHex(gammaEncode(r), gammaEncode(g), gammaEncode(bl), alpha);
}

export function oklchToHex(L: number, C: number, h: number, alpha = 1): string {
  const rad = (h * Math.PI) / 180;
  return oklabToHex(L, C * Math.cos(rad), C * Math.sin(rad), alpha);
}

function parseHue(token: string): number {
  const m = /^(-?[\d.]+(?:e-?\d+)?)(deg|rad|grad|turn)?$/.exec(token);
  if (!m) return NaN;
  const n = parseFloat(m[1]);
  if (m[2] === "rad") return (n * 180) / Math.PI;
  if (m[2] === "grad") return n * 0.9;
  if (m[2] === "turn") return n * 360;
  return n;
}

/** "50%" → 0.5 (of `percentOf`), "0.5" → 0.5; NaN when not a number. */
function parseNum(token: string | undefined, percentOf = 100): number {
  if (token === undefined) return NaN;
  const t = token.trim();
  if (t === "none") return 0;
  const m = /^(-?[\d.]+(?:e-?\d+)?)(%?)$/.exec(t);
  if (!m) return NaN;
  const n = parseFloat(m[1]);
  return m[2] ? (n / 100) * percentOf : n;
}

/** Splits "a b c / d", "a, b, c, d" into [channels, alpha?]. */
function splitArgs(inner: string): [string[], string | undefined] {
  const [main, alpha] = inner.split("/");
  const parts = main.replace(/,/g, " ").trim().split(/\s+/).filter(Boolean);
  if (alpha === undefined && parts.length === 4) return [parts.slice(0, 3), parts[3]];
  return [parts, alpha === undefined ? undefined : alpha.trim()];
}

function alphaOf(token: string | undefined): number {
  if (token === undefined) return 1;
  const n = parseNum(token, 1);
  return isNaN(n) ? 1 : clamp01(n);
}

export interface ParsedColor {
  hex: string;
  alpha: number;
}

/**
 * Reads one colour value: #hex, rgb()/rgba(), hsl()/hsla(), a bare shadcn HSL
 * triplet ("222.2 47.4% 11.2%"), oklch(), oklab(), color(srgb|display-p3 ...),
 * CSS named colours, Figma {r,g,b,a} 0-1 floats, DTCG {colorSpace, components}.
 * Translucent colours are mixed onto white. Null when it isn't a colour.
 */
export function parseColor(value: unknown, opts: { bareRgb?: boolean; bareHex?: boolean } = {}): ParsedColor | null {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const o = value as Record<string, unknown>;
    if (typeof o.hex === "string") {
      const p = parseColor(o.hex, { bareHex: true });
      if (p) return withAlpha(p, typeof o.alpha === "number" ? o.alpha : 1);
    }
    if (Array.isArray(o.components) && o.components.length >= 3) {
      const [r, g, b] = o.components.map(Number);
      const space = String(o.colorSpace || "srgb").toLowerCase();
      const alpha = typeof o.alpha === "number" ? o.alpha : 1;
      if ([r, g, b].some((n) => !isFinite(n))) return null;
      if (space === "hsl") return { hex: hslToHex(r, g / 100, b / 100, alpha), alpha };
      if (space === "oklch") return { hex: oklchToHex(r, g, b, alpha), alpha };
      if (space === "oklab") return { hex: oklabToHex(r, g, b, alpha), alpha };
      return { hex: rgbToHex(r, g, b, alpha), alpha };
    }
    if (["r", "g", "b"].every((k) => typeof o[k] === "number")) {
      const r = o.r as number, g = o.g as number, b = o.b as number;
      const alpha = typeof o.a === "number" ? o.a : 1;
      if (alpha <= 0) return null;
      const scale = r > 1 || g > 1 || b > 1 ? 255 : 1;
      return { hex: rgbToHex(r / scale, g / scale, b / scale, alpha), alpha };
    }
    return null;
  }
  if (typeof value !== "string") return null;
  let s = value.trim().toLowerCase().replace(/\s*!important$/, "");
  if (!s || s.length > 120) return null;
  s = s.replace(/\s*\/\s*<alpha-value>\s*/, " ").trim();

  let m = /^#([0-9a-f]{3,8})$/.exec(s) || (opts.bareHex ? /^([0-9a-f]{6}|[0-9a-f]{8})$/.exec(s) : null);
  if (m) {
    let h = m[1];
    if (h.length === 5 || h.length === 7) return null;
    if (h.length <= 4) h = h.split("").map((c) => c + c).join("");
    const r = parseInt(h.slice(0, 2), 16) / 255, g = parseInt(h.slice(2, 4), 16) / 255, b = parseInt(h.slice(4, 6), 16) / 255;
    const alpha = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
    if (alpha <= 0) return null;
    return { hex: rgbToHex(r, g, b, alpha), alpha };
  }
  if (s === "transparent" || s === "currentcolor" || s === "inherit") return null;
  if (NAMED_COLORS[s]) return { hex: NAMED_COLORS[s], alpha: 1 };

  // Tokens Studio: rgba(#1c1917, 0.15).
  m = /^rgba?\(\s*(#[0-9a-f]{3,8})\s*,\s*([\d.]+%?)\s*\)$/.exec(s);
  if (m) {
    const base = parseColor(m[1]);
    const alpha = alphaOf(m[2]);
    if (!base || alpha <= 0) return null;
    return withAlpha(base, alpha);
  }
  m = /^(rgba?|hsla?|oklch|oklab|color)\(\s*([^()]*)\)$/.exec(s);
  if (m) {
    const fn = m[1];
    let inner = m[2];
    if (fn === "color") {
      const cm = /^(srgb|srgb-linear|display-p3|a98-rgb|rec2020)\s+(.*)$/.exec(inner);
      if (!cm) return null;
      inner = cm[2];
      const [parts, a] = splitArgs(inner);
      const nums = parts.slice(0, 3).map((p) => parseNum(p, 1));
      if (nums.length < 3 || nums.some(isNaN)) return null;
      const alpha = alphaOf(a);
      if (alpha <= 0) return null;
      const lin = cm[1] === "srgb-linear";
      const [r, g, b] = lin ? nums.map(gammaEncode) : nums;
      return { hex: rgbToHex(r, g, b, alpha), alpha };
    }
    const [parts, a] = splitArgs(inner);
    if (parts.length < 3) return null;
    const alpha = alphaOf(a);
    if (alpha <= 0) return null;
    if (fn === "rgb" || fn === "rgba") {
      const nums = parts.slice(0, 3).map((p) => parseNum(p, 255));
      if (nums.some(isNaN)) return null;
      return { hex: rgbToHex(nums[0] / 255, nums[1] / 255, nums[2] / 255, alpha), alpha };
    }
    if (fn === "hsl" || fn === "hsla") {
      const h = parseHue(parts[0]);
      const sat = parseNum(parts[1], 1), lig = parseNum(parts[2], 1);
      if ([h, sat, lig].some(isNaN)) return null;
      // hsl(220 50 40) (no %) means percentages too.
      return { hex: hslToHex(h, sat > 1 ? sat / 100 : sat, lig > 1 ? lig / 100 : lig, alpha), alpha };
    }
    if (fn === "oklch") {
      const L = parseNum(parts[0], 1), C = parseNum(parts[1], 0.4), h = parseHue(parts[2]);
      if ([L, C, h].some(isNaN)) return null;
      return { hex: oklchToHex(L > 1 ? L / 100 : L, C, h, alpha), alpha };
    }
    const L = parseNum(parts[0], 1), A = parseNum(parts[1], 0.4), B = parseNum(parts[2], 0.4);
    if ([L, A, B].some(isNaN)) return null;
    return { hex: oklabToHex(L > 1 ? L / 100 : L, A, B, alpha), alpha };
  }

  // shadcn's bare HSL triplet: "222.2 47.4% 11.2%" (optionally "/ 0.5").
  m = /^(-?[\d.]+)(deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%\s*(?:\/\s*([\d.]+%?))?$/.exec(s);
  if (m) {
    const alpha = alphaOf(m[5]);
    if (alpha <= 0) return null;
    return { hex: hslToHex(parseFloat(m[1]), parseFloat(m[3]) / 100, parseFloat(m[4]) / 100, alpha), alpha };
  }
  // Tailwind's bare RGB channels: "30 64 175" (used as rgb(var(--x) / <alpha-value>)).
  if (opts.bareRgb) {
    m = /^(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})$/.exec(s);
    if (m) {
      const nums = [m[1], m[2], m[3]].map(Number);
      if (nums.every((n) => n <= 255)) return { hex: rgbToHex(nums[0] / 255, nums[1] / 255, nums[2] / 255), alpha: 1 };
    }
  }
  return null;
}

function withAlpha(p: ParsedColor, alpha: number): ParsedColor {
  if (alpha >= 1) return p;
  const h = p.hex;
  return { hex: rgbToHex(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255, alpha), alpha };
}

/** Relative luminance (WCAG) of #rrggbb. */
export function luminance(hex: string): number {
  const ch = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

/** HSL saturation and lightness (0-1) of #rrggbb. */
function satLight(hex: string): { s: number; l: number } {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  return { s, l };
}

// ─── Fonts ──────────────────────────────────────────────────────────────────

const GENERIC_FAMILIES = [
  "serif", "sans-serif", "sans", "monospace", "mono", "cursive", "fantasy", "system-ui", "ui-sans-serif", "ui-serif",
  "ui-monospace", "ui-rounded", "-apple-system", "blinkmacsystemfont", "emoji", "math", "fangsong", "inherit",
  "initial", "unset", "revert", "apple color emoji", "segoe ui emoji", "segoe ui symbol", "noto color emoji",
  "android emoji", "emojisymbols", "emojione color",
];

const COMBINING_MARKS = new RegExp("[" + String.fromCharCode(0x300) + "-" + String.fromCharCode(0x36f) + "]", "g");
const normFont = (s: string) => s.normalize("NFD").replace(COMBINING_MARKS, "").toLowerCase().replace(/[^a-z0-9]/g, "");

/** Well-known fonts we don't ship → the closest one we do. */
const FONT_ALIASES: Record<string, string> = {
  helvetica: "Arial", helveticaneue: "Arial", arialmt: "Arial", sfpro: "Inter", sfprodisplay: "Inter", sfprotext: "Inter",
  sanfrancisco: "Inter", applesystem: "Inter", segoeui: "Open Sans", proximanova: "Montserrat", gotham: "Montserrat",
  avenir: "Nunito", avenirnext: "Nunito", futura: "Outfit", circular: "DM Sans", circularstd: "DM Sans", graphik: "Inter",
  sohne: "Inter", helveticanow: "Inter", neuehaasgrotesk: "Inter", neuehaasunica: "Inter", gilroy: "Poppins",
  brandongrotesque: "Raleway", calibri: "Open Sans", verdana: "Open Sans", tahoma: "Open Sans", trebuchetms: "Work Sans",
  sourcesanspro: "Open Sans", sourcesans3: "Open Sans", notosans: "Open Sans", ptsans: "Open Sans", ubuntu: "Open Sans",
  firasans: "Open Sans", ibmplexsans: "Inter", publicsans: "Inter", manrope: "Outfit", plusjakartasans: "DM Sans",
  figtree: "Outfit", spacegrotesk: "DM Sans", rubik: "Nunito", mulish: "Nunito", karla: "Work Sans", sora: "Outfit",
  lexend: "Outfit", urbanist: "Outfit", satoshi: "Outfit", generalsans: "Outfit", clashdisplay: "Outfit",
  cabinetgrotesk: "Outfit", nunitosans: "Nunito", worksans: "Work Sans", geistsans: "Geist", interdisplay: "Inter",
  intertight: "Inter", robotoflex: "Roboto", robotocondensed: "Roboto", opensanscondensed: "Open Sans",
  garamond: "EB Garamond", adobegaramond: "EB Garamond", adobegaramondpro: "EB Garamond", times: "Times New Roman",
  timesnewromanpsmt: "Times New Roman", baskerville: "Libre Baskerville", caslon: "Libre Baskerville",
  didot: "Bodoni Moda", bodoni: "Bodoni Moda", tiempos: "Lora", tiemposheadline: "Playfair Display", canela: "Playfair Display",
  freightdisplay: "Playfair Display", freighttext: "Lora", publico: "Lora", lyon: "Lora", recoleta: "DM Serif Display",
  sourceserifpro: "Merriweather", sourceserif4: "Merriweather", notoserif: "Merriweather", ptserif: "Merriweather",
  ibmplexserif: "Merriweather", frauncesvariable: "DM Serif Display", fraunces: "DM Serif Display",
  sfmono: "JetBrains Mono", sfmonoregular: "JetBrains Mono", menlo: "JetBrains Mono", monaco: "JetBrains Mono",
  consolas: "JetBrains Mono", firacode: "JetBrains Mono", firamono: "JetBrains Mono", sourcecodepro: "JetBrains Mono",
  robotomono: "JetBrains Mono", geistmono: "JetBrains Mono", cascadiacode: "JetBrains Mono", dejavusansmono: "JetBrains Mono",
  liberationmono: "Courier New", courier: "Courier New", ibmplexmonolight: "IBM Plex Mono",
};

const SERIF_HINT = /serif|garamond|times|georgia|baskerville|caslon|didot|bodoni|playfair|merriweather|tiempos|freight|canela|lyon|publico|recoleta|cormorant|lora|minion|palatino|book ?antiqua|cambria|charter|crimson|libre|fraunces|domine|spectral|newsreader/i;
const MONO_HINT = /mono|code|courier|consol|menlo|monaco/i;
const SCRIPT_HINT = /script|hand|brush|signature|calligraph/i;

type FontRole = "heading" | "body" | "mono";

interface FontMatch {
  font: string;
  exact: boolean;
}

/** Maps a font family to one the designer can load (exact, alias, prefix, then by style). */
export function matchFont(family: string, role: FontRole = "body", available: string[] = defaultFonts()): FontMatch | null {
  const name = family.trim();
  if (!name || !available.length) return null;
  const byNorm = new Map<string, string>();
  available.forEach((f) => byNorm.set(normFont(f), f));
  const n = normFont(name);
  if (!n) return null;
  const exact = byNorm.get(n);
  if (exact) return { font: exact, exact: true };
  const stripped = normFont(name.replace(/\b(variable|vf|web|std|pro|regular|var)\b/gi, ""));
  if (stripped && byNorm.get(stripped)) return { font: byNorm.get(stripped) as string, exact: false };
  const alias = FONT_ALIASES[n] || FONT_ALIASES[stripped];
  if (alias && byNorm.get(normFont(alias))) return { font: byNorm.get(normFont(alias)) as string, exact: false };
  // "Playfair" → "Playfair Display"; "Inter Tight" → "Inter".
  let best: string | null = null;
  for (const [k, f] of Array.from(byNorm.entries())) {
    if (k.length >= 4 && (k.indexOf(stripped || n) === 0 || (stripped || n).indexOf(k) === 0)) {
      if (!best || normFont(best).length < k.length) best = f;
    }
  }
  if (best) return { font: best, exact: false };
  const pick = (...names: string[]) => {
    for (const p of names) { const f = byNorm.get(normFont(p)); if (f) return f; }
    return available[0];
  };
  if (role === "mono" || MONO_HINT.test(name)) return { font: pick("JetBrains Mono", "IBM Plex Mono", "Courier New"), exact: false };
  if (SCRIPT_HINT.test(name)) return { font: pick("Dancing Script", "Great Vibes"), exact: false };
  if (SERIF_HINT.test(name) && !/sans/i.test(name)) return { font: role === "heading" ? pick("Playfair Display", "Lora", "Georgia") : pick("Lora", "Merriweather", "Georgia"), exact: false };
  return { font: pick("Inter", "Open Sans", "Arial"), exact: false };
}

function titleCase(s: string) {
  return s.replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim().replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

/** First real family of a font stack: "'Inter', sans-serif" → "Inter". */
export function firstFontFamily(value: unknown): string | null {
  const list: string[] = [];
  if (Array.isArray(value)) value.forEach((v) => { if (typeof v === "string") list.push(...v.split(",")); });
  else if (typeof value === "string") list.push(...value.split(","));
  else return null;
  for (const raw of list) {
    let f = raw.trim().replace(/^["']|["']$/g, "").trim();
    if (!f || f.indexOf("{") >= 0) continue;
    const v = /^var\(\s*--(?:font-)?([\w-]+)/i.exec(f);
    if (v) f = titleCase(v[1].replace(/^font-/, "").replace(/-sans$/, ""));
    if (/^(var|calc|env)\(/i.test(f) || /[(){};]/.test(f)) continue;
    if (GENERIC_FAMILIES.indexOf(f.toLowerCase()) >= 0) continue;
    if (f.length > 60) continue;
    return f;
  }
  return null;
}

// ─── Collection ─────────────────────────────────────────────────────────────

interface RawToken {
  path: string[];
  value: unknown;
  type?: string;
  dark?: boolean;
  /** Surrounding text (Markdown lines) used to guess a role. */
  hint?: string;
  /** From CSS: bare "r g b" triplets are colours. */
  css?: boolean;
  /** Role from a font-family rule's selector (CSS) or a Markdown label. */
  fontRole?: FontRole;
}

interface Collector {
  tokens: RawToken[];
  lightVars: Map<string, string>;
  darkVars: Map<string, string>;
  figmaIds: Map<string, unknown>;
  name?: string;
  logo?: string;
  warnings: string[];
  sources: DesignSystemSource[];
  unresolved: Set<string>;
  unsupported: number;
}

function newCollector(): Collector {
  return { tokens: [], lightVars: new Map(), darkVars: new Map(), figmaIds: new Map(), warnings: [], sources: [], unresolved: new Set(), unsupported: 0 };
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const isPrimitive = (v: unknown) => v === null || ["string", "number", "boolean"].indexOf(typeof v) >= 0;
const DARK_SEGMENT = /^(dark|dark[\s_-]?mode|night|dark[\s_-]?theme|theme[\s_-]?dark)$/i;

function addSource(c: Collector, s: DesignSystemSource) {
  if (c.sources.indexOf(s) < 0) c.sources.push(s);
}

function collectAny(text: string, c: Collector, fileName = "") {
  const t = text.trim();
  if (!t) return;
  const ext = (/\.([a-z0-9]+)$/i.exec(fileName) || ["", ""])[1].toLowerCase();
  if (/^[[{]/.test(t)) {
    let parsed: unknown;
    let ok = false;
    try { parsed = JSON.parse(t); ok = true; } catch { ok = false; }
    if (ok) { collectJson(parsed, c); return; }
    // JSON with comments / trailing commas, or a bare JS object.
    const obj = parseJsLiteral(t);
    if (obj !== undefined && (isObj(obj) || Array.isArray(obj))) {
      if (isObj(obj) && (obj.theme || obj.extend) && !obj.$value) collectTailwindObject(obj, c);
      else collectJson(obj, c);
      return;
    }
  }
  if (looksLikeTailwind(t) || ext === "js" || ext === "ts" || ext === "cjs" || ext === "mjs") {
    if (collectTailwind(t, c)) return;
  }
  if (looksLikeCss(t) || ext === "css" || ext === "scss") {
    collectCss(t, c);
    return;
  }
  collectMarkdown(t, c);
}

function looksLikeTailwind(t: string) {
  return /module\.exports|export\s+default|defineConfig|satisfies\s+Config|tailwind/i.test(t) && /\b(theme|colors|fontFamily|borderRadius)\s*:/.test(t) && !/^\s*(:root|@layer|@theme|\.dark|html|body)\b/m.test(t);
}

function looksLikeCss(t: string) {
  if (/```/.test(t)) return false;
  const decls = t.match(/(^|[\s;{])--[A-Za-z0-9_-]+\s*:/g) || [];
  return decls.length >= 2 || /^\s*(:root|@theme|@layer)\b/m.test(t);
}

// ─── JSON (DTCG, Tokens Studio, Style Dictionary, Figma, plain) ────────────

const TOKEN_KEYS = ["value", "type", "description", "comment", "attributes", "name", "filePath", "isSource", "original", "path", "themeable", "$extensions", "extensions", "docs", "key", "id", "deprecated"];
const STUDIO_TYPES = /^(fontfamilies|fontweights|lineheights|letterspacing|paragraphspacing|typography|borderradius|borderwidth|boxshadow|sizing|spacing|opacity|composition|textcase|textdecoration|other|asset)$/i;

function collectJson(root: unknown, c: Collector) {
  if (isObj(root)) {
    const nm = root.name || root.$name || root.title;
    if (typeof nm === "string" && nm.trim() && nm.length <= MAX_NAME_LENGTH) c.name = nm.trim();
  }
  if (collectFigma(root, c)) return;
  const flags = { dtcg: false, studio: false, sd: false };
  if (isObj(root) && (root.$themes || root.$metadata)) flags.studio = true;
  walkJson(root, [], undefined, false, c, flags, 0);
  addSource(c, flags.studio ? "tokens-studio" : flags.dtcg ? "dtcg" : flags.sd ? "style-dictionary" : "json");
}

function walkJson(node: unknown, path: string[], inheritedType: string | undefined, dark: boolean, c: Collector, flags: { dtcg: boolean; studio: boolean; sd: boolean }, depth: number) {
  if (depth > 14 || c.tokens.length > 5000) return;
  const groupDark = dark || (path.length > 0 && DARK_SEGMENT.test(path[path.length - 1]));
  if (Array.isArray(node)) {
    if (node.every(isPrimitive)) {
      if (isFontPath(path) || (inheritedType && /font/i.test(inheritedType))) c.tokens.push({ path, value: node, type: inheritedType, dark });
      else node.forEach((v, i) => walkJson(v, path.concat(String(i + 1)), inheritedType, groupDark, c, flags, depth + 1));
      return;
    }
    node.forEach((item, i) => {
      if (isObj(item) && typeof item.name === "string" && item.name.trim()) {
        const rest: Record<string, unknown> = {};
        Object.keys(item).forEach((k) => { if (k !== "name") rest[k] = item[k]; });
        walkJson(rest, path.concat(item.name.trim()), inheritedType, groupDark, c, flags, depth + 1);
      } else walkJson(item, path.concat(String(i + 1)), inheritedType, groupDark, c, flags, depth + 1);
    });
    return;
  }
  if (isObj(node)) {
    if ("$value" in node) {
      flags.dtcg = true;
      c.tokens.push({ path, value: node.$value, type: typeof node.$type === "string" ? node.$type : inheritedType, dark, hint: typeof node.$description === "string" ? node.$description : undefined });
      return;
    }
    if ("value" in node && Object.keys(node).every((k) => TOKEN_KEYS.indexOf(k) >= 0)) {
      const type = typeof node.type === "string" ? node.type : inheritedType;
      if (typeof node.type === "string" && STUDIO_TYPES.test(node.type)) flags.studio = true;
      else flags.sd = true;
      const hint = typeof node.description === "string" ? node.description : typeof node.comment === "string" ? node.comment : undefined;
      c.tokens.push({ path, value: node.value, type, dark, hint });
      return;
    }
    // { hex: "#..", usage: ".." } style entries (AI answers as JSON).
    const colorKey = ["hex", "color", "colour", "rgb", "hsl", "oklch"].find((k) => typeof node[k] === "string" && !!parseColor(node[k], { bareHex: k === "hex" }));
    if (colorKey && Object.keys(node).every((k) => isPrimitive(node[k]))) {
      const hint = ["role", "usage", "use", "description", "purpose"].map((k) => node[k]).filter((v) => typeof v === "string").join(" ");
      c.tokens.push({ path, value: colorKey === "hex" && !/^#/.test(String(node.hex)) ? "#" + node.hex : node[colorKey], type: "color", dark, hint: hint || undefined });
      return;
    }
    const type = typeof node.$type === "string" ? node.$type : inheritedType;
    Object.keys(node).forEach((k) => {
      if (k.charAt(0) === "$" || k === "__proto__") return;
      if (depth === 0 && (k === "name" || k === "title" || k === "description" || k === "version")) return;
      walkJson(node[k], path.concat(k), type, groupDark, c, flags, depth + 1);
    });
    return;
  }
  if (node === null || node === undefined || typeof node === "boolean") return;
  c.tokens.push({ path, value: node, type: inheritedType, dark });
}

interface FigmaVar {
  id: string;
  name: string;
  type: string;
  collectionId: string;
  valuesByMode: Record<string, unknown>;
  resolved: Record<string, unknown>;
}

/** Figma Variables: REST (meta.variables / variableCollections) and plugin exports. */
function collectFigma(root: unknown, c: Collector): boolean {
  const vars: FigmaVar[] = [];
  const collections = new Map<string, { name: string; modes: { modeId: string; name: string }[]; defaultModeId?: string }>();
  const seen = new Set<unknown>();
  const visit = (node: unknown, key: string, depth: number) => {
    if (depth > 8 || !node || typeof node !== "object" || seen.has(node)) return;
    seen.add(node);
    if (Array.isArray(node)) { node.forEach((n) => visit(n, "", depth + 1)); return; }
    const o = node as Record<string, unknown>;
    if (typeof o.name === "string" && (isObj(o.valuesByMode) || isObj(o.resolvedValuesByMode))) {
      vars.push({
        id: String(o.id || key || o.name),
        name: o.name,
        type: String(o.resolvedType || o.type || ""),
        collectionId: String(o.variableCollectionId || o.collectionId || ""),
        valuesByMode: (isObj(o.valuesByMode) ? o.valuesByMode : {}) as Record<string, unknown>,
        resolved: (isObj(o.resolvedValuesByMode) ? o.resolvedValuesByMode : {}) as Record<string, unknown>,
      });
      return;
    }
    if (Array.isArray(o.modes) && o.modes.every((m) => isObj(m) && "modeId" in m)) {
      collections.set(String(o.id || key), {
        name: String(o.name || ""),
        modes: (o.modes as Record<string, unknown>[]).map((m) => ({ modeId: String(m.modeId), name: String(m.name || "") })),
        defaultModeId: typeof o.defaultModeId === "string" ? o.defaultModeId : undefined,
      });
    }
    Object.keys(o).forEach((k) => visit(o[k], k, depth + 1));
  };
  visit(root, "", 0);
  if (!vars.length) return false;
  addSource(c, "figma");
  const byId = new Map<string, FigmaVar>();
  vars.forEach((v) => byId.set(v.id, v));
  if (!c.name && collections.size === 1) {
    const only = Array.from(collections.values())[0];
    if (only.name && !/^(collection|primitives?|tokens?)\s*\d*$/i.test(only.name)) c.name = only.name;
  }

  const modesOf = (v: FigmaVar) => {
    const col = collections.get(v.collectionId);
    const ids = col ? col.modes.map((m) => m.modeId) : Object.keys(v.resolved).length ? Object.keys(v.resolved) : Object.keys(v.valuesByMode);
    const names = new Map<string, string>();
    if (col) col.modes.forEach((m) => names.set(m.modeId, m.name));
    const light = (col && col.defaultModeId && ids.indexOf(col.defaultModeId) >= 0 ? col.defaultModeId : null)
      || ids.find((id) => /light|default/i.test(names.get(id) || "")) || ids[0];
    const darkId = ids.find((id) => id !== light && /dark/i.test(names.get(id) || ""));
    return { light, dark: darkId };
  };
  const valueIn = (v: FigmaVar, modeId: string | undefined, depth: number): unknown => {
    if (depth > 10) return undefined;
    const r = modeId !== undefined ? v.resolved[modeId] : undefined;
    if (isObj(r) && "resolvedValue" in r) return r.resolvedValue;
    let raw = modeId !== undefined ? v.valuesByMode[modeId] : undefined;
    if (raw === undefined) {
      const first = Object.keys(v.valuesByMode)[0];
      raw = first !== undefined ? v.valuesByMode[first] : undefined;
    }
    if (isObj(raw) && raw.type === "VARIABLE_ALIAS") {
      const target = byId.get(String(raw.id));
      if (!target) { c.unresolved.add(String(raw.id)); return undefined; }
      const sameMode = modeId !== undefined && modeId in target.valuesByMode ? modeId : modesOf(target).light;
      return valueIn(target, sameMode, depth + 1);
    }
    return raw;
  };
  vars.forEach((v) => {
    const { light, dark } = modesOf(v);
    const path = v.name.split("/").map((s) => s.trim()).filter(Boolean);
    const type = v.type.toLowerCase() === "float" ? "number" : v.type.toLowerCase();
    const lv = valueIn(v, light, 0);
    if (lv !== undefined) c.tokens.push({ path, value: lv, type });
    if (dark) {
      const dv = valueIn(v, dark, 0);
      if (dv !== undefined) c.tokens.push({ path, value: dv, type, dark: true });
    }
  });
  return true;
}

// ─── CSS ────────────────────────────────────────────────────────────────────

const DARK_SELECTOR = /\.dark\b|\[data-(theme|mode|color-scheme)=["']?dark|prefers-color-scheme:\s*dark|\.theme-dark|\bdark-theme\b|\.night\b/i;

function collectCss(css: string, c: Collector) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const stack: string[] = [];
  let buf = "";
  let quote = "";
  let paren = 0;
  const flush = () => {
    const decl = buf.trim();
    buf = "";
    if (!decl || decl.charAt(0) === "@") return;
    const idx = decl.indexOf(":");
    if (idx <= 0) return;
    const prop = decl.slice(0, idx).trim();
    const value = decl.slice(idx + 1).trim().replace(/\s*!important$/i, "");
    const dark = stack.some((s) => DARK_SELECTOR.test(s));
    if (/^--[\w-]+$/.test(prop)) {
      (dark ? c.darkVars : c.lightVars).set(prop, value);
      c.tokens.push({ path: [prop.slice(2)], value, dark, css: true });
      return;
    }
    const sel = (stack[stack.length - 1] || "").toLowerCase();
    if (prop.toLowerCase() === "font-family" && !dark) {
      const role: FontRole | undefined = /\bh[1-3]\b|head|title|display|hero/.test(sel) ? "heading" : /\b(code|pre|kbd|samp)\b|mono/.test(sel) ? "mono" : /\b(body|html|p)\b|:root|\*/.test(sel) ? "body" : undefined;
      c.tokens.push({ path: ["font", sel || "body"], value, type: "fontFamily", fontRole: role, css: true });
    }
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text.charAt(i);
    if (quote) { buf += ch; if (ch === quote && text.charAt(i - 1) !== "\\") quote = ""; continue; }
    if (ch === '"' || ch === "'") { quote = ch; buf += ch; continue; }
    if (ch === "(") paren++;
    if (ch === ")") paren = Math.max(0, paren - 1);
    if (paren > 0) { buf += ch; continue; }
    if (ch === "{") { stack.push(buf.trim()); buf = ""; continue; }
    if (ch === "}") { flush(); stack.pop(); continue; }
    if (ch === ";") { flush(); continue; }
    buf += ch;
  }
  flush();
  const shadcn = c.lightVars.has("--primary-foreground") || c.lightVars.has("--card-foreground") || c.lightVars.has("--popover-foreground");
  addSource(c, shadcn ? "shadcn" : "css");
}

// ─── Tailwind / JS object literals (no eval) ────────────────────────────────

interface Tok {
  t: "str" | "num" | "id" | "p";
  v: string;
  start: number;
  end: number;
}

/** Marker for an expression we can't evaluate (colors.blue, require(), a function...). */
interface JsExpr {
  __expr: string;
}

function tokenizeJs(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const ch = src.charAt(i);
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === "/" && src.charAt(i + 1) === "/") { while (i < n && src.charAt(i) !== "\n") i++; continue; }
    if (ch === "/" && src.charAt(i + 1) === "*") { const e = src.indexOf("*/", i + 2); i = e < 0 ? n : e + 2; continue; }
    if (ch === '"' || ch === "'" || ch === "`") {
      const start = i;
      let s = "";
      i++;
      while (i < n && src.charAt(i) !== ch) {
        if (src.charAt(i) === "\\" && i + 1 < n) { s += src.charAt(i + 1); i += 2; continue; }
        s += src.charAt(i);
        i++;
      }
      i++;
      out.push({ t: ch === "`" && s.indexOf("${") >= 0 ? "id" : "str", v: s, start, end: i });
      continue;
    }
    const num = /^-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/i.exec(src.slice(i, i + 40));
    if (num && (/\d/.test(ch) || (ch === "-" && /[\d.]/.test(src.charAt(i + 1))) || (ch === "." && /\d/.test(src.charAt(i + 1))))) {
      out.push({ t: "num", v: num[0], start: i, end: i + num[0].length });
      i += num[0].length;
      continue;
    }
    const id = /^[A-Za-z_$][\w$]*/.exec(src.slice(i, i + 200));
    if (id) { out.push({ t: "id", v: id[0], start: i, end: i + id[0].length }); i += id[0].length; continue; }
    if (src.slice(i, i + 3) === "...") { out.push({ t: "p", v: "...", start: i, end: i + 3 }); i += 3; continue; }
    if (src.slice(i, i + 2) === "=>") { out.push({ t: "p", v: "=>", start: i, end: i + 2 }); i += 2; continue; }
    out.push({ t: "p", v: ch, start: i, end: i + 1 });
    i++;
  }
  return out;
}

class JsReader {
  pos = 0;
  constructor(private toks: Tok[], private src: string) {}
  peek(o = 0) { return this.toks[this.pos + o]; }
  isP(v: string, o = 0) { const t = this.peek(o); return !!t && t.t === "p" && t.v === v; }
  /** Skips an expression up to a , } ] ) at depth 0. */
  skipExpr(): JsExpr {
    const start = this.peek() ? (this.peek() as Tok).start : this.src.length;
    let depth = 0;
    let end = start;
    while (this.pos < this.toks.length) {
      const t = this.toks[this.pos];
      if (t.t === "p") {
        if (depth === 0 && (t.v === "," || t.v === "}" || t.v === "]" || t.v === ")" || t.v === ";")) break;
        if (t.v === "{" || t.v === "[" || t.v === "(") depth++;
        if (t.v === "}" || t.v === "]" || t.v === ")") depth--;
      }
      end = t.end;
      this.pos++;
    }
    return { __expr: this.src.slice(start, end).trim() };
  }
  value(depth = 0): unknown {
    const t = this.peek();
    if (!t || depth > 30) return undefined;
    if (t.t === "p" && t.v === "{") return this.after(this.object(depth));
    if (t.t === "p" && t.v === "[") return this.after(this.array(depth));
    if (t.t === "str") { this.pos++; return this.after(t.v); }
    if (t.t === "num") { this.pos++; return this.after(parseFloat(t.v)); }
    if (t.t === "id" && (t.v === "true" || t.v === "false" || t.v === "null")) { this.pos++; return this.after(t.v === "true" ? true : t.v === "false" ? false : null); }
    return this.skipExpr();
  }
  /** A value followed by more expression (`"a" + b`, `{...} as const`) becomes an expression. */
  after(v: unknown): unknown {
    const t = this.peek();
    if (!t || (t.t === "p" && [",", "}", "]", ")", ";"].indexOf(t.v) >= 0)) return v;
    if (t.t === "id" && (t.v === "as" || t.v === "satisfies")) { this.skipExpr(); return v; }
    const rest = this.skipExpr();
    return { __expr: String(typeof v === "string" ? v : "") + " " + rest.__expr };
  }
  object(depth: number): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    this.pos++;
    while (this.pos < this.toks.length && !this.isP("}")) {
      if (this.isP(",")) { this.pos++; continue; }
      if (this.isP("...")) { this.pos++; this.skipExpr(); continue; }
      const k = this.peek() as Tok;
      let key: string | null = null;
      if (k.t === "str" || k.t === "id" || k.t === "num") { key = k.v; this.pos++; }
      else if (k.t === "p" && k.v === "[") { this.skipExpr(); }
      else { this.pos++; continue; }
      if (this.isP(":")) {
        this.pos++;
        const v = this.value(depth + 1);
        if (key !== null && key !== "__proto__" && key !== "constructor" && key !== "prototype") out[key] = v;
      } else {
        this.skipExpr();
      }
    }
    this.pos++;
    return out;
  }
  array(depth: number): unknown[] {
    const out: unknown[] = [];
    this.pos++;
    while (this.pos < this.toks.length && !this.isP("]")) {
      if (this.isP(",")) { this.pos++; continue; }
      if (this.isP("...")) { this.pos++; this.skipExpr(); continue; }
      const before = this.pos;
      out.push(this.value(depth + 1));
      if (this.pos === before) this.pos++;
    }
    this.pos++;
    return out;
  }
}

/** Reads a JS/JSON5-ish object or array literal without evaluating anything. */
export function parseJsLiteral(src: string): unknown {
  const toks = tokenizeJs(src.slice(0, MAX_INPUT_LENGTH));
  if (!toks.length) return undefined;
  const r = new JsReader(toks, src);
  return r.value();
}

function collectTailwind(src: string, c: Collector): boolean {
  const toks = tokenizeJs(src);
  let start = -1;
  for (let i = 0; i < toks.length - 2; i++) {
    if ((toks[i].t === "id" || toks[i].t === "str") && toks[i].v === "theme" && toks[i + 1].v === ":" && toks[i + 2].v === "{") { start = i + 2; break; }
  }
  let theme: unknown;
  if (start >= 0) {
    const r = new JsReader(toks, src);
    r.pos = start;
    theme = r.value();
  } else {
    const first = toks.findIndex((t) => t.t === "p" && t.v === "{");
    if (first < 0) return false;
    const r = new JsReader(toks, src);
    r.pos = first;
    const obj = r.value();
    theme = isObj(obj) && isObj(obj.theme) ? obj.theme : obj;
  }
  if (!isObj(theme)) return false;
  return collectTailwindObject({ theme }, c);
}

function collectTailwindObject(cfg: Record<string, unknown>, c: Collector): boolean {
  const raw = isObj(cfg.theme) ? cfg.theme : cfg;
  const theme: Record<string, unknown> = {};
  Object.keys(raw).forEach((k) => { if (k !== "extend") theme[k] = raw[k]; });
  if (isObj(raw.extend)) {
    const ext = raw.extend;
    Object.keys(ext).forEach((k) => {
      theme[k] = isObj(theme[k]) && isObj(ext[k]) ? Object.assign({}, theme[k] as object, ext[k] as object) : ext[k];
    });
  }
  const before = c.tokens.length;
  const refs: string[] = [];
  const walk = (node: unknown, path: string[], kind: "color" | "font" | "radius", depth: number) => {
    if (depth > 8) return;
    if (isObj(node) && "__expr" in node) {
      const e = String(node.__expr);
      if (kind === "color" && /^colors\.\w+/.test(e)) refs.push(e);
      return;
    }
    if (kind === "font") {
      const list = Array.isArray(node) ? node.filter((v) => typeof v === "string" || (Array.isArray(v) && typeof v[0] === "string")).map((v) => (Array.isArray(v) ? v[0] : v)) : node;
      if (typeof list === "string" || Array.isArray(list)) c.tokens.push({ path, value: list, type: "fontFamily" });
      else if (isObj(node)) Object.keys(node).forEach((k) => walk(node[k], path.concat(k), kind, depth + 1));
      return;
    }
    if (isObj(node)) { Object.keys(node).forEach((k) => walk(node[k], k === "DEFAULT" ? path : path.concat(k), kind, depth + 1)); return; }
    if (typeof node === "string" || typeof node === "number") c.tokens.push({ path, value: node, type: kind === "color" ? "color" : "borderRadius" });
  };
  if (theme.colors !== undefined) walk(theme.colors, ["colors"], "color", 0);
  if (theme.fontFamily !== undefined) walk(theme.fontFamily, ["fontFamily"], "font", 0);
  if (theme.borderRadius !== undefined) walk(theme.borderRadius, ["borderRadius"], "radius", 0);
  if (refs.length) c.warnings.push(`Tailwind's built-in colours (${refs.slice(0, 3).join(", ")}${refs.length > 3 ? "…" : ""}) can't be read from the config; paste their hex values to include them.`);
  if (c.tokens.length === before && !refs.length) return false;
  addSource(c, "tailwind");
  return true;
}

// ─── Markdown / plain text ─────────────────────────────────────────────────

const COLOR_IN_TEXT = /#[0-9a-fA-F]{8}\b|#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3,4}\b|\b(?:rgba?|hsla?|oklch|oklab)\([^)]*\)/g;
const FONT_LABEL = /font|typeface|typography|family/i;
const FONT_ROLE_LABEL = /head|title|display|h[1-3]\b|body|text|paragraph|copy|mono|code|primary|secondary|ui\b|accent/i;

function fontRoleFromLabel(label: string): FontRole | undefined {
  const l = label.toLowerCase();
  if (/mono|code/.test(l)) return "mono";
  if (/head|title|display|h[1-3]\b|hero|primary/.test(l)) return "heading";
  if (/body|text|paragraph|copy|ui\b|secondary|base|support/.test(l)) return "body";
  return undefined;
}

function cleanFamily(value: string): string | null {
  let v = value.replace(/\*\*|__|`/g, "").trim();
  v = v.split(/\s+[–—-]\s+|[(,;|]|\s+for\s+|\s+at\s+|\s+with\s+|\s+in\s+/)[0];
  v = v.replace(/^["']|["']$/g, "").replace(/\.$/, "").trim();
  v = v.replace(/\s+\b(bold|regular|medium|semi-?bold|light|black|italic|thin|extra-?bold|\d{3})\b.*$/i, "").trim();
  if (!/^[A-Za-z][A-Za-z0-9 .'&-]{1,40}$/.test(v) || v.split(/\s+/).length > 5) return null;
  if (/^(none|n\/a|tbd|system|sans-serif|serif|monospace)$/i.test(v)) return null;
  return v;
}

function collectMarkdown(text: string, c: Collector) {
  const fence = /```[^\n]*\n([\s\S]*?)```/g;
  let prose = text;
  let m: RegExpExecArray | null;
  let fenced = false;
  while ((m = fence.exec(text))) {
    fenced = true;
    collectAny(m[1], c);
  }
  if (fenced) prose = text.replace(/```[^\n]*\n[\s\S]*?```/g, "\n");
  const before = c.tokens.length;
  collectProse(prose, c);
  const markdown = fenced || /^\s*(#{1,6}\s|[-*+]\s|\|)|\*\*/m.test(text);
  // An AI chat answer is reported as Markdown even when its code block was CSS or JSON.
  if (markdown) {
    c.sources = c.sources.filter((s) => s !== "markdown");
    c.sources.unshift("markdown");
  } else if (c.tokens.length > before || !c.sources.length) addSource(c, "text");
}

function collectProse(text: string, c: Collector) {
  let section = "";
  let tableHeader: string[] | null = null;
  let count = 0;
  const lines = text.split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) { tableHeader = null; continue; }
    const h = /^#{1,6}\s+(.*)$/.exec(line);
    if (h) {
      const title = h[1].replace(/\*\*|__|`|#/g, "").trim();
      section = title.toLowerCase();
      if (!c.name && !/\b(colou?rs?|palette|typography|fonts?|logo|radius|spacing|usage|notes?|summary|tokens?|overview|shape|dark mode)\b/i.test(title) && title.length <= 80) {
        c.name = title.replace(/\s*[:–—-]\s*(design system|brand (kit|guide|guidelines)|style guide)$/i, "").trim() || title;
      }
      continue;
    }
    const img = /!\[([^\]]*)\]\(([^)\s]+)/.exec(line);
    if (img && /logo/i.test(img[1] + img[2])) { setLogo(c, img[2]); continue; }
    const clean = line.replace(/\*\*|__|`/g, "").replace(/^>\s*/, "").replace(/^([-*+]|\d+[.)])\s+/, "").trim();

    if (/^\|/.test(clean)) {
      const cells = clean.replace(/^\||\|$/g, "").split("|").map((s) => s.trim());
      if (cells.every((s) => /^:?-{2,}:?$/.test(s) || !s)) continue;
      const hasColor = cells.some((s) => { COLOR_IN_TEXT.lastIndex = 0; return COLOR_IN_TEXT.test(s); });
      COLOR_IN_TEXT.lastIndex = 0;
      if (!tableHeader && !hasColor) { tableHeader = cells.map((s) => s.toLowerCase()); continue; }
      if (hasColor) {
        const nameCol = tableHeader ? tableHeader.findIndex((s) => /^(name|colou?r name|token|swatch)$/.test(s)) : -1;
        const nameCell = (nameCol >= 0 && cells[nameCol]) || cells.find((s) => { COLOR_IN_TEXT.lastIndex = 0; return !!s && !COLOR_IN_TEXT.test(s); }) || "";
        COLOR_IN_TEXT.lastIndex = 0;
        const colorCell = cells.find((s) => { COLOR_IN_TEXT.lastIndex = 0; return COLOR_IN_TEXT.test(s); }) || "";
        COLOR_IN_TEXT.lastIndex = 0;
        const value = (colorCell.match(COLOR_IN_TEXT) || [])[0];
        if (value) {
          count++;
          c.tokens.push({ path: [nameCell || `Colour ${count}`], value, type: "color", hint: cells.join(" ") });
        }
        continue;
      }
      // Typography table: | Heading | Playfair Display | 700 |
      if (cells.length >= 2) {
        const label = cells[0];
        const headerSaysFont = !!tableHeader && tableHeader.some((s) => FONT_LABEL.test(s));
        if (FONT_LABEL.test(label) || headerSaysFont || /typograph|font/.test(section)) {
          const famCell = cells.slice(1).find((s) => !!cleanFamily(s)) || "";
          const fam = cleanFamily(famCell);
          const role = fontRoleFromLabel(label);
          if (fam && role) c.tokens.push({ path: ["font", label], value: fam, type: "fontFamily", fontRole: role });
        }
      }
      continue;
    }
    tableHeader = null;

    COLOR_IN_TEXT.lastIndex = 0;
    const found: { v: string; i: number }[] = [];
    let cm: RegExpExecArray | null;
    while ((cm = COLOR_IN_TEXT.exec(clean))) found.push({ v: cm[0], i: cm.index });
    if (found.length) {
      found.forEach((f, k) => {
        const prevEnd = k > 0 ? found[k - 1].i + found[k - 1].v.length : 0;
        let name = trimLabel(clean.slice(prevEnd, f.i));
        if (!name) {
          const next = k + 1 < found.length ? found[k + 1].i : clean.length;
          name = trimLabel(clean.slice(f.i + f.v.length, next).replace(/^[\s)]*\(/, "").split(/[)–—]|\s-\s/)[0]);
        }
        if (name.length > 32) name = name.split(/\s+/).slice(-4).join(" ");
        count++;
        c.tokens.push({ path: [name || `Colour ${count}`], value: f.v, type: "color", hint: clean });
      });
      continue;
    }

    const kv = /^([A-Za-z][A-Za-z0-9 /&()'.-]{0,48}?)\s*(?::|=|\s[–—-]\s)\s*(.+)$/.exec(clean);
    if (!kv) continue;
    const label = kv[1].trim();
    const value = kv[2].trim();
    if (/radius|corner|rounded/i.test(label)) {
      const r = /(-?[\d.]+)\s*(px|rem|em|pt)?/.exec(value);
      if (r) c.tokens.push({ path: ["radius"], value: r[0].replace(/\s+/g, ""), type: "borderRadius" });
      continue;
    }
    if (/logo/i.test(label)) {
      const u = /(https?:\/\/\S+|data:image\/[^\s)]+)/.exec(value);
      if (u) setLogo(c, u[1].replace(/[).,]+$/, ""));
      continue;
    }
    if (/^(brand|company|business|project|system)( name)?$|^name$/i.test(label) && !c.name) {
      const nm = value.replace(/\*\*|`/g, "").trim();
      if (nm && nm.length <= 80) c.name = nm;
      continue;
    }
    const fontish = FONT_LABEL.test(label);
    const roleish = FONT_ROLE_LABEL.test(label);
    if (fontish || roleish) {
      const fam = cleanFamily(value);
      if (!fam) continue;
      const known = !!matchFont(fam, "body", defaultFonts()) && (matchFont(fam, "body", defaultFonts()) as FontMatch).exact || !!FONT_ALIASES[normFont(fam)];
      if (fontish || (roleish && (known || /typograph|font|type/.test(section)))) {
        c.tokens.push({ path: ["font", label], value: fam, type: "fontFamily", fontRole: fontRoleFromLabel(label) });
      }
    }
  }
}

function trimLabel(s: string): string {
  return s.replace(/^[\s:=|,;–—-]+|[\s:=|,;(–—-]+$/g, "").replace(/\s+/g, " ").trim();
}

function setLogo(c: Collector, url: string) {
  if (c.logo) return;
  if (/^https:\/\/[^\s"'<>]+$/i.test(url) && url.length <= 2000) c.logo = url;
  else if (/^data:image\/(png|jpe?g|webp|svg\+xml|gif);base64,[A-Za-z0-9+/=]+$/i.test(url) && url.length <= MAX_LOGO_URL_LENGTH) c.logo = url;
}

// ─── Normalisation ──────────────────────────────────────────────────────────

const WRAPPER_SEGMENT = /^(colou?rs?|theme|extend|palette|tokens?|global|core|light|default|value|values|mode ?\d*|semantic|system|sys|ref|primitives?|brand-colou?rs|base-colou?rs|figma|variables|options|modes|light ?mode|light ?theme|color-?scheme|DEFAULT)$/i;

function displayName(path: string[]): string {
  const segs = path.map((s) => String(s).replace(/^--/, "").trim()).filter(Boolean);
  // A trailing "light" / "dark" is a shade (brand.light), not a mode.
  let kept = segs.filter((s, i) => (i === segs.length - 1 && i > 0 && /^(light|dark)$/i.test(s)) || (!WRAPPER_SEGMENT.test(s) && !DARK_SEGMENT.test(s)));
  if (!kept.length) kept = segs.slice(-1);
  let name = kept.slice(-3).join("-").replace(/^colou?r-/i, "");
  if (name.length > 60) name = name.slice(0, 60);
  return name;
}

function isFontPath(path: string[]): boolean {
  const p = path.join(".").toLowerCase();
  return /font|family|typeface|typography/.test(p) && !/size|weight|line|height|letter|spacing|tracking|leading|style|case|decoration|stretch|feature|variant|smoothing|scale/.test(p.split(".").slice(-1)[0] || "");
}

const ROLE_WORDS: [ColorRole, RegExp][] = [
  ["primary", /^(primary|brand|main|key)$/],
  ["secondary", /^(secondary)$/],
  ["accent", /^(accent|tertiary|highlight|cta)$/],
  ["background", /^(background|bg|canvas|page|backdrop)$/],
  ["foreground", /^(foreground|fg|text|ink|body|copy|onbackground|content)$/],
  ["surface", /^(surface|card|paper|panel|popover|container|sheet|elevated)$/],
  ["muted", /^(muted|subtle|neutral|gray|grey)$/],
  ["border", /^(border|stroke|outline|divider|separator|input|ring)$/],
  ["success", /^(success|positive|valid)$/],
  ["warning", /^(warning|warn|caution|attention)$/],
  ["error", /^(error|danger|destructive|negative|critical|invalid)$/],
  ["info", /^(info|informative|notice)$/],
];
const ON_WORDS = /^(foreground|fg|on|contrast|text|content)$/;
const MODIFIER_WORDS = /^(hover|active|pressed|focus|disabled|light|lighter|dark|darker|weak|strong|alt|subtle|muted|soft|bold|emphasis|inverse|inverted|selected|visited|faded|dim|bright)$/;

function roleOfWord(w: string): ColorRole | null {
  for (const [role, re] of ROLE_WORDS) if (re.test(w)) return role;
  return null;
}

/** How strongly a colour's name says it plays `role` (0 = not at all). */
function roleScore(name: string, role: ColorRole, hint: string | undefined): number {
  const segs = name.toLowerCase().replace(/([a-z])([A-Z])/g, "$1-$2").split(/[-_/.\s]+/).filter(Boolean);
  let words = segs.filter((s) => !/^\d+$/.test(s));
  // "brand-secondary": brand is a namespace when another role word is there.
  if (words.length > 1 && words.some((w) => w !== "brand" && !!roleOfWord(w) && !ON_WORDS.test(w))) words = words.filter((w) => w !== "brand");
  const roles = words.map(roleOfWord);
  const idx = roles.indexOf(role);
  if (idx >= 0) {
    const others = words.filter((w, i) => i !== idx);
    // primary-foreground = text on primary, not primary itself.
    if (role !== "foreground" && others.some((w) => ON_WORDS.test(w))) return 0;
    if (role === "foreground" && others.some((w) => roleOfWord(w) && roleOfWord(w) !== "foreground" && roleOfWord(w) !== "background")) {
      // text-primary → the main text colour; secondary-foreground → not.
      return idx === 0 && words[0] === "text" ? 55 : 0;
    }
    if (role === "background" && others.some((w) => ON_WORDS.test(w) || w === "on")) return 0;
    const num = segs.find((s) => /^\d+$/.test(s));
    if (num) {
      const n = parseInt(num, 10);
      return n === 500 || n === 600 ? 70 : n === 400 || n === 700 ? 60 : n === 1 ? 72 : 30;
    }
    if (others.some((w) => MODIFIER_WORDS.test(w))) return 40;
    const extra = others.filter((w) => !WRAPPER_SEGMENT.test(w) && w !== "color" && w !== "colour");
    return extra.length ? 80 - Math.min(extra.length, 3) * 5 : 100;
  }
  if (hint && !roles.some(Boolean)) {
    const hw = hint.toLowerCase().match(/[a-z]+/g) || [];
    for (const w of hw) {
      const r = roleOfWord(w === "buttons" ? "primary" : w === "backgrounds" ? "background" : w === "borders" ? "border" : w);
      if (r) return r === role ? 45 : 0;
    }
  }
  return 0;
}

interface ColorEntry {
  name: string;
  value: string;
  role?: ColorRole;
  order: number;
  hint?: string;
  dark: boolean;
  scale: number | null;
}

interface FontCandidate {
  family: string;
  role?: FontRole;
  order: number;
}

function resolveValue(value: unknown, token: RawToken, c: Collector, refs: Map<string, unknown>, depth = 0): unknown {
  if (depth > 10) return undefined;
  if (typeof value === "string") {
    let s = value.trim();
    const whole = /^\{([^{}]+)\}$/.exec(s);
    if (whole) {
      const key = whole[1].replace(/\.(value|\$value)$/, "");
      const hit = refs.get(key) !== undefined ? refs.get(key) : refs.get(key.toLowerCase());
      if (hit === undefined) { c.unresolved.add("{" + key + "}"); return undefined; }
      return resolveValue(hit, token, c, refs, depth + 1);
    }
    if (s.indexOf("{") >= 0) {
      let missing = false;
      s = s.replace(/\{([^{}]+)\}/g, (all, k: string) => {
        const key = k.replace(/\.(value|\$value)$/, "");
        const hit = refs.get(key);
        const r = hit === undefined ? undefined : resolveValue(hit, token, c, refs, depth + 1);
        if (r === undefined || typeof r === "object") { missing = true; return all; }
        return String(r);
      });
      if (missing) return s;
    }
    if (s.indexOf("var(") >= 0) {
      let guard = 0;
      let missing = false;
      while (s.indexOf("var(") >= 0 && guard++ < 10) {
        const next = s.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*([^()]*(?:\([^()]*\))?[^()]*))?\)/g, (all, name: string, fb: string | undefined) => {
          const v = (token.dark ? c.darkVars.get(name) : undefined) || c.lightVars.get(name);
          if (v !== undefined) return v;
          if (fb !== undefined && fb.trim()) return fb.trim();
          if (/^--font/.test(name)) return all.replace(/^var/, "FONTVAR");
          c.unresolved.add(name);
          missing = true;
          return "";
        });
        if (next === s) break;
        s = next;
      }
      s = s.replace(/FONTVAR\(/g, "var(");
      if (missing) return undefined;
    }
    return s;
  }
  if (isObj(value)) {
    if (value.type === "VARIABLE_ALIAS") return undefined;
    const out: Record<string, unknown> = {};
    Object.keys(value).forEach((k) => { out[k] = typeof value[k] === "string" ? resolveValue(value[k], token, c, refs, depth + 1) : value[k]; });
    return out;
  }
  return value;
}

function radiusPx(value: unknown): number | null {
  if (typeof value === "number") return isFinite(value) && value >= 0 && value < 500 ? value : null;
  // DTCG dimension: { value: 0.5, unit: "rem" }.
  if (isObj(value) && typeof value.value === "number") return radiusPx(String(value.value) + String(value.unit || "px"));
  if (typeof value !== "string") return null;
  let s = value.trim().toLowerCase();
  // Unitless "0.25" (Style Dictionary sizes) is rem; "4" (Tokens Studio) is px.
  if (/^\d*\.\d+$/.test(s) && parseFloat(s) < 4) s += "rem";
  const calc = /^calc\((.*)\)$/.exec(s);
  if (calc) s = calc[1];
  const terms = s.match(/[+-]?\s*[\d.]+\s*(px|rem|em|pt)?/g);
  if (!terms || !terms.length) return null;
  if (!calc && terms.length > 1) return null;
  let total = 0;
  for (const t of terms) {
    const m = /([+-]?)\s*([\d.]+)\s*(px|rem|em|pt)?/.exec(t);
    if (!m) return null;
    let n = parseFloat(m[2]);
    if (m[3] === "rem" || m[3] === "em") n *= 16;
    if (m[3] === "pt") n *= 4 / 3;
    total += m[1] === "-" ? -n : n;
  }
  if (!isFinite(total) || total < 0 || total >= 500) return null;
  return Math.round(total * 100) / 100;
}

function finalize(c: Collector, opts: ParseOptions): ImportedDesignSystem {
  const available = opts.availableFonts && opts.availableFonts.length ? opts.availableFonts : defaultFonts();
  const maxColors = Math.max(1, Math.min(opts.maxColors || MAX_COLORS, 64));
  const warnings = c.warnings.slice();

  // Alias lookups: full dotted path first, then shorter suffixes (Tokens Studio sets).
  const refs = new Map<string, unknown>();
  const lightTokens = c.tokens.filter((t) => !t.dark);
  for (const t of lightTokens) refs.set(t.path.join("."), t.value);
  for (const t of c.tokens) if (!refs.has(t.path.join("."))) refs.set(t.path.join("."), t.value);
  for (let cut = 1; cut < 4; cut++) {
    for (const t of lightTokens) {
      if (t.path.length > cut) {
        const k = t.path.slice(cut).join(".");
        if (!refs.has(k)) refs.set(k, t.value);
      }
    }
  }

  const colors: ColorEntry[] = [];
  const fonts: FontCandidate[] = [];
  const radii: { name: string; px: number }[] = [];
  let order = 0;
  for (const t of c.tokens) {
    order++;
    const type = (t.type || "").toLowerCase();
    const pathKey = t.path.join(".").toLowerCase();
    if (/logo/.test(pathKey) && typeof t.value === "string") { setLogo(c, t.value.trim()); continue; }
    const value = resolveValue(t.value, t, c, refs);
    if (value === undefined || value === null || value === "") continue;

    if (isObj(value) && (typeof value.fontFamily === "string" || Array.isArray(value.fontFamily)) && !t.dark) {
      const fam = firstFontFamily(value.fontFamily);
      if (fam) fonts.push({ family: fam, role: fontRoleFromLabel(t.path.join(" ")), order });
      continue;
    }
    const fontType = /^(fontfamily|fontfamilies|font|font-family)$/.test(type);
    if (fontType || (isFontPath(t.path) && !/^(color|dimension|number|fontweight|fontweights|fontsize|fontsizes)$/.test(type) && (typeof value === "string" || Array.isArray(value)))) {
      if (t.dark) continue;
      if (!fontType && typeof value === "string" && parseColor(value)) { /* e.g. --font-color: #000 */ } else {
        const fam = firstFontFamily(value);
        if (fam) {
          const labelPath = t.path.filter((s) => !/^(font|fonts|family|fontfamily|fontfamilies|font-family|typography|typeface|ff)$/i.test(s)).join(" ");
          const role = t.fontRole || fontRoleFromPath(labelPath);
          fonts.push({ family: fam, role, order });
        }
        continue;
      }
    }
    if (/^(borderradius|radius|border-radius)$/.test(type) || (/radius|rounded|corner/.test(pathKey) && type !== "color")) {
      if (!t.dark) {
        const px = radiusPx(value);
        if (px !== null) radii.push({ name: pathKey, px });
      }
      continue;
    }
    if (type && type !== "color" && type !== "string" && type !== "colour") continue;
    const parsed = parseColor(value, { bareRgb: !!t.css, bareHex: type === "color" });
    if (!parsed) {
      if (type === "color" && typeof value === "string" && /^(lab|lch|hwb|color)\(/i.test(value.trim())) c.unsupported++;
      continue;
    }
    const name = displayName(t.path);
    const numSeg = t.path.map(String).reverse().find((s) => /^\d+$/.test(s));
    const tail = /-(\d{2,3})$/.exec(name);
    colors.push({ name, value: parsed.hex, order, hint: t.hint, dark: !!t.dark, scale: numSeg ? parseInt(numSeg, 10) : tail ? parseInt(tail[1], 10) : null });
  }

  // One entry per hex (light colours), remembering every name it had:
  // gray/900 and color/text can be the same colour.
  const byHex = new Map<string, ColorEntry>();
  const aliases = new Map<ColorEntry, { name: string; hint?: string }[]>();
  const deduped: ColorEntry[] = [];
  for (const e of colors.filter((x) => !x.dark)) {
    const prev = byHex.get(e.value);
    if (!prev) { byHex.set(e.value, e); deduped.push(e); aliases.set(e, [{ name: e.name, hint: e.hint }]); continue; }
    (aliases.get(prev) as { name: string; hint?: string }[]).push({ name: e.name, hint: e.hint });
  }

  // Roles: each role goes to the colour with the best-matching name.
  for (const role of COLOR_ROLES) {
    let best: ColorEntry | null = null;
    let bestName = "";
    let bestScore = 0;
    for (const e of deduped) {
      if (e.role) continue;
      for (const a of aliases.get(e) || []) {
        const s = roleScore(a.name, role, a.hint);
        if (s > bestScore) { best = e; bestName = a.name; bestScore = s; }
      }
    }
    if (best) { best.role = role; best.name = bestName; }
  }

  // No names to go on (a bare list of hex codes): guess from the colours.
  // Palette shades (blue-500) never get a guessed role.
  const taken = new Set(deduped.map((e) => e.role).filter(Boolean));
  const chromatic = deduped.filter((e) => !e.role && e.scale === null && satLight(e.value).s >= 0.25 && satLight(e.value).l >= 0.12 && satLight(e.value).l <= 0.88);
  for (const role of ["primary", "secondary", "accent"] as ColorRole[]) {
    if (taken.has(role)) continue;
    const e = chromatic.find((x) => !x.role);
    if (e) { e.role = role; taken.add(role); }
  }
  if (!taken.has("background")) {
    const e = deduped.filter((x) => !x.role && x.scale === null && luminance(x.value) > 0.85).sort((a, b) => luminance(b.value) - luminance(a.value))[0];
    if (e) { e.role = "background"; taken.add("background"); }
  }
  if (!taken.has("foreground")) {
    const e = deduped.filter((x) => !x.role && x.scale === null && luminance(x.value) < 0.06).sort((a, b) => luminance(a.value) - luminance(b.value))[0];
    if (e) { e.role = "foreground"; taken.add("foreground"); }
  }

  const darkEntries: ColorEntry[] = [];
  for (const e of colors.filter((x) => x.dark)) {
    if (byHex.has(e.value)) continue;
    byHex.set(e.value, e);
    darkEntries.push(Object.assign({}, e, { name: e.name + " (dark)" }));
  }

  const rank = (e: ColorEntry) => {
    if (e.role) return COLOR_ROLES.indexOf(e.role);
    if (e.dark) return 300;
    if (e.scale === null) return 100;
    return e.scale === 500 || e.scale === 600 ? 150 : e.scale === 400 || e.scale === 700 ? 160 : 200;
  };
  const all = deduped.concat(darkEntries).sort((a, b) => rank(a) - rank(b) || a.order - b.order);
  if (all.length > maxColors) warnings.push(`Found ${all.length} colours; kept the ${maxColors} most important.`);
  const outColors: ImportedColor[] = all.slice(0, maxColors).map((e) => (e.role ? { name: e.name, value: e.value, role: e.role } : { name: e.name, value: e.value }));

  // Fonts.
  const pickFont = (role: FontRole) => fonts.filter((f) => f.role === role).sort((a, b) => a.order - b.order)[0];
  const requested: ImportedFonts = {};
  const h = pickFont("heading"), b = pickFont("body"), mo = pickFont("mono");
  const unroled = fonts.filter((f) => !f.role).sort((a, b2) => a.order - b2.order);
  if (h) requested.heading = h.family;
  if (b) requested.body = b.family;
  if (mo) requested.mono = mo.family;
  for (const f of unroled) {
    if (MONO_HINT.test(f.family)) { if (!requested.mono) requested.mono = f.family; continue; }
    if (!requested.body) requested.body = f.family;
    else if (!requested.heading && f.family !== requested.body) requested.heading = f.family;
  }
  if (requested.heading && !requested.body) requested.body = requested.heading;
  if (requested.body && !requested.heading) requested.heading = requested.body;
  const outFonts: ImportedFonts = {};
  const warned = new Set<string>();
  (["heading", "body", "mono"] as FontRole[]).forEach((role) => {
    const fam = requested[role];
    if (!fam) return;
    const match = matchFont(fam, role, available);
    if (!match) return;
    outFonts[role] = match.font;
    if (!match.exact && !warned.has(fam)) {
      warned.add(fam);
      warnings.push(`"${fam}" isn't in the designer's font library, so we're using ${match.font}, the closest match.`);
    }
  });

  // Radius: an exact "radius" / DEFAULT / md token, else the middle value.
  let radius: number | undefined;
  if (radii.length) {
    const exact = radii.find((r) => /(^|[.-])(border-?)?radius$/i.test(r.name))
      || radii.find((r) => /(^|[.-])(default|md|base|medium)$/i.test(r.name));
    const pick = exact || radii.slice().sort((a, b2) => a.px - b2.px)[Math.floor((radii.length - 1) / 2)];
    radius = pick.px;
  }

  if (c.unresolved.size) {
    const list = Array.from(c.unresolved).slice(0, 3).join(", ");
    warnings.push(`${c.unresolved.size} reference${c.unresolved.size === 1 ? "" : "s"} couldn't be resolved (${list}${c.unresolved.size > 3 ? "…" : ""}). Paste the file that defines ${c.unresolved.size === 1 ? "it" : "them"} too.`);
  }
  if (c.unsupported) warnings.push(`${c.unsupported} colour${c.unsupported === 1 ? " uses a format" : "s use formats"} we can't read yet (lab, lch, hwb).`);
  if (!outColors.length && !outFonts.body && !outFonts.heading) {
    warnings.push("We couldn't find any colours or fonts. Paste CSS variables, a design-token JSON file, a Tailwind config, or a list like \"Primary: #1E40AF\".");
  }

  const source: DesignSystemSource = c.sources[0] || "text";
  let name = (opts.name || "").trim() || c.name || "";
  const base = (opts.fileName || "").replace(/^.*[\\/]/, "").replace(/(\.[a-z0-9]+)+$/i, "");
  if (!name && base && !/^(tailwind|tokens?|design-?tokens|variables|globals?|theme|index|styles?|app|colou?rs|main|export|figma|untitled)$/i.test(base)) name = titleCase(base);
  if (!name) name = DEFAULT_NAMES[source];
  name = name.slice(0, MAX_NAME_LENGTH);

  const out: ImportedDesignSystem = { name, source, colors: outColors, fonts: outFonts, requestedFonts: requested, warnings: dedupe(warnings) };
  if (radius !== undefined) out.radius = radius;
  if (c.logo) out.logoUrl = c.logo;
  return out;
}

function fontRoleFromPath(label: string): FontRole | undefined {
  const l = label.toLowerCase();
  if (/mono|code/.test(l)) return "mono";
  if (/head|display|title|hero|h[1-3]\b|brand|serif(?!.*sans)/.test(l) && !/sans/.test(l)) return "heading";
  if (/body|text|base|sans|paragraph|copy|default|ui\b|primary|regular|content|main|interface/.test(l)) return "body";
  return undefined;
}

function dedupe(list: string[]) {
  return list.filter((w, i) => list.indexOf(w) === i).slice(0, 20);
}

/** Parses any pasted design system / uploaded file into a normalized brand kit. */
export function parseDesignSystem(input: unknown, opts: ParseOptions = {}): ImportedDesignSystem {
  const c = newCollector();
  let text = typeof input === "string" ? input : input === undefined || input === null ? "" : JSON.stringify(input);
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  if (text.length > MAX_INPUT_LENGTH) {
    text = text.slice(0, MAX_INPUT_LENGTH);
    c.warnings.push("That's a very large file; only the first part was read.");
  }
  try {
    collectAny(text, c, opts.fileName || "");
  } catch {
    c.warnings.push("Part of the input couldn't be read.");
  }
  return finalize(c, opts);
}

// ─── Brand kit + validation (designer, API, dashboard) ─────────────────────

// Picked in this order (text and background matter more than a second brand colour)...
const KIT_MAIN: ColorRole[] = ["primary", "foreground", "background", "secondary", "accent"];
// ...shown in this order.
const KIT_DISPLAY: ColorRole[] = ["primary", "secondary", "accent", "foreground", "background"];
const KIT_NEUTRAL: ColorRole[] = ["muted", "surface", "border"];
const KIT_STATUS: ColorRole[] = ["success", "warning", "error", "info"];

function rgbDistance(a: string, b: string) {
  let sum = 0;
  for (const i of [1, 3, 5]) { const d = parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16); sum += d * d; }
  return Math.sqrt(sum);
}

/**
 * The `count` colours a 5-swatch brand kit should keep (the designer recolours
 * a design onto them light-to-dark): main roles first, then neutrals, unnamed
 * colours and status colours, skipping near-duplicates (shadcn's secondary is
 * almost the background) so the kit spans light to dark.
 */
export function brandKitColors(ds: Pick<ImportedDesignSystem, "colors">, count = 5): string[] {
  const light = ds.colors.filter((c) => !/\(dark\)$/.test(c.name));
  const byRole = (roles: ColorRole[]) => roles.map((r) => light.find((c) => c.role === r)).filter(Boolean).map((c) => (c as ImportedColor).value);
  const ordered = byRole(KIT_MAIN).concat(byRole(KIT_NEUTRAL), light.filter((c) => !c.role).map((c) => c.value), byRole(KIT_STATUS));
  const out: string[] = [];
  for (const minDistance of [48, 0]) {
    for (const v of ordered) {
      if (out.length >= count) break;
      if (out.indexOf(v) < 0 && out.every((o) => rgbDistance(o, v) >= minDistance)) out.push(v);
    }
  }
  const rank = (v: string) => {
    const c = light.find((x) => x.value === v);
    const i = c && c.role ? KIT_DISPLAY.indexOf(c.role) : -1;
    return i >= 0 ? i : KIT_DISPLAY.length + out.indexOf(v);
  };
  return out.slice().sort((a, b) => rank(a) - rank(b));
}

export interface DesignSystemPayload {
  name: string;
  source: DesignSystemSource;
  colors: ImportedColor[];
  fonts: ImportedFonts;
  radius: number | null;
  logoUrl: string | null;
  warnings: string[];
}

/**
 * Validates a design system sent by a browser before it's stored: known
 * source, #rrggbb colours (max MAX_COLORS), fonts the designer has, a sane
 * radius, an https or small data:image logo. Returns an error message instead
 * when nothing usable is left.
 */
export function sanitizeDesignSystem(input: unknown, available: string[] = defaultFonts()): { value?: DesignSystemPayload; error?: string } {
  if (!isObj(input)) return { error: "A design system is required." };
  const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");
  const name = str(input.name, MAX_NAME_LENGTH) || "My design system";
  const sources = Object.keys(DESIGN_SYSTEM_SOURCE_LABELS) as DesignSystemSource[];
  const source = sources.indexOf(input.source as DesignSystemSource) >= 0 ? (input.source as DesignSystemSource) : "text";
  const colors: ImportedColor[] = [];
  const seen = new Set<string>();
  const usedRoles = new Set<string>();
  (Array.isArray(input.colors) ? input.colors : []).slice(0, 200).forEach((raw) => {
    if (!isObj(raw) || colors.length >= MAX_COLORS) return;
    const p = parseColor(raw.value, { bareHex: true });
    if (!p || seen.has(p.hex)) return;
    seen.add(p.hex);
    const entry: ImportedColor = { name: str(raw.name, 60) || p.hex, value: p.hex };
    if (COLOR_ROLES.indexOf(raw.role as ColorRole) >= 0 && !usedRoles.has(String(raw.role))) {
      entry.role = raw.role as ColorRole;
      usedRoles.add(String(raw.role));
    }
    colors.push(entry);
  });
  const fonts: ImportedFonts = {};
  const byNorm = new Map(available.map((f) => [normFont(f), f] as [string, string]));
  if (isObj(input.fonts)) {
    (["heading", "body", "mono"] as FontRole[]).forEach((role) => {
      const v = isObj(input.fonts) ? (input.fonts as Record<string, unknown>)[role] : undefined;
      if (typeof v === "string") { const f = byNorm.get(normFont(v)); if (f) fonts[role] = f; }
    });
  }
  const r = typeof input.radius === "number" ? input.radius : typeof input.radius === "string" ? parseFloat(input.radius) : NaN;
  const radius = isFinite(r) && r >= 0 && r < 500 ? Math.round(r * 100) / 100 : null;
  const holder = newCollector();
  if (typeof input.logoUrl === "string") setLogo(holder, input.logoUrl.trim());
  const warnings = (Array.isArray(input.warnings) ? input.warnings : []).map((w) => str(w, 300)).filter(Boolean).slice(0, 20);
  if (!colors.length && !fonts.heading && !fonts.body && !fonts.mono && !holder.logo) return { error: "The design system has no colours, fonts or logo to save." };
  return { value: { name, source, colors, fonts, radius, logoUrl: holder.logo || null, warnings } };
}
