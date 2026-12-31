import { describe, expect, it } from "vitest";

import { artworkPrompt, isAiDesignStyle, layoutPrompt, parseLayout, productKind, refinePrompt, stripSizes, styledArtworkPrompt, type DesignContext } from "./design-prompts";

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
  it("keeps sizes in the chosen options for the layout model", () => {
    const p = layoutPrompt(ctx({ category: "signage", details: "24×36 in · Coroplast · Double-sided" }));
    expect(p).toContain("The customer's chosen options: 24×36 in · Coroplast · Double-sided.");
    expect(p).toContain("this is the front");
    expect(p).toMatch(/read from across a street/);
  });
  it("drops the background rect for apparel", () => {
    expect(layoutPrompt(ctx({ productName: "Custom T-Shirts", category: "custom-merch" }))).toMatch(/leave out the full-bleed background/);
  });
});

describe("product awareness", () => {
  it("recognises product types from category and name", () => {
    expect(productKind({ productName: "Custom Hats", category: "custom-merch" })).toBe("hat");
    expect(productKind({ productName: "Custom T-Shirts", category: "custom-merch" })).toBe("apparel");
    expect(productKind({ productName: "Business Cards", category: "print" })).toBe("card");
    expect(productKind({ productName: "Mesh Banners", category: "banners" })).toBe("banner");
    expect(productKind({ productName: "Teardrop Flags", category: "flags" })).toBe("flag");
    expect(productKind({ productName: "Retractable Banner Stands", category: "displays" })).toBe("display");
    expect(productKind({ productName: "Real Estate Rider Signs", category: "real-estate" })).toBe("sign");
    expect(productKind({ productName: "Vision Art Chart", category: "custom-art" })).toBe("art");
    expect(productKind({ productName: "Mystery", category: null })).toBeNull();
  });
  it("gives the image model the options without any sizes", () => {
    const p = artworkPrompt(ctx({ category: "signage", details: '24×36 in · 4mm Coroplast · 18" stake · Double-sided · 2 business days' }));
    expect(p).toContain("4mm Coroplast");
    expect(p).toContain("Double-sided");
    expect(p).not.toMatch(/24×36|18"/);
    expect(p).toContain("this is the front");
  });
  it("asks for a standalone graphic on garments and hats", () => {
    const p = artworkPrompt(ctx({ productName: "Custom Hats", category: "custom-merch" }));
    expect(p).toMatch(/patch or embroidery/);
    expect(p).toMatch(/plain white background/);
    expect(p).not.toMatch(/edge to edge/);
  });
  it("strips measurements in common forms", () => {
    expect(stripSizes("3.5 x 2 inches · 16pt Matte")).toBe("16pt Matte");
    expect(stripSizes('Size 18" x 24" · Gloss')).toBe("Size · Gloss");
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
    expect(text).toMatchObject({ type: "text", text: "SALE", xr: 1, sizer: 0.4, font: "Inter", color: "#18181b" });
    expect(text).not.toHaveProperty("align");
  });
  it("reads library fonts, weights, shapes and icons", () => {
    const layout = parseLayout(JSON.stringify({ elements: [
      { type: "text", text: "Howdy", font: "Rye", weight: 700 },
      { type: "text", text: "Hi", font: "Georgia, serif", bold: true, id: "x" },
      { type: "path", shape: "starburst", wr: 0.4 },
      { type: "path", d: "M0 0 L10 10" },
      { type: "icon", key: "coffee", wr: 0.1, solid: true },
      { type: "image", wr: 0.2, hr: 0.2 },
    ] }));
    expect(layout?.elements).toHaveLength(4);
    expect(layout?.elements[0]).toMatchObject({ font: "Rye", weight: 400 });
    expect(layout?.elements[1]).toMatchObject({ font: "Georgia", weight: 700 });
    expect(layout?.elements[1]).not.toHaveProperty("id");
    expect(layout?.elements[2]).toMatchObject({ type: "path", shape: "starburst" });
    expect(layout?.elements[3]).toMatchObject({ type: "icon", key: "coffee", solid: true });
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

describe("refinePrompt", () => {
  it("edits image 1, keeps the rest and never sees sizes", () => {
    const p = refinePrompt(ctx({ details: "24x36 in · Coroplast" }), "make the background darker");
    expect(p).toContain("Image 1 is a print design for a A-Frame Signs");
    expect(p).toContain('"""make the background darker"""');
    expect(p).toMatch(/Change only that/);
    expect(p).toContain('the original request was: """Grand opening sale, 20% off everything"""');
    expect(p).not.toMatch(/\d+"/);
    expect(p).not.toMatch(/24x36/);
    expect(p).toMatch(/Never draw rulers/);
  });
  it("numbers examples after the base image and skips an empty original request", () => {
    const p = refinePrompt(ctx({ request: "", exampleCount: 2 }), "use these colors");
    expect(p).toContain("Images 2–3 are examples");
    expect(p).not.toMatch(/original request/);
  });
});

describe("styledArtworkPrompt", () => {
  const sign: DesignContext = { productName: "Aluminum Sign", widthIn: 24, heightIn: 18, category: "rigid-signs", request: "add a gold border, 24x18", exampleCount: 1, hasCurrentDesign: false };
  it("uses the style, the customer's words and their logo first", () => {
    const p = styledArtworkPrompt(sign, { name: "Luxury Estate", recipe: 'An upscale aluminum sign: "Just Listed", "Desert Rose Realty".', words: ["Just Listed", "Desert Rose Realty"], artworkOnly: false, hasLogo: true });
    expect(p).toContain('Design style "Luxury Estate"');
    expect(p).toContain("Image 1 is the customer's own logo");
    expect(p).toContain("Image 2 is an example");
    expect(p).toContain('The only readable words are: "Just Listed", "Desert Rose Realty".');
    expect(p).toContain("add a gold border");
    expect(p).not.toMatch(/\d+\s*(?:"|″|in\b)|24x18/);
  });
  it("artwork-only styles have no words; apparel is a standalone graphic", () => {
    const art = styledArtworkPrompt({ ...sign, productName: "Canvas Print", category: "canvas", request: "", exampleCount: 0 }, { name: "Desert Dusk", recipe: "A desert landscape.", words: [], artworkOnly: true, hasLogo: false });
    expect(art).toMatch(/no readable words/);
    expect(art).not.toMatch(/Image 1/);
    const shirt = styledArtworkPrompt({ ...sign, productName: "Custom T-Shirts", category: "custom-merch", request: "" }, { name: "Gym Forge", recipe: 'A t-shirt graphic: "FORGED".', words: ["FORGED"], artworkOnly: false, hasLogo: false });
    expect(shirt).toMatch(/centered on a plain white background/);
  });
});
