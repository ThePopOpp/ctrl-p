import { describe, expect, it } from "vitest";

import {
  HOME_DESIGN_KEY,
  boardDesign,
  boardSummary,
  builderCartItem,
  burstPath,
  clipToBox,
  homeHandoff,
  mapPath,
  readHomeHandoff,
  teeDesign,
  teeSizeSplit,
  teeSummary,
  withHomeFlag,
  type HomeTextElement,
} from "@/components/home-v2/builder-design";
import { BOARD_COLORS, GRAPHICS, LAYOUTS, teeInk } from "@/components/home-v2/builder-geometry";
import { cartLineId } from "@/components/shop/configurator/options";

const ink = teeInk({ name: "Black", hex: "#141414" });
const texts = (els: { type: string }[]) => els.filter((e): e is HomeTextElement => e.type === "text");

describe("mapPath", () => {
  it("maps absolute points and scales relative steps and arc radii", () => {
    const d = mapPath("M10 20L30 40h5v-5a2 4 0 1 0 6 0Z", (x) => x * 2 + 1, (y) => y * 3, 2, 3);
    expect(d).toBe("M21 60L61 120h10v-15a4 12 0 1 0 12 0Z");
  });
  it("keeps implicit repeats and quadratic curves", () => {
    expect(mapPath("M0 0 10 10Q5 5 0 10", (x) => x / 10, (y) => y / 10, 0.1, 0.1)).toBe("M0 0 1 1Q0.5 0.5 0 1");
  });
});

describe("clipToBox / burstPath", () => {
  it("clips a triangle that leaves the box", () => {
    const pts = clipToBox([[50, 50], [150, 50], [50, 150]]);
    for (const [x, y] of pts) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(100);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(100);
    }
    expect(pts.length).toBeGreaterThanOrEqual(3);
  });
  it("keeps every Burst ray inside the face", () => {
    const nums = (burstPath().match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
    expect(nums.length).toBeGreaterThan(20);
    expect(Math.min(...nums)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...nums)).toBeLessThanOrEqual(100);
  });
});

describe("teeDesign", () => {
  it("builds layers for every graphic, in the 12 × 14 print area", () => {
    for (const g of GRAPHICS) {
      const d = teeDesign(g, "Desert Crew", ink);
      expect(d.ar).toBeCloseTo(300 / 350, 5);
      expect(d.elements.length).toBeGreaterThanOrEqual(3);
      const message = texts(d.elements).find((t) => t.name === "Message")!;
      expect(message.text.replace(/\n/g, " ")).toBe("Desert Crew");
      for (const e of d.elements) {
        expect(e.xr).toBeGreaterThan(0);
        expect(e.xr).toBeLessThan(1);
        expect(e.yr).toBeGreaterThan(-0.1);
        expect(e.yr).toBeLessThan(1.1);
      }
    }
  });
  it("sets the lettering in the homepage fonts and print colors", () => {
    const varsity = teeDesign("Varsity", "Desert Crew", ink);
    const msg = texts(varsity.elements).find((t) => t.name === "Message")!;
    expect(msg).toMatchObject({ font: "Alfa Slab One", arch: "over", uppercase: true, color: ink.fg });
    expect(msg.archW).toBeGreaterThan(0);
    expect(varsity.elements[0]).toMatchObject({ type: "path", color: ink.acc, evenodd: true });
    expect(texts(teeDesign("Sunset", "Desert Crew", ink).elements)[0].font).toBe("Anton");
    const script = texts(teeDesign("Script", "Desert Crew", ink).elements)[0];
    expect(script).toMatchObject({ font: "Pacifico", rot: -7 });
    expect(script.uppercase).toBeUndefined();
  });
  it("puts the Badge message on the ring and the details on the lower arc", () => {
    const badge = texts(teeDesign("Badge", "Desert Crew", ink).elements);
    expect(badge.find((t) => t.name === "Message")).toMatchObject({ arch: "over", color: ink.accFg });
    expect(badge.find((t) => t.name === "Details")).toMatchObject({ arch: "under", font: "Inter", weight: 700 });
  });
  it("leaves the message out when there is none", () => {
    expect(texts(teeDesign("Varsity", "  ", ink).elements).some((t) => t.name === "Message")).toBe(false);
    expect(texts(teeDesign("Block", "", ink).elements).some((t) => t.name === "Message")).toBe(false);
  });
  it("breaks a long Block message over lines, keeping the typed case", () => {
    const block = texts(teeDesign("Block", "Desert Crew Summer Camp", ink).elements).find((t) => t.name === "Message")!;
    expect(block.text).toContain("\n");
    expect(block.text.replace(/\n/g, " ")).toBe("Desert Crew Summer Camp");
  });
});

describe("boardDesign", () => {
  it("builds a full-bleed face, the layout shape, the headline and the details", () => {
    for (const l of LAYOUTS) {
      const d = boardDesign(l, "Grand Opening", BOARD_COLORS[3], 24, 18);
      expect(d.ar).toBeCloseTo(24 / 18, 5);
      expect(d.bg).toBe(BOARD_COLORS[3].bg);
      expect(d.elements[0]).toMatchObject({ type: "rect", wr: 1, hr: 1, bleed: true, color: BOARD_COLORS[3].bg });
      const head = texts(d.elements).find((t) => t.name === "Message")!;
      expect(head).toMatchObject({ font: "Inter", weight: 800, color: BOARD_COLORS[3].fg });
      expect(head.text.replace(/\n/g, " ")).toBe("Grand Opening");
      expect(texts(d.elements).find((t) => t.name === "Details")).toBeTruthy();
    }
  });
  it("sets the Split layout left and the Bar details on the accent", () => {
    const split = texts(boardDesign("Split", "Grand Opening", BOARD_COLORS[0], 24, 18).elements);
    expect(split[0]).toMatchObject({ align: "left", xr: 0.35 });
    const bar = texts(boardDesign("Bar", "Grand Opening", BOARD_COLORS[0], 72, 36).elements).find((t) => t.name === "Details")!;
    expect(bar.color).toBe(BOARD_COLORS[0].accFg);
  });
});

describe("hand-off", () => {
  const design = teeDesign("Varsity", "Desert Crew", ink);
  it("round-trips through JSON and checks product and age", () => {
    const raw = JSON.stringify(homeHandoff("custom-t-shirts", "T-shirt design", design, 1000));
    expect(readHomeHandoff(raw, "custom-t-shirts", 2000)?.elements).toEqual(design.elements);
    expect(readHomeHandoff(raw, "CUSTOM-T-SHIRTS", 2000)).not.toBeNull();
    expect(readHomeHandoff(raw, "yard-signs", 2000)).toBeNull();
    expect(readHomeHandoff(raw, "custom-t-shirts", 1000 + 7 * 3600e3)).toBeNull();
    expect(readHomeHandoff("{bad", "custom-t-shirts", 2000)).toBeNull();
    expect(readHomeHandoff(null, "custom-t-shirts", 2000)).toBeNull();
  });
  it("adds the from=home flag to the designer link", () => {
    expect(withHomeFlag("/designer.html?product=yard-signs")).toBe("/designer.html?product=yard-signs&from=home");
    expect(HOME_DESIGN_KEY).toBe("ctrlp_home_design");
  });
});

describe("teeSizeSplit", () => {
  it("puts the quantity in the band's middle size for the designer", () => {
    expect(teeSizeSplit(["S – XL", "2XL", "3XL – 4XL"], "S – XL", 12)).toEqual({ M: 12 });
    expect(teeSizeSplit(["S – XL", "2XL"], "2XL", 5)).toEqual({ "2XL": 5 });
    expect(teeSizeSplit(["S – XL", "3XL – 5XL"], "3XL – 5XL", 3)).toEqual({ "4XL": 3 });
    expect(teeSizeSplit(["24 x 18"], "24 x 18", 3)).toBeNull();
  });
});

describe("cart line", () => {
  const product = { id: "ea8fd8d1-cf18-4c7b-b498-fdab394a84d3", name: "Custom T-Shirts", sku: "TEE" };
  const config = { qty: 12, stock: "Classic Cotton Tee", colorspec: "DTG", size: "S – XL", color: "Black" };
  it("carries the quoted config, a unit price and the design summary", () => {
    const summary = teeSummary("Varsity", "Desert Crew", "Black", "S to XL");
    const item = builderCartItem({ product, config, total: 250.2, summary, image: "data:image/jpeg;base64,xx" });
    expect(item).toMatchObject({ product_id: product.id, sku: "TEE", quantity: 12, unit_price: 20.85, config, summary, artwork_mode: "design", image: "data:image/jpeg;base64,xx" });
    expect(item.line_id).toBe(cartLineId(product.id, config, summary, false));
    expect(item.lock_quantity).toBeUndefined();
  });
  it("gives a different design its own line", () => {
    const a = builderCartItem({ product, config, total: 100, summary: teeSummary("Varsity", "A", "Black", null), image: null });
    const b = builderCartItem({ product, config, total: 100, summary: teeSummary("Badge", "A", "Black", null), image: null });
    expect(a.line_id).not.toBe(b.line_id);
  });
  it("summarises what to print", () => {
    expect(teeSummary("Varsity", "Desert Crew", "Black", "S to XL")).toBe("Varsity print, “DESERT CREW” · Black · S to XL (size split confirmed with your proof)");
    expect(teeSummary("Script", "Desert Crew", "Navy", null)).toBe("Script print, “Desert Crew” · Navy");
    expect(boardSummary("24 × 18 in", "Bar", "White", "Grand Opening")).toBe("24 × 18 in · Bar layout, White · “Grand Opening”");
    expect(boardSummary("6 × 3 ft", "Bold", "Red", " ")).toBe("6 × 3 ft · Bold layout, Red · no message");
  });
});
