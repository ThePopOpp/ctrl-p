import { describe, expect, it } from "vitest";

import { EDIT_SYSTEM, editPrompt, parseEdit, readBrandKit, readEditDesign, type EditDesign } from "./design-edit";

const design = readEditDesign({
  ar: 1.5,
  elements: [
    { id: "L1", type: "rect", bleed: true, xr: 0.5, yr: 0.5, wr: 1, hr: 1, color: "#0f172a", name: "Background" },
    { id: "L2", type: "image", xr: 0.2, yr: 0.3, wr: 0.2, hr: 0.25, name: "Logo" },
    { id: "L3", type: "text", text: "Summit Roofing", xr: 0.5, yr: 0.5, sizer: 0.1, font: "Anton", color: "#ffffff" },
    { id: "L4", type: "text", text: "(555) 010-0123", xr: 0.5, yr: 0.8, sizer: 0.04, font: "Inter", weight: 600, color: "#f59e0b" },
  ],
}) as EditDesign;

describe("readEditDesign", () => {
  it("keeps elements with ids, existing-only types included", () => {
    expect(design.ar).toBe(1.5);
    expect(design.elements.map((e) => e.id)).toEqual(["L1", "L2", "L3", "L4"]);
    expect(design.elements[1]).toMatchObject({ type: "image", wr: 0.2, hr: 0.25 });
  });
  it("drops elements without ids or with duplicate ids and rejects empty designs", () => {
    const d = readEditDesign({ ar: 2, elements: [{ type: "rule" }, { id: "a", type: "rule" }, { id: "a", type: "rect" }] }) as EditDesign;
    expect(d.elements).toHaveLength(1);
    expect(readEditDesign({ elements: [] })).toBe("Add something to your design first.");
    expect(readEditDesign(null)).toBe("The design to edit is missing.");
    expect(readEditDesign({ elements: Array.from({ length: 61 }, (_, i) => ({ id: `x${i}`, type: "rule" })) })).toMatch(/too many layers/);
  });
});

describe("editPrompt", () => {
  it("includes the design, the request and the focus", () => {
    const p = editPrompt({ productName: "Yard Sign", sizeLabel: "24 × 18 in" }, design, "make the name gold", "L3");
    expect(p).toContain("Yard Sign, 24 × 18 in");
    expect(p).toContain('FOCUS: change only the element with id "L3"');
    expect(p).toContain('"id":"L3"');
    expect(p).toContain('"""make the name gold"""');
    expect(EDIT_SYSTEM).toContain("Bebas Neue");
    expect(EDIT_SYSTEM).toContain("starburst");
  });
});

describe("parseEdit", () => {
  it("keeps ids, applies changes, deletes left-out elements and adds new ones", () => {
    const raw = JSON.stringify({
      summary: "Made the name gold and added a badge.",
      elements: [
        { id: "L1", type: "rect", bleed: true, xr: 0.5, yr: 0.5, wr: 1, hr: 1, color: "#0f172a" },
        { id: "L3", type: "text", text: "Summit Roofing", xr: 0.5, yr: 0.5, sizer: 0.1, font: "Anton", color: "#d4af37" },
        { id: "zz", type: "path", shape: "seal", xr: 0.85, yr: 0.2, wr: 0.15, color: "#f59e0b" },
        { id: "L9", type: "image", xr: 0.5, yr: 0.5, wr: 0.1, hr: 0.1 },
      ],
    });
    const out = parseEdit(raw, design);
    expect(out?.summary).toBe("Made the name gold and added a badge.");
    expect(out?.elements.map((e) => e.id)).toEqual(["L1", "L3", undefined]);
    expect(out?.elements[1]).toMatchObject({ color: "#d4af37" });
    expect(out?.elements[2]).toMatchObject({ type: "path", shape: "seal" });
  });
  it("never lets an element change type and keeps a bad font as the original", () => {
    const raw = JSON.stringify({ elements: [{ id: "L3", type: "rect", wr: 1, hr: 1 }, { id: "L4", type: "text", text: "(555) 010-0123", font: "Wingdings" }] });
    const out = parseEdit(raw, design);
    expect(out?.elements[0]).toEqual(design.elements[2]);
    expect(out?.elements[1]).toMatchObject({ font: "Inter" });
  });
  it("with a focus id, changes only that element", () => {
    const raw = JSON.stringify({ elements: [{ id: "L3", type: "text", text: "Peak Roofing", font: "Rye", sizer: 0.1, color: "#ffffff" }, { type: "text", text: "extra" }] });
    const out = parseEdit(raw, design, "L3");
    expect(out?.elements).toHaveLength(4);
    expect(out?.elements[2]).toMatchObject({ id: "L3", text: "Peak Roofing", font: "Rye" });
    expect(out?.elements[0]).toEqual(design.elements[0]);
    expect(out?.elements[3]).toEqual(design.elements[3]);
  });
  it("returns null for junk", () => {
    expect(parseEdit("nope", design)).toBeNull();
    expect(parseEdit('{"elements":[]}', design)).toBeNull();
  });
});

describe("readBrandKit", () => {
  it("keeps clean details, hex colours and known fonts only", () => {
    const kit = readBrandKit({ name: "  Desert Peak  Realty ", phone: "(480) 555-0142", colors: ["#C8102E", "red", "#fff", 4], headingFont: "Bebas Neue", bodyFont: "Comic Sans", junk: "x" });
    expect(kit).toEqual({ name: "Desert Peak Realty", phone: "(480) 555-0142", colors: ["#c8102e", "#fff"], headingFont: "Bebas Neue" });
    expect(readBrandKit({ name: "   ", colors: [] })).toBeNull();
    expect(readBrandKit("nope")).toBeNull();
  });
  it("adds the kit to the prompt when given", () => {
    const kit = readBrandKit({ name: "Desert Peak Realty", colors: ["#c8102e"] });
    const p = editPrompt({ productName: "Yard Sign" }, design, "make it mine", null, kit);
    expect(p).toContain('business name "Desert Peak Realty"');
    expect(p).toContain("colours #c8102e");
    expect(editPrompt({ productName: "Yard Sign" }, design, "x")).not.toContain("brand kit");
  });
});
