import { describe, expect, it } from "vitest";

import { artworkPrompt, isAiDesignStyle, layoutPrompt, parseLayout, type DesignContext } from "./design-prompts";

const ctx = (over: Partial<DesignContext> = {}): DesignContext => ({
  productName: "A-Frame Signs",
  widthIn: 24,
  heightIn: 36,
  material: null,
  style: "Bold",
  request: "Grand opening sale, 20% off everything",
  exampleCount: 0,
  hasCurrentDesign: false,
  ...over,
});

describe("artworkPrompt", () => {
  it("names the product, size, style and the customer's words", () => {
    const p = artworkPrompt(ctx());
    expect(p).toContain("A-Frame Signs");
    expect(p).toContain("portrait (taller than wide)");
    expect(p).not.toMatch(/\d+"/);
    expect(p).toMatch(/Never draw rulers, dimension lines/);
    expect(p).toContain("Visual style: Bold.");
    expect(p).toContain('"""Grand opening sale, 20% off everything"""');
    expect(p).toMatch(/no mockup/);
  });
  it("numbers the current design before the examples", () => {
    const p = artworkPrompt(ctx({ hasCurrentDesign: true, exampleCount: 2 }));
    expect(p).toContain("Image 1 is the customer's current design");
    expect(p).toContain("Images 2–3 are examples");
  });
  it("leaves out the size line when the size is unknown", () => {
    expect(artworkPrompt(ctx({ widthIn: null }))).not.toContain("The artwork is");
    expect(layoutPrompt(ctx())).toContain('24" wide × 36" tall (portrait)');
  });
});

describe("layoutPrompt", () => {
  it("mentions a single example image", () => {
    expect(layoutPrompt(ctx({ exampleCount: 1 }))).toContain("Image 1 is an example");
  });
});

describe("isAiDesignStyle", () => {
  it("accepts only the listed styles", () => {
    expect(isAiDesignStyle("Retro")).toBe(true);
    expect(isAiDesignStyle("retro")).toBe(false);
  });
});

describe("parseLayout", () => {
  it("reads fenced JSON and clamps values", () => {
    const raw = '```json\n{"name":"Sale","elements":[{"type":"rect","xr":0.5,"yr":0.5,"wr":1,"hr":1,"color":"#000"},{"type":"text","text":"SALE","xr":2,"yr":0.4,"sizer":0.5,"font":"Comic Sans","color":"red","align":"middle"}]}\n```';
    const layout = parseLayout(raw);
    expect(layout?.name).toBe("Sale");
    expect(layout?.elements).toHaveLength(2);
    const text = layout?.elements[1];
    expect(text).toMatchObject({ type: "text", text: "SALE", xr: 1, sizer: 0.2, font: "Inter, sans-serif", color: "#18181b", align: "center" });
  });
  it("drops unknown and empty elements", () => {
    const layout = parseLayout('{"elements":[{"type":"circle"},{"type":"text","text":"  "},{"type":"rule","wr":0.3}]}');
    expect(layout?.elements).toEqual([{ type: "rule", xr: 0.5, yr: 0.5, wr: 0.3, color: "#e4e4e7", thick: 1 }]);
    expect(layout?.name).toBe("AI Design");
  });
  it("returns null for junk", () => {
    expect(parseLayout("no json here")).toBeNull();
    expect(parseLayout('{"elements":[]}')).toBeNull();
  });
});
