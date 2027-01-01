import { describe, expect, it } from "vitest";

// @ts-expect-error -- untyped script module
import { DESIGNS } from "../../scripts/wall-studio/designs.mjs";
import { wallCartLine } from "@/lib/wall-studio/cart";
import {
  colorMatchSvg,
  isColorMatchSlug,
  normalizeHex,
  PAINT_PRESETS,
  paintedLineName,
  paintedName,
  paintLabel,
} from "@/lib/wall-studio/color-match";
import { docToEnvelope, envelopeToDoc, sanitizeLookEnvelope } from "@/lib/wall-studio/look-state";
import { DEFAULT_PRICING_RULES } from "@/lib/wall-studio/pricing";
import { tileInches } from "@/lib/wall-studio/tiles";
import type { WsProduct } from "@/lib/wall-studio/types";
import { createDoc, docReducer, makeWall } from "@/lib/wall-studio/walls";

const RECT = [
  { x: 0.1, y: 0.1 },
  { x: 0.9, y: 0.1 },
  { x: 0.1, y: 0.9 },
  { x: 0.9, y: 0.9 },
];
const P1 = "11111111-1111-4111-8111-111111111111";
const P2 = "22222222-2222-4222-8222-222222222222";

const sage: WsProduct = {
  id: P1,
  slug: "wp-slat-match-sage",
  name: "Color-Match Slat · Sage",
  category: "wall_panel",
  price_per_sqft: 19.5,
  install_rate_per_sqft: 6.5,
  accent_hex: "#62806a",
  blend_mode: "multiply",
  repeat_pattern: true,
  tile_url: null,
  tile_svg: colorMatchSvg("#62806a", 31),
  active: true,
};

describe("color-match paint", () => {
  it("normalises hex codes and rejects anything else", () => {
    expect(normalizeHex("#A95C43")).toBe("#a95c43");
    expect(normalizeHex("abc")).toBe("#aabbcc");
    expect(normalizeHex(" #62806a ")).toBe("#62806a");
    for (const bad of ["red", "#12345", "#ggg000", 12, null, "url(x)"]) expect(normalizeHex(bad)).toBeNull();
    expect(PAINT_PRESETS.every((p) => normalizeHex(p.hex) === p.hex)).toBe(true);
  });

  it("knows which designs take a custom colour", () => {
    expect(isColorMatchSlug("wp-slat-match-navy")).toBe(true);
    expect(isColorMatchSlug("wp-slat-oak")).toBe(false);
    expect(isColorMatchSlug(null)).toBe(false);
  });

  it("names colours and order lines", () => {
    expect(paintLabel("#a95c43")).toBe("Terracotta");
    expect(paintLabel("#123456")).toBe("#123456");
    expect(paintedName("Color-Match Slat · Sage", "#a95c43")).toBe("Color-Match Slat · Terracotta");
    expect(paintedLineName("Color-Match Slat · Sage", "#a95c43", 20, 9)).toBe("Color-Match Slat · Terracotta #A95C43 — 20′ × 9′");
    expect(paintedLineName("Color-Match Slat · Sage", "#123456", 12, 8)).toBe("Color-Match Slat · #123456 — 12′ × 8′");
  });

  it("draws any colour at true size, and the catalog uses the same drawing", () => {
    const svg = colorMatchSvg("#a95c43");
    expect(tileInches(svg)).toBe(24);
    expect(svg).toContain('stop-color="#a95c43"');
    const catalog = (DESIGNS as Array<{ slug: string; svg: string; accent: string }>).filter((d) => isColorMatchSlug(d.slug));
    expect(catalog.length).toBe(5);
    for (const d of catalog) expect(d.svg).toContain(`stop-color="${d.accent}"`);
  });

  it("sets, clears and resets a wall's paint", () => {
    let doc = createDoc({ kind: "room", roomId: "gym" }, makeWall({ id: "a", corners: RECT, designId: P1, dims: { w: 20, h: 9 } }));
    expect(doc.walls[0].paint).toBeNull();
    doc = docReducer(doc, { type: "setPaint", id: "a", paint: "#A95C43" });
    expect(doc.walls[0].paint).toBe("#a95c43");
    expect(docReducer(doc, { type: "setPaint", id: "a", paint: "nope" })).toBe(doc);
    doc = docReducer(doc, { type: "duplicateWall", id: "a", newId: "b" });
    expect(doc.walls[1].paint).toBe("#a95c43");
    // A new design starts in its own colour.
    doc = docReducer(doc, { type: "setDesign", id: "a", designId: P2 });
    expect(doc.walls[0].paint).toBeNull();
    expect(docReducer(doc, { type: "setPaint", id: "b", paint: null }).walls[1].paint).toBeNull();
  });

  it("keeps the colour in saved looks and drops bad values", () => {
    let doc = createDoc({ kind: "room", roomId: "gym" }, makeWall({ id: "a", corners: RECT, designId: P1, dims: { w: 20, h: 9 } }));
    doc = docReducer(doc, { type: "setPaint", id: "a", paint: "#a95c43" });
    const env = sanitizeLookEnvelope(JSON.parse(JSON.stringify(docToEnvelope(doc))))!;
    expect(env.walls[0].paint).toBe("#a95c43");
    expect(envelopeToDoc(env, { kind: "room", roomId: "gym" }).walls[0].paint).toBe("#a95c43");
    const tampered = JSON.parse(JSON.stringify(docToEnvelope(doc)));
    tampered.walls[0].paint = "javascript:alert(1)";
    expect(sanitizeLookEnvelope(tampered)!.walls[0].paint).toBeNull();
  });

  it("puts the colour on the cart line for color-match designs only", () => {
    const line = wallCartLine(sage, 20, 9, DEFAULT_PRICING_RULES, "#A95C43");
    expect(line.name).toBe("Color-Match Slat · Terracotta #A95C43 — 20′ × 9′");
    expect(line.wallStudio).toMatchObject({ kind: "wall_design", paint: "#a95c43" });
    expect(line.line_id).toContain(":a95c43");
    expect(line.image).toContain("data:image/svg+xml");
    // Same wall in the stock colour is a different line; price is unchanged.
    const stock = wallCartLine(sage, 20, 9, DEFAULT_PRICING_RULES);
    expect(stock.line_id).not.toBe(line.line_id);
    expect(stock.unit_price).toBe(line.unit_price);
    expect(stock.wallStudio).not.toHaveProperty("paint");
    // Other designs ignore a paint value.
    const oak = wallCartLine({ ...sage, slug: "wp-slat-oak", name: "Acoustic Slat · Oak on Black" }, 20, 9, DEFAULT_PRICING_RULES, "#a95c43");
    expect(oak.name).toBe("Acoustic Slat · Oak on Black — 20′ × 9′");
    expect(oak.wallStudio).not.toHaveProperty("paint");
  });
});
