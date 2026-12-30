// Prompt builders and response checks for the designer's AI Design tool
// (app/api/designer/ai). Pure and browser-safe, unit-tested in
// design-prompts.test.ts.
//
//   artworkPrompt: Gemini image model → flat, print-ready artwork that fills
//     the product's print area (placed on the canvas as an image layer).
//   LAYOUT_SYSTEM + layoutPrompt: Gemini text model → editable layout JSON
//     (text, rules, rectangles) that the designer turns into real layers.
//   TRANSCRIBE_SYSTEM: voice note → the customer's request as plain text.

export const AI_DESIGN_STYLES = ["Minimal", "Bold", "Luxury", "Playful", "Corporate", "Retro", "Modern", "Elegant"] as const;
export type AiDesignStyle = (typeof AI_DESIGN_STYLES)[number];
export const isAiDesignStyle = (v: unknown): v is AiDesignStyle => typeof v === "string" && (AI_DESIGN_STYLES as readonly string[]).includes(v);

export type DesignContext = {
  productName: string;
  widthIn?: number | null;
  heightIn?: number | null;
  material?: string | null;
  style?: AiDesignStyle | null;
  /** What the customer asked for (typed or transcribed). */
  request: string;
  /** Number of example images attached (after the current design, if any). */
  exampleCount: number;
  /** The first image is the customer's current design. */
  hasCurrentDesign: boolean;
};

const inches = (n: number) => `${Number(n.toFixed(2))}"`;

function sizeLine(c: DesignContext): string {
  if (!(Number(c.widthIn) > 0) || !(Number(c.heightIn) > 0)) return "";
  const w = Number(c.widthIn);
  const h = Number(c.heightIn);
  const shape = Math.abs(w - h) < 0.01 ? "square" : w > h ? "landscape" : "portrait";
  return `The print area is ${inches(w)} wide × ${inches(h)} tall (${shape}).`;
}

function imagesLine(c: DesignContext): string {
  const lines: string[] = [];
  let n = 1;
  if (c.hasCurrentDesign) {
    lines.push(`Image ${n} is the customer's current design: keep what works and change it as they ask.`);
    n += 1;
  }
  if (c.exampleCount > 0) {
    const range = c.exampleCount === 1 ? `Image ${n} is an example` : `Images ${n}–${n + c.exampleCount - 1} are examples`;
    lines.push(`${range} the customer likes (screenshots, photos or past designs). Follow their style, layout, colors and mood, but make an original design; never copy someone else's logo or trademark.`);
  }
  return lines.join(" ");
}

/**
 * Shape only, for the image model: given inches it draws dimension labels
 * ("18″", "24″") onto the artwork, so it never sees the numbers.
 */
function shapeLine(c: DesignContext): string {
  if (!(Number(c.widthIn) > 0) || !(Number(c.heightIn) > 0)) return "";
  const w = Number(c.widthIn);
  const h = Number(c.heightIn);
  const shape = Math.abs(w - h) < 0.01 ? "square" : w > h ? "landscape (wider than tall)" : "portrait (taller than wide)";
  const big = Math.max(w, h) >= 18 ? " It will be printed large and read from a distance." : "";
  return `The artwork is ${shape}.${big}`;
}

/** Flat, print-ready artwork from the Gemini image model. */
export function artworkPrompt(c: DesignContext): string {
  return [
    `Design print-ready artwork for a ${c.productName}${c.material ? ` (${c.material})` : ""}.`,
    shapeLine(c),
    c.style ? `Visual style: ${c.style}.` : "",
    `The customer's request: """${c.request.trim()}"""`,
    imagesLine(c),
    "Output only the flat 2D artwork itself. The design's background must fill the whole image edge to edge: no white margin, no mockup, no photo of a product, no perspective, no frame, drop shadow, hands, wall or scene around it.",
    "Never draw rulers, dimension lines, size labels, measurements, crop marks or captions.",
    "Spell every word exactly as the customer wrote it. Keep important text and logos well inside the edges (a safe margin of about 5%). Use bold, high-contrast, legible typography sized for the product's viewing distance.",
    "Do not add any text, phone numbers, web addresses or brand names the customer didn't ask for.",
  ].filter(Boolean).join("\n");
}

export const LAYOUT_SYSTEM = `You are a print design layout assistant inside an online product designer. Return ONLY a JSON object with this structure:
{
  "name": "Short design name",
  "elements": [
    { "type": "rect", "xr": 0.5, "yr": 0.5, "wr": 1.0, "hr": 1.0, "color": "#18181b" },
    { "type": "text", "text": "...", "xr": 0.5, "yr": 0.35, "sizer": 0.065, "font": "Georgia, serif", "bold": true, "italic": false, "align": "center", "color": "#ffffff", "letterSpacing": 0, "uppercase": false },
    { "type": "rule", "xr": 0.5, "yr": 0.55, "wr": 0.4, "color": "#a3e635", "thick": 1 }
  ]
}
Coordinates are fractions (0–1) of the print area: xr/yr are the element's center, wr/hr its width/height, sizer the font size as a fraction of the print-area width (0.025 small – 0.14 large). fonts: only "Inter, sans-serif", "Georgia, serif" or "Arial, sans-serif". colors: hex. align: center, left or right.
Rules: elements are listed back to front; 3–10 elements; a full-bleed background is a rect with wr 1 and hr 1 listed first; keep text between yr 0.08 and 0.92 and inside the edges; never overlap text; size text for the product's viewing distance (signs and banners need big, few words). Use exactly the words the customer gives; never invent phone numbers, addresses, prices or brand names. When images are attached, follow their style, colors and layout without copying logos.`;

/** The user turn for the editable-layout request. */
export function layoutPrompt(c: DesignContext): string {
  return [
    `Product: ${c.productName}${c.material ? ` (${c.material})` : ""}.`,
    sizeLine(c),
    c.style ? `Visual style: ${c.style}.` : "",
    imagesLine(c),
    `The customer's request: """${c.request.trim()}"""`,
  ].filter(Boolean).join("\n");
}

export const TRANSCRIBE_SYSTEM = "You transcribe a customer's voice note describing a print design they want. Return only what they said, as clean text with punctuation, in the language they spoke. No preamble, no quotes, no commentary. If nothing intelligible was said, return an empty string.";

// ─── Layout validation ───────────────────────────────────────────────────────

export type LayoutElement =
  | { type: "text"; text: string; xr: number; yr: number; sizer: number; font: string; bold: boolean; italic: boolean; align: "left" | "center" | "right"; color: string; letterSpacing: number; uppercase: boolean }
  | { type: "rule"; xr: number; yr: number; wr: number; color: string; thick: number }
  | { type: "rect"; xr: number; yr: number; wr: number; hr: number; color: string };

export type Layout = { name: string; elements: LayoutElement[] };

const FONTS = ["Inter, sans-serif", "Georgia, serif", "Arial, sans-serif"];
const clamp = (v: unknown, min: number, max: number, fallback: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
const hex = (v: unknown, fallback: string) => (typeof v === "string" && /^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(v.trim()) ? v.trim() : fallback);

/** Parse the model's JSON (tolerating code fences) into a safe layout, or null. */
export function parseLayout(raw: string): Layout | null {
  let data: unknown;
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  try {
    data = JSON.parse(cleaned);
  } catch {
    const m = cleaned.match(/\{[\s\S]*\}/);
    if (!m) return null;
    try {
      data = JSON.parse(m[0]);
    } catch {
      return null;
    }
  }
  const obj = data as { name?: unknown; elements?: unknown };
  if (!obj || !Array.isArray(obj.elements)) return null;
  const elements: LayoutElement[] = [];
  for (const e of obj.elements.slice(0, 14) as Record<string, unknown>[]) {
    if (!e || typeof e !== "object") continue;
    if (e.type === "text") {
      const text = typeof e.text === "string" ? e.text.trim().slice(0, 200) : "";
      if (!text) continue;
      const align = e.align === "left" || e.align === "right" ? e.align : "center";
      elements.push({
        type: "text", text, align,
        xr: clamp(e.xr, 0, 1, 0.5), yr: clamp(e.yr, 0, 1, 0.5), sizer: clamp(e.sizer, 0.015, 0.2, 0.06),
        font: FONTS.includes(String(e.font)) ? String(e.font) : FONTS[0],
        bold: e.bold === true, italic: e.italic === true, uppercase: e.uppercase === true,
        color: hex(e.color, "#18181b"), letterSpacing: clamp(e.letterSpacing, 0, 8, 0),
      });
    } else if (e.type === "rule") {
      elements.push({ type: "rule", xr: clamp(e.xr, 0, 1, 0.5), yr: clamp(e.yr, 0, 1, 0.5), wr: clamp(e.wr, 0.02, 1, 0.4), color: hex(e.color, "#e4e4e7"), thick: clamp(e.thick, 0.5, 12, 1) });
    } else if (e.type === "rect") {
      elements.push({ type: "rect", xr: clamp(e.xr, 0, 1, 0.5), yr: clamp(e.yr, 0, 1, 0.5), wr: clamp(e.wr, 0.02, 1, 1), hr: clamp(e.hr, 0.02, 1, 1), color: hex(e.color, "#18181b") });
    }
  }
  if (!elements.length) return null;
  const name = typeof obj.name === "string" && obj.name.trim() ? obj.name.trim().slice(0, 60) : "AI Design";
  return { name, elements };
}
