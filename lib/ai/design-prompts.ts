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
  /** The product's catalog category slug (e.g. "banners", "custom-merch"). */
  category?: string | null;
  /** The options the customer picked in the designer (size, stock, sides, finishing…). */
  details?: string | null;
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

type ProductKind = "sign" | "banner" | "display" | "card" | "apparel" | "hat" | "drinkware" | "flag" | "window" | "floor" | "wall" | "poster" | "table" | "vehicle" | "art";

/** What kind of product this is, from its category and name. */
export function productKind(c: Pick<DesignContext, "category" | "productName">): ProductKind | null {
  const cat = (c.category ?? "").toLowerCase();
  const name = c.productName.toLowerCase();
  if (/\bhat|cap\b|beanie/.test(name)) return "hat";
  if (/shirt|tee\b|hoodie|apparel/.test(name)) return "apparel";
  if (/bottle|tumbler|mug/.test(name)) return "drinkware";
  if (/business card|counter card/.test(name) || cat === "print") return "card";
  if (["displays", "banner-stands", "tents"].includes(cat) || /stand|tent|seg|backdrop/.test(name)) return "display";
  if (cat === "banners" || /banner|step & repeat/.test(name)) return "banner";
  if (cat === "flags" || /flag/.test(name)) return "flag";
  if (cat === "window-graphics" || /window/.test(name)) return "window";
  if (cat === "floor-graphics" || /floor|sidewalk/.test(name)) return "floor";
  if (cat === "wall-graphics" || /decal/.test(name)) return "wall";
  if (cat === "posters" || /poster/.test(name)) return "poster";
  if (cat === "table-covers" || /tablecloth|table runner/.test(name)) return "table";
  if (cat === "magnets" || /magnet/.test(name)) return "vehicle";
  if (["wall-art", "canvas", "custom-art"].includes(cat) || /canvas|framed|art chart|metal print/.test(name)) return "art";
  if (["rigid-signs", "signage", "real-estate", "yard-signs"].includes(cat) || /sign/.test(name)) return "sign";
  if (cat === "custom-merch") return "apparel";
  return null;
}

const KIND_GUIDANCE: Record<ProductKind, string> = {
  sign: "It's an outdoor/indoor sign read from across a street or room in a few seconds: one big headline, very few words, strong contrast, simple shapes.",
  banner: "It's a banner hung on a fence, wall or building and read from a distance: a short, huge headline, high contrast, no small print or fine detail.",
  display: "It's a trade-show or event display seen standing up close and from across a hall: put the brand and headline in the upper half (the bottom is often hidden by tables or people) and keep text big.",
  card: "It's a small card held in the hand: clean, uncluttered, generous margins, refined type; small text is fine but keep it crisp and legible.",
  apparel: "It's a graphic printed on a garment: a self-contained emblem or graphic on a plain or transparent background (no full-bleed rectangle, no photo of a shirt), bold shapes that print well on fabric.",
  hat: "It's a small hat decoration (patch or embroidery): a compact, simple emblem with thick shapes, few colors and very little text; no fine detail or tiny lettering.",
  drinkware: "It's an imprint on a bottle: a simple one- or two-color logo-style graphic with bold shapes on a plain background.",
  flag: "It's a feather/teardrop flag read while it moves: few large words that read vertically along the flag, high contrast.",
  window: "It's a window graphic seen from the sidewalk: bold, high-contrast, short text, readable from a distance.",
  floor: "It's a floor graphic seen from above while walking: a bold, simple message or directional graphic, high contrast.",
  wall: "It's a wall decal: a clean graphic with strong shapes; keep the background simple.",
  poster: "It's a poster read at a few feet: a clear headline, supporting details and strong visual hierarchy.",
  table: "It's a tablecloth or runner: the logo and message go on the front panel facing visitors; keep the rest clean.",
  vehicle: "It's a vehicle magnet read from a moving car: name, what they do and one contact line, very large and high contrast.",
  art: "It's wall art or a decorative print viewed up close: rich, detailed, gallery-quality composition.",
};

/** Product type and the customer's chosen options, for both prompts. */
function productLines(c: DesignContext, opts: { stripSizes: boolean }): string {
  const lines: string[] = [];
  const kind = productKind(c);
  if (kind) lines.push(KIND_GUIDANCE[kind]);
  let details = (c.details ?? "").replace(/\s+/g, " ").trim();
  // The image model draws any inches it sees onto the artwork, so it never gets sizes.
  if (opts.stripSizes) details = stripSizes(details);
  if (details) lines.push(`The customer's chosen options: ${details}.`);
  if (/double|both sides|2 sides|2-sided|two-sided/i.test(details)) lines.push("It's printed on two sides: this is the front.");
  return lines.join("\n");
}

/** Garment, hat and bottle prints: a standalone graphic, not a full-bleed panel. */
const isEmblem = (c: DesignContext) => ["apparel", "hat", "drinkware"].includes(productKind(c) ?? "");

/** Remove measurements ("24×36 in", 18", 3.5 x 2 inches) from a spec summary. */
export function stripSizes(text: string): string {
  return text
    .replace(/\d+(?:\.\d+)?\s*(?:["″']|in\b|inch(?:es)?\b)?\s*[×xX]\s*\d+(?:\.\d+)?\s*(?:["″']|in\b|inch(?:es)?\b|ft\b|feet\b)?/g, "")
    .replace(/\d+(?:\.\d+)?\s*(?:["″]|in\b|inch(?:es)?\b|ft\b|feet\b)/g, "")
    .replace(/\s*(?:·\s*){2,}/g, " · ")
    .replace(/^\s*[·,|-]\s*|\s*[·,|-]\s*$/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** Flat, print-ready artwork from the Gemini image model. */
export function artworkPrompt(c: DesignContext): string {
  return [
    `Design print-ready artwork for a ${c.productName}${c.material ? ` (${c.material})` : ""}.`,
    shapeLine(c),
    productLines(c, { stripSizes: true }),
    c.style ? `Visual style: ${c.style}.` : "",
    `The customer's request: """${c.request.trim()}"""`,
    imagesLine(c),
    isEmblem(c)
      ? "Output only the flat 2D graphic itself, centered on a plain white background: no mockup, no photo of the product, no perspective, no frame, drop shadow, hands, model or scene around it."
      : "Output only the flat 2D artwork itself. The design's background must fill the whole image edge to edge: no white margin, no mockup, no photo of a product, no perspective, no frame, drop shadow, hands, wall or scene around it.",
    "Never draw rulers, dimension lines, size labels, measurements, crop marks or captions.",
    "Spell every word exactly as the customer wrote it. Keep important text and logos well inside the edges (a safe margin of about 5%). Use bold, high-contrast, legible typography sized for the product's viewing distance.",
    "Do not add any text, phone numbers, web addresses or brand names the customer didn't ask for.",
  ].filter(Boolean).join("\n");
}

/** A design style the customer picked in the designer's Styles tool (design_styles row, filled with their details). */
export type StyledDesign = {
  name: string;
  /** The style recipe filled with the customer's details (fillRecipe), plus any font direction. */
  recipe: string;
  /** The exact words allowed in the artwork (quotedText of the recipe); empty for artwork-only styles. */
  words: string[];
  artworkOnly: boolean;
  /** Image 1 is the customer's own logo. */
  hasLogo: boolean;
};

/**
 * Artwork in a chosen design style: the style recipe drives the look, the
 * customer's details are the only words, and their logo (image 1) is placed
 * as-is. Examples, if any, follow the logo.
 */
export function styledArtworkPrompt(c: DesignContext, s: StyledDesign): string {
  const images: string[] = [];
  let n = 1;
  if (s.hasLogo) {
    images.push(`Image ${n} is the customer's own logo: place it in the design and reproduce it faithfully, without redrawing or restyling it.`);
    n += 1;
  }
  if (c.exampleCount > 0) {
    const range = c.exampleCount === 1 ? `Image ${n} is an example` : `Images ${n}–${n + c.exampleCount - 1} are examples`;
    images.push(`${range} the customer likes: borrow their mood where it fits the style, but make an original design; never copy someone else's logo or trademark.`);
  }
  const notes = stripSizes(c.request.trim());
  const words = s.artworkOnly
    ? "The artwork has no readable words, letters or numbers."
    : s.words.length
      ? `The only readable words are: ${s.words.map((w) => `"${w}"`).join(", ")}. Spell them exactly as written; add no other text, phone numbers, web addresses or brand names.`
      : "Do not add any text, phone numbers, web addresses or brand names.";
  return [
    `Design print-ready artwork for a ${c.productName}${c.material ? ` (${c.material})` : ""}.`,
    shapeLine(c),
    productLines(c, { stripSizes: true }),
    `Design style "${s.name}": ${stripSizes(s.recipe)}`,
    notes ? `The customer's notes: """${notes}"""` : "",
    images.join(" "),
    words,
    isEmblem(c)
      ? "Output only the flat 2D graphic itself, centered on a plain white background: no mockup, no photo of the product, no perspective, no frame, drop shadow, hands, model or scene around it."
      : "Output only the flat 2D artwork itself. The design's background must fill the whole image edge to edge: no white margin, no mockup, no photo of a product, no perspective, no frame, drop shadow, hands, wall or scene around it.",
    "Never draw rulers, dimension lines, size labels, measurements, crop marks or captions.",
    "Keep important text and logos well inside the edges (a safe margin of about 5%), with bold, legible typography sized for the product's viewing distance.",
  ].filter(Boolean).join("\n");
}

/**
 * Edit a generated artwork: image 1 is the previous version, the customer says
 * what to change, and everything else stays as it was.
 */
export function refinePrompt(c: DesignContext, instruction: string): string {
  const examples = c.exampleCount > 0
    ? `${c.exampleCount === 1 ? "Image 2 is an example" : `Images 2–${c.exampleCount + 1} are examples`} the customer likes: use them only for the change they asked for, and never copy someone else's logo or trademark.`
    : "";
  return [
    `Image 1 is a print design for a ${c.productName}${c.material ? ` (${c.material})` : ""}. Edit it.`,
    `The change the customer wants: """${instruction.trim()}"""`,
    "Change only that. Keep everything else exactly as it is: the same layout, wording, spelling, colors, fonts, imagery and composition.",
    c.request.trim() ? `For context, the original request was: """${c.request.trim()}"""` : "",
    examples,
    shapeLine(c),
    productLines(c, { stripSizes: true }),
    isEmblem(c)
      ? "Output only the flat 2D graphic itself, centered on a plain white background: no mockup, no photo of the product, no perspective, no frame or scene."
      : "Output only the flat 2D artwork itself, filling the whole image edge to edge: no white margin, no mockup, no photo of a product, no perspective, no frame or scene.",
    "Never draw rulers, dimension lines, size labels, measurements, crop marks or captions.",
    "Spell every word exactly as it appears in image 1 or as the customer wrote it. Keep important text well inside the edges.",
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
    productLines(c, { stripSizes: false }),
    isEmblem(c) ? "This prints on a garment or item, so leave out the full-bleed background rect: the item's color shows through." : "",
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
