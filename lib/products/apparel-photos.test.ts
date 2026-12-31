import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { APPAREL_PHOTO_FRAMES, photoFrame, printRectOnPhoto, styleFrontArea } from "./apparel-photos";

describe("photoFrame", () => {
  it("picks the photo family by kind and style", () => {
    expect(photoFrame("garment", "Long Sleeve Tee")).toBe(APPAREL_PHOTO_FRAMES.tee);
    expect(photoFrame("hat", "Dad Hat (Unstructured)")).toBe(APPAREL_PHOTO_FRAMES["dad-hat"]);
    expect(photoFrame("hat", "Trucker (Mesh Back)")).toBe(APPAREL_PHOTO_FRAMES.trucker);
    expect(photoFrame("hat", "Beanie")).toBe(APPAREL_PHOTO_FRAMES.beanie);
    expect(photoFrame("hat", "Flat Bill Snapback")).toBe(APPAREL_PHOTO_FRAMES["flat-bill"]);
    expect(photoFrame("hat", null)).toBe(APPAREL_PHOTO_FRAMES["flat-bill"]);
    expect(photoFrame(null, "Beanie")).toBeNull();
  });
});

describe("print area on the photo", () => {
  it("fits inside every photo at the standard sizes", () => {
    const cases: [keyof typeof APPAREL_PHOTO_FRAMES, number, number][] = [
      ["tee", 12, 14], ["flat-bill", 4, 2.25], ["dad-hat", 4, 2.25], ["trucker", 4, 2.25], ["beanie", 4.5, 2],
    ];
    for (const [k, w, h] of cases) {
      const r = printRectOnPhoto(APPAREL_PHOTO_FRAMES[k], w, h);
      expect(r.left).toBeGreaterThan(0);
      expect(r.top).toBeGreaterThan(0);
      expect(r.left + r.width).toBeLessThan(1);
      expect(r.top + r.height).toBeLessThan(1);
    }
  });
  it("beanies decorate the front cuff", () => {
    expect(styleFrontArea("hat", "Beanie")).toEqual({ w: 4.5, h: 2, label: "Front cuff" });
    expect(styleFrontArea("hat", "Flat Bill Snapback")).toBeNull();
    expect(styleFrontArea("garment", "Beanie")).toBeNull();
  });
});

describe("designer mirror", () => {
  it("public/designer.html uses the same frames", () => {
    const html = readFileSync(resolve(__dirname, "../../public/designer.html"), "utf8");
    for (const [k, f] of Object.entries(APPAREL_PHOTO_FRAMES)) {
      expect(html).toContain(`'${k}': { w: ${f.w}, h: ${f.h}, ppi: ${f.ppi}, cx: ${f.cx}, cy: ${f.cy} }`);
    }
  });
});
