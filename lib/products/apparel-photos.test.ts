import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import {
  APPAREL_PHOTO_FRAMES,
  photoFrame,
  printRectOnPhoto,
  readPrintArea,
  styleFrontArea,
  TEE_CHEST_SPOTS,
  TEE_LOCATIONS,
  teeAreaLabel,
  teeLocationCenter,
} from "./apparel-photos";

describe("photoFrame", () => {
  it("picks the photo family by kind and style", () => {
    expect(photoFrame("garment", "Long Sleeve Tee")).toBe(APPAREL_PHOTO_FRAMES["long-sleeve-tee"]);
    expect(photoFrame("garment", "Classic Cotton Tee")).toBe(APPAREL_PHOTO_FRAMES.tee);
    // Same collar, scale and print center as the tee; only the canvas is taller.
    const { h: _lh, ...longRest } = APPAREL_PHOTO_FRAMES["long-sleeve-tee"];
    const { h: _th, ...teeRest } = APPAREL_PHOTO_FRAMES.tee;
    expect(longRest).toEqual(teeRest);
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

describe("tee print locations", () => {
  const front = (w: number, h: number, spot?: string) => ({ location: "front", w, h, spot });
  it("bigger front and back prints grow down from the same top edge", () => {
    expect(teeLocationCenter(front(12, 14))).toEqual({ x: 0, y: 0 });
    expect(teeLocationCenter(front(14, 16))).toEqual({ x: 0, y: 1 });
    expect(teeLocationCenter(front(16, 20))).toEqual({ x: 0, y: 3 });
    expect(teeLocationCenter({ location: "back", w: 12, h: 14 })).toEqual({ x: 0, y: -1 });
  });
  it("chest logos sit on the chest (the wearer's left is the photo's right)", () => {
    expect(teeLocationCenter(front(4, 4, "left-chest"))).toEqual({ x: 4, y: -4.5 });
    expect(teeLocationCenter(front(4, 4, "right-chest"))).toEqual({ x: -4, y: -4.5 });
    expect(teeAreaLabel(front(4, 4, "left-chest"))).toBe("Left chest");
    expect(teeAreaLabel({ location: "back-top" })).toBe("Back top");
  });
  it("front zone 2 follows the front print down, and never reaches the bottom print", () => {
    const zone = { location: "front-zone-2", w: 10, h: 4 };
    const bottom = teeLocationCenter({ location: "front-bottom", w: 12, h: 4 });
    expect(teeLocationCenter(zone)).toEqual({ x: 0, y: 10.5 }); // under a standard 12×14
    expect(teeLocationCenter(zone, front(4, 4, "left-chest"))).toEqual({ x: 0, y: 1 });
    for (const f of [front(12, 14), front(14, 16), front(16, 20), front(4, 4, "left-chest")]) {
      const z = teeLocationCenter(zone, f);
      const fc = teeLocationCenter(f);
      expect(z.y - 2).toBeGreaterThan(fc.y + f.h / 2);
      expect(z.y + 2).toBeLessThan(bottom.y - 2);
    }
  });
  it("front locations land on the tee photo", () => {
    const tee = APPAREL_PHOTO_FRAMES.tee;
    const cases = [front(12, 14), front(14, 16), front(16, 20), front(4, 4, "left-chest"), front(4, 4, "right-chest"), { location: "front-bottom", w: 12, h: 4 }, { location: "left-sleeve", w: 3.5, h: 3.5 }, { location: "right-sleeve", w: 3.5, h: 3.5 }];
    for (const a of cases) {
      const c = teeLocationCenter(a);
      const r = printRectOnPhoto(tee, a.w, a.h, c.x, c.y);
      expect(r.left).toBeGreaterThan(0);
      expect(r.top).toBeGreaterThan(0);
      expect(r.left + r.width).toBeLessThan(1);
      expect(r.top + r.height).toBeLessThan(1);
    }
  });
  it("reads print areas from add-ons", () => {
    expect(readPrintArea({ location: "back", w: 12, h: 14 })).toEqual({ location: "back", w: 12, h: 14, spot: null });
    expect(readPrintArea({ location: "back", w: 0, h: 14 })).toBeNull();
    expect(readPrintArea(null)).toBeNull();
  });
});

describe("designer mirror", () => {
  const html = readFileSync(resolve(__dirname, "../../public/designer.html"), "utf8");
  it("public/designer.html uses the same frames", () => {
    for (const [k, f] of Object.entries(APPAREL_PHOTO_FRAMES)) {
      expect(html).toContain(`'${k}': { w: ${f.w}, h: ${f.h}, ppi: ${f.ppi}, cx: ${f.cx}, cy: ${f.cy} }`);
    }
  });
  it("public/designer.html places tee print locations the same way", () => {
    for (const [k, l] of Object.entries(TEE_LOCATIONS)) {
      expect(html).toContain(`'${k}': { label: '${l.label}', view: '${l.view}', x: ${l.x}, y: ${l.y}${l.align ? `, align: '${l.align}'` : ""} }`);
    }
    for (const [k, p] of Object.entries(TEE_CHEST_SPOTS)) expect(html).toContain(`'${k}': { x: ${p.x}, y: ${p.y} }`);
  });
});
