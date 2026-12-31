import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { designPreviewSvg, fontFallback, nearestFontWeight, previewFontUrls, textWeight, type PreviewDesign } from "./design-preview";

const load = (kind: string) => JSON.parse(readFileSync(join(process.cwd(), "public/designer/library", `${kind}.json`), "utf8")) as { designs: PreviewDesign[] };

describe("designPreviewSvg", () => {
  it("draws every element type at the design's shape", () => {
    const svg = designPreviewSvg({
      name: "Test <&> card",
      ar: 2,
      bg: "#112233",
      elements: [
        { type: "text", text: "Hello\nWorld", font: "Bebas Neue", sizer: 0.1, color: "#fff" },
        { type: "text", text: "Arched", arch: "over", bend: 1.5 },
        { type: "rect", wr: 0.5, hr: 0.2, rx: 0.02, color: "#f00", stroke: "#000", sw: 0.01 },
        { type: "rule", wr: 0.4, thick: 2 },
        { type: "ellipse", wr: 0.2 },
        { type: "path", shape: "star", wr: 0.2 },
        { type: "icon", key: "phone", wr: 0.1, solid: false },
      ],
    });
    expect(svg).toMatch(/^<svg viewBox="0 0 300 150"/);
    expect(svg).toContain('aria-label="Test &lt;&amp;&gt; card"');
    expect(svg).toContain('<rect width="300" height="150" fill="#112233"/>');
    expect(svg.match(/<tspan/g)).toHaveLength(2);
    expect(svg).toContain('<textPath href="#pv-1"');
    expect(svg).toContain("<ellipse");
    expect(svg).toContain('stroke-width="2.2"');
    expect(svg).toContain("font-family:'Bebas Neue',sans-serif");
  });

  it("escapes text and skips unknown shapes and icons", () => {
    const svg = designPreviewSvg({ name: "x", ar: 1, elements: [{ type: "text", text: '<script>alert("x")</script>' }, { type: "path", shape: "nope" }, { type: "icon", key: "nope" }] });
    expect(svg).not.toContain("<script>");
    expect(svg).toContain("&lt;script&gt;");
    expect(svg).not.toContain("<path");
  });

  it("keeps textPath ids unique with a prefix", () => {
    const d: PreviewDesign = { name: "x", ar: 1, elements: [{ type: "text", text: "a", arch: "under" }] };
    expect(designPreviewSvg(d, "t-one")).toContain('id="t-one-1"');
    expect(designPreviewSvg(d, "t-two")).toContain('id="t-two-1"');
  });

  it("renders every library design", () => {
    for (const kind of ["templates", "styles"]) {
      for (const d of load(kind).designs) {
        const svg = designPreviewSvg(d, d.id ?? "x");
        expect(svg, d.id).toMatch(/^<svg [^>]+>[\s\S]*<\/svg>$/);
        expect(svg, d.id).not.toContain("NaN");
        expect(svg, d.id).not.toContain("undefined");
      }
    }
  });
});

describe("fonts", () => {
  it("picks weights the family has and a generic fallback by group", () => {
    expect(nearestFontWeight("Bebas Neue", 700)).toBe(400);
    expect(textWeight({ type: "text", font: "Inter", bold: true })).toBe(700);
    expect(fontFallback("Pacifico")).toBe("cursive");
    expect(fontFallback("Playfair Display")).toBe("serif");
    expect(fontFallback("Inter")).toBe("sans-serif");
  });

  it("builds Google Fonts URLs with only shipped weights and the used characters", () => {
    const urls = previewFontUrls([
      { name: "a", ar: 1, elements: [{ type: "text", text: "Hi", font: "Bebas Neue" }, { type: "text", text: "yo", font: "Inter", bold: true }, { type: "text", text: "z", font: "Arial" }] },
    ]);
    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain("family=Bebas+Neue&");
    expect(urls[0]).toContain("family=Inter:wght@700");
    expect(urls[0]).not.toContain("Arial");
    expect(urls[0]).toContain("display=swap");
    expect(decodeURIComponent(urls[0].split("text=")[1].split("&")[0])).toBe("HIOYioy");
  });
});
