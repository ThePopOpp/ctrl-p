import { ICON_KEYS, SHAPE_KEYS } from "@/lib/designer/design-assets";
import { fontListForPrompt, resolveFont, sanitizeElement, type DesignElement } from "@/lib/designer/design-elements";

// AI edits of the designer's layers (public/designer.html, "Edit with AI" and
// "Customize with AI"): the canvas as elements with ids + what to change → the
// whole design back with ids kept, changed, added or left out (deleted).
// The text model only sees the element JSON; nothing is drawn server-side.

/** The element format, shared by the layout and edit prompts. */
export function elementSchemaDoc(): string {
  return [
    "Element format. Positions are fractions of the design box: xr/yr = the element's centre (left/right-aligned text: its left/right edge), wr/hr = width/height as fractions of the box width/height. Optional on every element: rot (degrees), opacity (0-1), name (layer name).",
    '- text: text ("\\n" for line breaks), sizer (font size ÷ box width: 0.025 small print … 0.18 huge), font (exact family from the font list), weight (one the family has), italic, uppercase, underline, align ("left"|"right"; omit for centre), color (hex), tracking (letter spacing in em), lineHeight, arch ("over" = ∩ arc, "under" = ∪ arc) + bend (0.5-1.6), outline (stroke width × font size, e.g. 0.06) + outlineColor, shadow true + shadowColor, shadowBlur (px), shadowOffset (px; 0 with blur = glow), bg true + bgColor + bgPad (× font size) for a box behind the text.',
    '- rect: wr, hr, color (hex or "none"), rx (corner radius × box width), stroke (hex) + sw (stroke width × box width). bleed: true = a full background that fills the whole print area.',
    "- rule: a thin line: wr, thick (px 0.5-4), color.",
    "- ellipse: wr, hr (omit for a circle), color, stroke, sw.",
    `- path: shape (one of: ${SHAPE_KEYS.join(", ")}), wr, hr (omit = square), color, stroke, sw.`,
    `- icon: key (one of: ${ICON_KEYS.join(", ")}), wr, color, solid (true = filled).`,
    `Fonts (family [weights]): ${fontListForPrompt()}.`,
  ].join("\n");
}

export const EDIT_SYSTEM = `You edit a customer's design inside an online print designer. You receive the current design as JSON elements (listed back to front: the last is on top) and what the customer wants changed. Return ONLY a JSON object:
{ "summary": "One short sentence saying what you changed", "elements": [ ...the complete design, back to front... ] }

How to edit:
- Return EVERY element you keep, with its "id" unchanged, whether or not you changed it. Leave an element out to delete it. New elements have no "id".
- Change only what the request asks for; keep everything else exactly as it was (same values). Reorder elements only to change what is in front.
- "image" and "shape" elements are the customer's pictures and drawn shapes: you may move, resize (keep their wr:hr proportion unless asked), rotate, fade, recolour ("shape" only: color, stroke) or delete them, never create them.
- Keep the customer's words, spelling, phone numbers and addresses unless asked to change them. Never invent phone numbers, addresses, prices, web addresses or brand names; use clear placeholders like "YOUR BUSINESS" when new words are needed.
- Keep every element inside the box (xr, yr between 0.04 and 0.96 for text), text readable with strong contrast, and text never overlapping other text.
- When a FOCUS id is given, change only that element (its text, look, position or size); return all the other elements unchanged.
- Use only the fonts, shapes and icons listed.

${elementSchemaDoc()}`;

export type EditDesign = { ar: number; elements: DesignElement[] };

export type EditContext = {
  productName: string;
  /** e.g. "24 × 18 in" or null */
  sizeLabel?: string | null;
  /** The designer's spec summary. */
  details?: string | null;
};

/** Validate the browser's design: elements need ids; at most 60. A string is an error. */
export function readEditDesign(raw: unknown): EditDesign | string {
  if (!raw || typeof raw !== "object") return "The design to edit is missing.";
  const obj = raw as { ar?: unknown; elements?: unknown };
  if (!Array.isArray(obj.elements) || !obj.elements.length) return "Add something to your design first.";
  if (obj.elements.length > 60) return "Your design has too many layers for the AI to edit at once (60 at most).";
  const ar = Number(obj.ar);
  const elements: DesignElement[] = [];
  const seen = new Set<string>();
  for (const item of obj.elements) {
    const el = sanitizeElement(item, { existing: true });
    if (!el || !el.id || seen.has(el.id)) continue;
    seen.add(el.id);
    elements.push(el);
  }
  if (!elements.length) return "Add something to your design first.";
  return { ar: Number.isFinite(ar) && ar > 0 ? Math.min(10, Math.max(0.1, ar)) : 1, elements };
}

/** The customer's saved brand kit (designer "Colors & Brand" tool). */
export type BrandKit = { name?: string; tagline?: string; phone?: string; website?: string; email?: string; address?: string; colors?: string[]; headingFont?: string; bodyFont?: string };

/** A safe brand kit from the browser, or null when it has nothing useful. */
export function readBrandKit(raw: unknown): BrandKit | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const s = (k: string, max = 120) => (typeof r[k] === "string" ? (r[k] as string).replace(/\s+/g, " ").trim().slice(0, max) : "");
  const kit: BrandKit = {};
  for (const k of ["name", "tagline", "phone", "website", "email", "address"] as const) {
    const v = s(k);
    if (v) kit[k] = v;
  }
  const colors = Array.isArray(r.colors) ? r.colors.map((c) => (typeof c === "string" && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(c.trim()) ? c.trim().toLowerCase() : null)).filter((c): c is string => !!c).slice(0, 6) : [];
  if (colors.length) kit.colors = colors;
  const heading = resolveFont(r.headingFont);
  const body = resolveFont(r.bodyFont);
  if (heading) kit.headingFont = heading;
  if (body) kit.bodyFont = body;
  return Object.keys(kit).length ? kit : null;
}

function brandLine(kit: BrandKit): string {
  const parts = [
    kit.name && `business name "${kit.name}"`,
    kit.tagline && `tagline "${kit.tagline}"`,
    kit.phone && `phone "${kit.phone}"`,
    kit.website && `website "${kit.website}"`,
    kit.email && `email "${kit.email}"`,
    kit.address && `address "${kit.address}"`,
    kit.colors?.length && `colours ${kit.colors.join(", ")}`,
    kit.headingFont && `heading font ${kit.headingFont}`,
    kit.bodyFont && `body font ${kit.bodyFont}`,
  ].filter(Boolean);
  return `The customer's brand kit (use these exact details, colours and fonts when the request asks for their business, brand or contact details, or to make the design theirs): ${parts.join("; ")}.`;
}

/** The user turn for an edit. */
export function editPrompt(c: EditContext, design: EditDesign, instruction: string, focusId?: string | null, brand?: BrandKit | null): string {
  return [
    `Product: ${c.productName}${c.sizeLabel ? `, ${c.sizeLabel}` : ""}.`,
    c.details ? `Chosen options: ${c.details}.` : "",
    `Design box aspect ratio (width ÷ height): ${Math.round(design.ar * 1000) / 1000}.`,
    brand ? brandLine(brand) : "",
    focusId ? `FOCUS: change only the element with id "${focusId}".` : "",
    `Current design: ${JSON.stringify({ elements: design.elements })}`,
    `What the customer wants: """${instruction.trim()}"""`,
  ].filter(Boolean).join("\n");
}

function parseJsonObject(raw: string): Record<string, unknown> | null {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  for (const candidate of [cleaned, cleaned.match(/\{[\s\S]*\}/)?.[0]]) {
    if (!candidate) continue;
    try {
      const data = JSON.parse(candidate);
      if (data && typeof data === "object" && !Array.isArray(data)) return data as Record<string, unknown>;
    } catch {
      /* try the next form */
    }
  }
  return null;
}

export type EditResult = { summary: string; elements: DesignElement[] };

/**
 * The model's answer as a safe design, or null. Ids must be ones the input
 * had (an unknown id on a drawable element makes it new; on an image/shape it
 * is dropped); an element keeps its input type; duplicates are dropped. With a
 * focus id only that element may change, and nothing is added or removed.
 */
export function parseEdit(raw: string, input: EditDesign, focusId?: string | null): EditResult | null {
  const data = parseJsonObject(raw);
  if (!data || !Array.isArray(data.elements)) return null;
  const byId = new Map(input.elements.map((e) => [e.id!, e]));
  const out: DesignElement[] = [];
  const used = new Set<string>();
  for (const item of data.elements.slice(0, 80)) {
    const before = item && typeof item === "object" && typeof (item as { id?: unknown }).id === "string" ? byId.get((item as { id: string }).id) : undefined;
    if (before && used.has(before.id!)) continue;
    if (before && (item as { type?: unknown }).type !== before.type) {
      // Type changes aren't allowed: keep the original element where the model put it.
      used.add(before.id!);
      out.push(before);
      continue;
    }
    const el = sanitizeElement(item, { existing: !!before, fallbackFont: before?.type === "text" ? before.font : undefined });
    if (!el) continue;
    if (before) {
      el.id = before.id;
      used.add(before.id!);
    } else {
      if (el.type === "image" || el.type === "shape") continue;
      delete el.id;
    }
    out.push(el);
  }
  const summary = typeof data.summary === "string" && data.summary.trim() ? data.summary.trim().slice(0, 200) : "Updated your design.";

  if (focusId && byId.has(focusId)) {
    const changed = out.find((e) => e.id === focusId);
    return { summary, elements: input.elements.map((e) => (e.id === focusId && changed ? changed : e)) };
  }
  if (!out.length) return null;
  return { summary, elements: out };
}
