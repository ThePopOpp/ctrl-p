import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { LAYERED_MOCKUPS, layeredMockup } from "./layered-mockups";

describe("layeredMockup", () => {
  it("reads a known key from the product attributes", () => {
    expect(layeredMockup({ layered_mockup: "aop-tee", garment_colors: [] })).toBe("aop-tee");
  });
  it("ignores unknown keys and bad input", () => {
    expect(layeredMockup({ layered_mockup: "hoodie" })).toBeNull();
    expect(layeredMockup({ layered_mockup: "__proto__" })).toBeNull();
    expect(layeredMockup({ layered_mockup: 3 })).toBeNull();
    expect(layeredMockup(null)).toBeNull();
    expect(layeredMockup(["aop-tee"])).toBeNull();
  });
  it("keeps the print area's proportions those of the shirt on the mockup", () => {
    const m = LAYERED_MOCKUPS["aop-tee"];
    const shirt = (m.shirt.x1 - m.shirt.x0) / (m.shirt.y1 - m.shirt.y0);
    expect(m.printArea.width / m.printArea.height).toBeCloseTo(shirt, 2);
  });
  it("matches the designer's frame and shirt box", () => {
    const html = readFileSync("public/designer.html", "utf8");
    const m = LAYERED_MOCKUPS["aop-tee"];
    expect(html).toContain(`w: ${m.frame.w}, h: ${m.frame.h},\n    shirt: { x0: ${m.shirt.x0}, y0: ${m.shirt.y0}, x1: ${m.shirt.x1}, y1: ${m.shirt.y1} },`);
  });
});
