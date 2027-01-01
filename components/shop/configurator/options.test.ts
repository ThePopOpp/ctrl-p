import { describe, expect, it } from "vitest";

import { quoteProductPrice, type PriceAddon, type RetailLine, type RetailMatrix } from "@/lib/pricing/product-price";

import {
  designerLink,
  activeLine,
  addonGroups,
  addonIndex,
  addonKeysForPricing,
  chosenPrintAreas,
  printLocationsText,
  splitLocationGroups,
  addonPriceLabel,
  apparelKind,
  artworkSides,
  cartLineId,
  customBounds,
  defaultAddon,
  isAcceptedArtwork,
  isDoubleSided,
  isPreviewable,
  NONE_KEY,
  parseSizeInches,
  pickTurnaround,
  pricePerUnit,
  specLabels,
  wantsBackArtwork,
  printGuides,
  quantityRows,
  selectedAddons,
  shippingChoices,
  specOptions,
  turnaroundOptions,
  printArea,
  readPrintAreas,
  readPrintConstraints,
  configuratorSteps,
  resumeStep,
  frontPrintArea,
  fullPrintMethod,
  groupSide,
  isFullPrint,
  pickAddon,
  printZone,
  printZones,
  resolveZoneConflicts,
  TEE_BODY_BOX,
  visionChartLink,
  visionChartPrefill,
  zoneConflicts,
  zoneLabel,
  zoneOptionName,
  zoneRect,
  zoneSide,
  zoneSizeText,
  methodChoices,
  methodMinimum,
  printMethodInfo,
  topUpSizes,
} from "./options";

const line = (over: Partial<RetailLine>): RetailLine => ({
  id: "l1",
  method: "fixed",
  stock: "3oz Polyester",
  colorspec: "4/0 (4 color front)",
  other_specs: null,
  size_label: '24" x 81" (8 ft) · Black Sleeve',
  width_min: null,
  width_max: null,
  height_min: null,
  height_max: null,
  size_step: null,
  qty_from: 1,
  qty_to: null,
  rate_sq_in: null,
  price_each: 98.99,
  run_qty: null,
  run_total: null,
  max_qty: null,
  turnaround: [
    { key: "next", label: "Next Business Day", surcharge_pct: 0, max_qty: 5 },
    { key: "four", label: "4 Business Days", surcharge_pct: 0, max_qty: 25 },
  ],
  addons: [
    { key: "hw-none", group: "Hardware", label: "None (Pole Not Included)", price: 0, unit: "each" },
    { key: "hw-cross", group: "Hardware", label: "Indoor - Cross Base", price: 84, unit: "each" },
    { key: "thread-white", group: "Thread Color", label: "White Thread", price: 0, unit: "each" },
    { key: "thread-black", group: "Thread Color", label: "Black Thread", price: 0, unit: "each" },
  ],
  ...over,
});

const matrix = (lines: RetailLine[], method: RetailMatrix["method"] = "fixed"): RetailMatrix => ({
  product_id: "p1",
  method,
  rounding_rule: "charm_99",
  base_price: 0,
  sale: null,
  lines,
  stocks: [...new Set(lines.map((l) => l.stock).filter((s): s is string => !!s))],
  colorspecs: [...new Set(lines.map((l) => l.colorspec).filter((s): s is string => !!s))],
  sizes: [...new Set(lines.map((l) => l.size_label).filter((s): s is string => !!s))],
});

// Flags: 4/4 only comes with a sleeve.
const flags = matrix([
  line({ id: "a" }),
  line({ id: "b", size_label: '24" x 81" (8 ft) · No Sleeve', price_each: 72.99 }),
  line({ id: "c", colorspec: "4/4 (4 color both sides)", price_each: 112.99 }),
]);

describe("specOptions (Size → Stock → Color Spec)", () => {
  it("lists every size and only the color specs made in the chosen size", () => {
    const o = specOptions(flags, { size: '24" x 81" (8 ft) · No Sleeve' });
    expect(o.sizes).toHaveLength(2);
    expect(o.colorspecs).toEqual(["4/0 (4 color front)"]);
    expect(o.lines.map((l) => l.id)).toEqual(["b"]);
  });

  it("offers both color specs for the sleeved size", () => {
    const o = specOptions(flags, { size: '24" x 81" (8 ft) · Black Sleeve' });
    expect(o.colorspecs).toEqual(["4/0 (4 color front)", "4/4 (4 color both sides)"]);
  });

  it("falls back to a valid color spec when the size change invalidates it", () => {
    const o = specOptions(flags, { size: '24" x 81" (8 ft) · No Sleeve', colorspec: "4/4 (4 color both sides)" });
    expect(o.resolved.colorspec).toBe("4/0 (4 color front)");
  });

  it("filters stocks by size", () => {
    const m = matrix([line({ id: "x", stock: "A", size_label: "S1" }), line({ id: "y", stock: "B", size_label: "S2" })]);
    expect(specOptions(m, { size: "S2" }).stocks).toEqual(["B"]);
    expect(specOptions(m, { size: "S2", stock: "A" }).resolved.stock).toBe("B");
  });

  it("has no size list for custom-size products", () => {
    const m = matrix([line({ method: "sq_in", size_label: null, width_min: 12, width_max: 192, height_min: 12, height_max: 1800 })], "sq_in");
    const o = specOptions(m, {});
    expect(o.sizes).toEqual([]);
    expect(customBounds(o.lines)).toEqual({ wmin: 12, wmax: 192, hmin: 12, hmax: 1800, step: 1 });
  });
});

describe("activeLine", () => {
  it("picks the quantity tier for fixed sizes", () => {
    const ls = [line({ id: "t1", qty_from: 1, qty_to: 5 }), line({ id: "t2", qty_from: 6, qty_to: null })];
    expect(activeLine("fixed", ls, 10)?.id).toBe("t2");
  });
  it("picks the run for run_size", () => {
    const ls = [line({ id: "r10", method: "run_size", run_qty: 10 }), line({ id: "r25", method: "run_size", run_qty: 25 })];
    expect(activeLine("run_size", ls, 25)?.id).toBe("r25");
  });
});

describe("addon groups", () => {
  it("preselects the first $0 option", () => {
    const groups = addonGroups(flags.lines[0]);
    expect(groups.map((g) => defaultAddon(g).key)).toEqual(["hw-none", "thread-white"]);
  });

  it("adds a None choice to groups without a free option and never prices it", () => {
    const groups = addonGroups(line({ addons: [{ key: "rope", group: "Rope", label: "Sewn Rope", price: 3.65, unit: "sq_ft" }] }));
    expect(groups[0].options[0].key).toBe(NONE_KEY);
    const chosen = selectedAddons(groups, {});
    expect(addonKeysForPricing(chosen)).toEqual([]);
    expect(addonKeysForPricing(selectedAddons(groups, { Rope: "rope" }))).toEqual(["rope"]);
  });

  it("leaves 'None …' labels out of pricing but keeps real $0 choices", () => {
    const chosen = selectedAddons(addonGroups(flags.lines[0]), { "Thread Color": "thread-black" });
    expect(addonKeysForPricing(chosen)).toEqual(["thread-black"]);
  });

  it("formats prices with their unit", () => {
    expect(addonPriceLabel({ price: 84, unit: "each" })).toBe("+$84.00 ea");
    expect(addonPriceLabel({ price: 3.65, unit: "sq_ft" })).toBe("+$3.65/sq ft");
    expect(addonPriceLabel({ price: 5, unit: "order" })).toBe("+$5.00");
    expect(addonPriceLabel({ price: 0, unit: "each" })).toBe("");
  });
});

describe("turnaround", () => {
  it("respects max_qty and defaults to the first without a surcharge", () => {
    expect(turnaroundOptions(flags.lines[0], 10).map((t) => t.key)).toEqual(["four"]);
    const opts = [
      { key: "rush", label: "Next Day Express", surcharge_pct: 50 },
      { key: "std", label: "4 Business Days", surcharge_pct: 0 },
    ];
    expect(pickTurnaround(opts, null)?.key).toBe("std");
    expect(pickTurnaround(opts, "rush")?.key).toBe("rush");
  });
});

describe("quantity table & price per unit", () => {
  it("quotes the current quantity and the tier breakpoints", () => {
    const m = matrix([line({ id: "t1", qty_from: 1, qty_to: 5, price_each: 10 }), line({ id: "t2", qty_from: 6, qty_to: null, price_each: 8 })]);
    const rows = quantityRows(m, { qty: 3, size: '24" x 81" (8 ft) · Black Sleeve' }, m.lines);
    expect(rows).toEqual([
      { qty: 1, unit: 10, total: 10, current: false },
      { qty: 3, unit: 10, total: 30, current: true },
      { qty: 6, unit: 8, total: 48, current: false },
    ]);
  });

  it("divides totals to the cent", () => {
    expect(pricePerUnit(100, 3)).toBe(33.33);
    expect(pricePerUnit(10, 0)).toBe(0);
  });
});

describe("sides", () => {
  it("detects double-sided color specs", () => {
    expect(isDoubleSided("4/0 (4 color front)")).toBe(false);
    expect(isDoubleSided("4/4 (4 color both sides)")).toBe(true);
    expect(isDoubleSided("4/1")).toBe(true);
    expect(isDoubleSided("1/0")).toBe(false);
    expect(isDoubleSided("Double-Sided")).toBe(true);
    expect(isDoubleSided("Single-Sided")).toBe(false);
    expect(isDoubleSided(null)).toBe(false);
  });
  it("gives one upload slot for single-sided and two for double-sided", () => {
    expect(artworkSides("4/0")).toEqual(["front"]);
    expect(artworkSides("4/4")).toEqual(["front", "back"]);
  });
});

describe("artwork helpers", () => {
  it("parses size labels", () => {
    expect(parseSizeInches('24" x 81" (8 ft) · Black Sleeve')).toEqual({ w: 24, h: 81 });
    expect(parseSizeInches('24"x18"')).toEqual({ w: 24, h: 18 });
    expect(parseSizeInches("3.5 x 2")).toEqual({ w: 3.5, h: 2 });
    expect(parseSizeInches("Large")).toBeNull();
  });
  it("uses larger guides for large format", () => {
    expect(printGuides(24, 81)).toEqual({ bleed: 0.5, safe: 1 });
    expect(printGuides(3.5, 2)).toEqual({ bleed: 0.125, safe: 0.125 });
  });
  it("previews only browser images and accepts print formats", () => {
    expect(isPreviewable({ name: "a.PNG" })).toBe(true);
    expect(isPreviewable({ name: "a.tif", type: "image/tiff" })).toBe(false);
    expect(isPreviewable({ name: "a.pdf", type: "application/pdf" })).toBe(false);
    expect(isAcceptedArtwork("flag.ai")).toBe(true);
    expect(isAcceptedArtwork("flag.tiff")).toBe(true);
    expect(isAcceptedArtwork("flag.docx")).toBe(false);
  });
});

describe("shipping choices", () => {
  it("only ships free at $75+ and never invents a carrier rate", () => {
    expect(shippingChoices(50).find((c) => c.value === "ship")?.price).toBeNull();
    expect(shippingChoices(75).find((c) => c.value === "ship")?.price).toBe(0);
    expect(shippingChoices(10).find((c) => c.value === "pickup")?.price).toBe(0);
  });
});

describe("cartLineId", () => {
  it("merges quantities of the same options but not of locked packs", () => {
    const a = cartLineId("p", { qty: 1, size: "S" }, "x", false);
    expect(cartLineId("p", { qty: 5, size: "S" }, "x", false)).toBe(a);
    expect(cartLineId("p", { qty: 5, size: "S" }, "x", true)).not.toBe(cartLineId("p", { qty: 10, size: "S" }, "x", true));
  });
  it("separates different artwork", () => {
    expect(cartLineId("p", { qty: 1 }, "x", false, ["f1"])).not.toBe(cartLineId("p", { qty: 1 }, "x", false, ["f2"]));
  });
});

describe("apparel labels and artwork", () => {
  it("keeps sign labels for sign products", () => {
    expect(specLabels("signs", "Yard Signs")).toEqual({ size: "Size", stock: "Stock", colorspec: "Color Spec", options: "Finishing Options" });
  });
  it("names garment and print method for shirts, style and decoration for hats", () => {
    expect(specLabels("custom-merch", "Custom T-Shirts")).toMatchObject({ stock: "Garment", colorspec: "Print Method", options: "Extras" });
    expect(specLabels("custom-merch", "Custom Hats")).toMatchObject({ stock: "Hat Style", colorspec: "Decoration" });
  });
  it("asks for back artwork only when a paid back option is chosen on apparel", () => {
    const back = { key: "back-print-x", group: "Back Print", label: "Full color back print", price: 9 };
    const none = { key: NONE_KEY, group: "Back Print", label: "None", price: 0 };
    expect(wantsBackArtwork("custom-merch", [back])).toBe(true);
    expect(wantsBackArtwork("custom-merch", [none])).toBe(false);
    expect(wantsBackArtwork("signs", [back])).toBe(false);
  });
});

describe("apparel print areas", () => {
  it("tells hats from garments", () => {
    expect(apparelKind("custom-merch", "Custom Hats")).toBe("hat");
    expect(apparelKind("custom-merch", "Custom T-Shirts")).toBe("garment");
    expect(apparelKind("custom-merch", "25oz Tundra Bike Bottle")).toBeNull();
    expect(apparelKind("signage", "Yard Signs")).toBeNull();
  });

  it("reads designer surfaces and constraints", () => {
    const areas = readPrintAreas([{ key: "front", label: "Front", width: 12, height: 14, unit: "in" }, { key: "x", width: 0, height: 3 }, "junk"]);
    expect(areas).toEqual([{ key: "front", label: "Front", width: 12, height: 14 }]);
    expect(readPrintAreas(null)).toEqual([]);
    expect(readPrintConstraints({ bleed_in: 0, safe_in: 0.25, min_dpi: 150 })).toEqual({ bleed: 0, safe: 0.25 });
    expect(readPrintConstraints({ safe_in: 0.25 })).toBeNull();
  });

  it("picks the side's area, the apparel back default, or nothing", () => {
    const tee = readPrintAreas([{ key: "front", width: 12, height: 14 }]);
    expect(printArea(tee, "front", "garment")).toEqual({ w: 12, h: 14 });
    expect(printArea(tee, "back", "garment")).toEqual({ w: 12, h: 14 });
    expect(printArea([{ key: "front", width: 4, height: 2.25 }], "back", "hat")).toEqual({ w: 4, h: 1.75 });
    expect(printArea([], "front", null)).toBeNull();
    expect(printArea([], "back", null)).toBeNull();
  });
});

describe("designerLink", () => {
  it("carries the product page selection to the designer", () => {
    const href = designerLink("yard-signs", { qty: 10, stock: "4mm White Coroplast", colorspec: "4/4 (4 color both sides)", width: 30, height: 20, addons: ["h-stakes-yes"], turnaround: null, color: "Black" }, true);
    const url = new URL(href, "https://x.test");
    expect(url.pathname).toBe("/designer.html");
    expect(url.searchParams.get("product")).toBe("yard-signs");
    expect(url.searchParams.get("sides")).toBe("2");
    expect(JSON.parse(url.searchParams.get("config")!)).toEqual({ qty: 10, stock: "4mm White Coroplast", colorspec: "4/4 (4 color both sides)", width: 30, height: 20, addons: ["h-stakes-yes"], color: "Black" });
  });

  it("leaves config off for products without a price matrix", () => {
    expect(designerLink("business-cards", null)).toBe("/designer.html?product=business-cards");
  });
});

describe("print locations (tee add-ons with print areas)", () => {
  const loc = (group: string, label: string, price: number, location: string, w: number, h: number, extra: Partial<PriceAddon> = {}): PriceAddon =>
    ({ key: `${group}-${label}`.toLowerCase().replace(/[^a-z0-9]+/g, "-"), group, label, price, unit: "each", area: { location, w, h }, ...extra });
  const dtg = [
    loc("Front Print", "Standard", 0, "front", 12, 14),
    loc("Front Print", "Oversize", 4, "front", 14, 16),
    loc("Front Print", "Left chest", 0, "front", 4, 4, { area: { location: "front", w: 4, h: 4, spot: "left-chest" } }),
    loc("Front Bottom", "Bottom", 5, "front-bottom", 12, 4),
    loc("Left Sleeve", "Full color", 5, "left-sleeve", 3.5, 3.5, { key: "left-sleeve" }),
    loc("Back Print", "Full color back print", 9, "back", 12, 14),
    { key: "neck", group: "Neck Label", label: "Printed inside neck label", price: 2.5, unit: "each" as const },
    { key: "pack-bulk", group: "Packaging", label: "Bulk packed", price: 0, unit: "each" as const },
    { key: "sleeve-print-one-sleeve", group: "Sleeve Print", label: "One sleeve", price: 5, unit: "each" as const, hidden: true },
  ];
  const tee = line({ id: "dtg", stock: "Tee", colorspec: "DTG", size_label: "S – XL", price_each: 24.99, turnaround: [], addons: dtg });
  const screen = line({
    id: "scr", stock: "Tee", colorspec: "Screen", size_label: "S – XL", price_each: 13.99, turnaround: [],
    addons: [loc("Front Print", "Standard", 0, "front", 12, 14), loc("Back Print", "1-color back print", 3.5, "back", 12, 14)],
  });

  it("offers each location as its own group, and hides retired options", () => {
    const groups = addonGroups(tee);
    expect(groups.map((g) => g.group)).toEqual(["Front Print", "Front Bottom", "Left Sleeve", "Back Print", "Neck Label", "Packaging"]);
    const { locations, extras } = splitLocationGroups(groups);
    expect(locations.map((l) => l.group.group)).toEqual(["Front Print", "Front Bottom", "Left Sleeve", "Back Print"]);
    expect(extras.map((l) => [l.group.group, l.index])).toEqual([["Neck Label", 4], ["Packaging", 5]]);
    // The front has free sizes (Standard is the default); the others start at None.
    expect(selectedAddons(groups, {}).map((a) => a.label)).toEqual(["Standard", "None", "None", "None", "None", "Bulk packed"]);
  });

  it("several locations at once raise the price per shirt", () => {
    const groups = addonGroups(tee);
    const chosen = selectedAddons(groups, { "Front Print": "front-print-oversize", "Left Sleeve": "left-sleeve", "Back Print": "back-print-full-color-back-print" });
    const keys = addonKeysForPricing(chosen);
    const m = matrix([tee]);
    const base = quoteProductPrice(m, { qty: 2, addons: addonKeysForPricing(selectedAddons(groups, {})) });
    const q = quoteProductPrice(m, { qty: 2, addons: keys });
    expect(base.ok && q.ok).toBe(true);
    if (base.ok && q.ok) {
      expect(base.unit).toBe(24.99);
      expect(q.unit).toBe(42.99); // 24.99 + 4 oversize + 5 sleeve + 9 back
    }
    expect(printLocationsText(chosen, (a) => a.location)).toBe("front 14×16 in, left-sleeve 3.5×3.5 in, back 12×14 in");
    expect(chosenPrintAreas(chosen)).toHaveLength(3);
    // A retired option still prices (carts made before it was retired).
    const old = quoteProductPrice(m, { qty: 1, addons: ["sleeve-print-one-sleeve"] });
    expect(old.ok && old.total).toBe(29.99);
  });

  it("keeps a location chosen when the print method changes its key", () => {
    const known = addonIndex(matrix([tee, screen]));
    const groups = addonGroups(screen);
    const chosen = selectedAddons(groups, { "Back Print": "back-print-full-color-back-print" }, known);
    expect(chosen.find((a) => a.group === "Back Print")?.label).toBe("1-color back print");
    expect(selectedAddons(groups, { "Back Print": "back-print-full-color-back-print" }).find((a) => a.group === "Back Print")?.key).toBe(NONE_KEY);
  });
});

describe("configurator steps", () => {
  it("gives products with print locations their own step", () => {
    expect(configuratorSteps(true)).toEqual(["options", "locations", "delivery", "artwork"]);
    expect(configuratorSteps(false)).toEqual(["options", "delivery", "artwork"]);
  });
  it("resumes a draft on its step, or starts over when this flow doesn't have it", () => {
    expect(resumeStep(configuratorSteps(true), "artwork")).toBe("artwork");
    expect(resumeStep(configuratorSteps(false), "locations")).toBe("options");
    expect(resumeStep(configuratorSteps(false), undefined)).toBe("options");
  });
});

describe("vision art chart link", () => {
  it("opens the chart builder on the chosen size, material, frame and quantity", () => {
    const url = new URL(visionChartLink({ qty: 2, size: '24" x 36"', stock: "Canvas Gallery Wrap (1.5\" Stretcher Bars)", addons: ["frame-float"] }), "https://x.test");
    expect(url.pathname).toBe("/vision-art-chart.html");
    expect(Object.fromEntries(url.searchParams)).toEqual({ size: "24x36", substrate: "canvas", frame: "float", qty: "2" });
    expect(visionChartLink({ qty: 1, size: '18" x 24"', stock: "Premium Poster Paper (Matte or Luster)" })).toBe("/vision-art-chart.html?size=18x24&substrate=paper&frame=none&qty=1");
    expect(visionChartLink(null)).toBe("/vision-art-chart.html");
  });
  it("starts the product page on the builder's selection", () => {
    const p = visionChartPrefill(new URLSearchParams("size=18x24&substrate=paper&frame=none&qty=3"));
    expect(p).toEqual({ sel: { size: '18" x 24"', stock: "Premium Poster Paper (Matte or Luster)" }, addonSel: { Frame: NONE_KEY }, qty: 3 });
    expect(visionChartPrefill(new URLSearchParams("frame=walnut"))?.addonSel).toEqual({ Frame: "frame-walnut" });
    expect(visionChartPrefill(new URLSearchParams("utm_source=x"))).toBeNull();
  });
});

describe("print zones and full prints", () => {
  const loc = (group: string, label: string, price: number, area: PriceAddon["area"], key?: string): PriceAddon =>
    ({ key: key ?? `${group}-${label}`.toLowerCase().replace(/[^a-z0-9]+/g, "-"), group, label, price, unit: "each", area });
  const addons: PriceAddon[] = [
    loc("Front Print", "Standard (up to 12\" × 14\")", 0, { location: "front", w: 12, h: 14 }, "front-std"),
    loc("Front Print", "Left chest logo (up to 4\" × 4\")", 0, { location: "front", w: 4, h: 4, spot: "left-chest" }, "front-lc"),
    loc("Front Print", "Full front (edge to edge)", 17.5, { location: "front", w: 22, h: 30, spot: "full-front" }, "front-full"),
    loc("Front Bottom", "Bottom of the shirt (up to 12\" × 4\")", 5, { location: "front-bottom", w: 12, h: 4 }, "front-bottom"),
    loc("Front Zone 2", "Under the front print (up to 10\" × 4\")", 5, { location: "front-zone-2", w: 10, h: 4 }, "zone-2"),
    loc("Left Sleeve", "Full color, up to 3.5\" × 3.5\"", 5, { location: "left-sleeve", w: 3.5, h: 3.5 }, "left-sleeve"),
    loc("Back Top", "Below the collar (up to 12\" × 4\")", 5, { location: "back-top", w: 12, h: 4 }, "back-top"),
    loc("Back Print", "Full color back print (up to 12\" × 14\")", 9, { location: "back", w: 12, h: 14 }, "back-std"),
    loc("Back Print", "Full back (edge to edge)", 26.5, { location: "back", w: 22, h: 30, spot: "full-back" }, "back-full"),
    loc("Back Bottom", "Bottom of the back (up to 12\" × 4\")", 5, { location: "back-bottom", w: 12, h: 4 }, "back-bottom"),
    loc("Neck Label", "Printed inside neck label", 2.5, { location: "neck", w: 3, h: 2 }, "neck"),
    { key: "bulk", group: "Packaging", label: "Bulk packed", price: 0, unit: "each" },
  ];
  const groups = addonGroups(line({ id: "dtf", turnaround: [], addons }));
  const gi = (name: string) => groups.findIndex((g) => g.group === name);

  it("names the side, label and size of each location", () => {
    expect(groups.map(groupSide)).toEqual(["front", "front", "front", "sleeve", "back", "back", "back", "neck", null]);
    expect(isFullPrint({ spot: "full-front" })).toBe(true);
    expect(isFullPrint({ spot: "left-chest" })).toBe(false);
    expect(zoneSide({ location: "back", w: 22, h: 30, spot: "full-back" })).toBe("back");
    expect(zoneSide({ location: "somewhere", w: 1, h: 1 })).toBeNull();
    expect(zoneLabel({ location: "front", w: 22, h: 30, spot: "full-front" })).toBe("Full front");
    expect(zoneLabel({ location: "front", w: 4, h: 4, spot: "right-chest" })).toBe("Right chest");
    expect(zoneSizeText({ w: 12, h: 4 })).toBe("Up to 12″ × 4″");
    expect(zoneSizeText({ w: 3.5, h: 3.5 })).toBe("Up to 3.5″ × 3.5″");
    expect(zoneOptionName("Oversize (up to 14\" × 16\")")).toBe("Oversize");
    expect(zoneOptionName("Full color, up to 3.5\" × 3.5\"")).toBe("Full color");
    expect(zoneOptionName("Bottom of the shirt, 1 color (up to 12\" × 4\")")).toBe("Bottom of the shirt, 1 color");
    expect(zoneOptionName("Full front (edge to edge)")).toBe("Full front (edge to edge)");
  });

  it("places zones on the tee photo at their true size", () => {
    // Standard front: 12 × 14 in at 30.5 px/in, centered on the photo's print center.
    expect(zoneRect({ location: "front", w: 12, h: 14 })).toEqual({ x: 415, y: 280.5, w: 366, h: 427 });
    const inside = (r: { x: number; y: number; w: number; h: number }) => r.x > 0 && r.y > 0 && r.x + r.w < 1200 && r.y + r.h < 1373;
    for (const a of addons) if (a.area) expect(inside(zoneRect(a.area))).toBe(true);
    // Full front covers every other front zone; full back every back zone.
    const contains = (o: { x: number; y: number; w: number; h: number }, i: { x: number; y: number; w: number; h: number }) =>
      i.x >= o.x && i.y >= o.y && i.x + i.w <= o.x + o.w && i.y + i.h <= o.y + o.h;
    expect(zoneRect({ location: "front", w: 22, h: 30, spot: "full-front" })).toEqual(TEE_BODY_BOX.front);
    for (const a of addons.filter((x) => x.area && groupSide({ group: x.group, options: [x] }) === "front" && !isFullPrint(x.area)))
      expect(contains(TEE_BODY_BOX.front, zoneRect(a.area!))).toBe(true);
    for (const a of addons.filter((x) => x.area && groupSide({ group: x.group, options: [x] }) === "back" && !isFullPrint(x.area)))
      expect(contains(TEE_BODY_BOX.back, zoneRect(a.area!))).toBe(true);
    // Zone 2 sits under the chosen front print, not under a full front.
    const lc = addons[1].area!;
    expect(zoneRect(addons[4].area!, lc).y).toBeLessThan(zoneRect(addons[4].area!).y);
    expect(zoneRect(addons[4].area!, addons[2].area!)).toEqual(zoneRect(addons[4].area!));
  });

  it("lists the chosen zones by view", () => {
    const chosen = selectedAddons(groups, { "Front Print": "front-lc", "Left Sleeve": "left-sleeve", "Back Print": "back-std", "Neck Label": "neck" });
    expect(frontPrintArea(chosen)?.spot).toBe("left-chest");
    const zones = printZones(chosen);
    expect(zones.map((z) => [z.label, z.view])).toEqual([["Left chest", "front"], ["Left sleeve", "front"], ["Back", "back"], ["Neck label", "front"]]);
    expect(zones[2]).toMatchObject({ key: "back-std", side: "back", size: { w: 12, h: 14 }, full: false });
    expect(printZone({ key: NONE_KEY, area: { location: "back", w: 1, h: 1 } })).toBeNull();
    expect(printZone({ key: "bulk", area: null })).toBeNull();
  });

  it("a full front covers the other front zones, a full back the other back zones", () => {
    const sel = { "Front Print": "front-full", "Front Bottom": "front-bottom", "Front Zone 2": "zone-2", "Left Sleeve": "left-sleeve", "Back Top": "back-top", "Neck Label": "neck" };
    const chosen = selectedAddons(groups, sel);
    const blocked = zoneConflicts(groups, chosen);
    expect([...blocked.keys()].sort()).toEqual([gi("Front Bottom"), gi("Front Zone 2")].sort());
    expect(blocked.get(gi("Front Bottom"))).toBe("Covered by your full front print");
    const resolved = resolveZoneConflicts(groups, chosen);
    expect(addonKeysForPricing(resolved)).toEqual(["front-full", "left-sleeve", "back-top", "neck", "bulk"]);

    const back = selectedAddons(groups, { "Back Print": "back-full", "Back Top": "back-top", "Back Bottom": "back-bottom" });
    expect([...zoneConflicts(groups, back).keys()].sort()).toEqual([gi("Back Top"), gi("Back Bottom")].sort());
    // Nothing is covered without a full print.
    expect(zoneConflicts(groups, selectedAddons(groups, sel).map((a) => (a.key === "front-full" ? addons[0] : a))).size).toBe(0);
  });

  it("picking a full print deselects the zones it covers and says which", () => {
    const sel = { "Front Bottom": "front-bottom", "Back Top": "back-top" };
    const r = pickAddon(groups, sel, "Front Print", "front-full");
    expect(r.removed).toEqual(["Front Bottom"]); // Zone 2 was already off
    expect(r.sel).toMatchObject({ "Front Print": "front-full", "Front Bottom": NONE_KEY, "Front Zone 2": NONE_KEY, "Back Top": "back-top" });
    // Going back to a standard front keeps them off (the customer adds them again).
    const again = pickAddon(groups, r.sel, "Front Print", "front-std");
    expect(again.removed).toEqual([]);
    expect(again.sel["Front Bottom"]).toBe(NONE_KEY);
    expect(pickAddon(groups, {}, "Left Sleeve", "left-sleeve")).toEqual({ sel: { "Left Sleeve": "left-sleeve" }, removed: [] });
  });

  it("finds the print method that offers a full print", () => {
    const dtf = line({ id: "dtf", stock: "Tee", colorspec: "DTF", turnaround: [], addons });
    const dtg = line({ id: "dtg", stock: "Tee", colorspec: "DTG", turnaround: [], addons: addons.filter((a) => !isFullPrint(a.area)) });
    expect(fullPrintMethod([dtg, dtf], "Tee", "DTG")).toBe("DTF");
    expect(fullPrintMethod([dtg, dtf], "Tee", "DTF")).toBeNull();
    expect(fullPrintMethod([dtg], "Tee", "DTG")).toBeNull();
  });
});

describe("tee print methods (full color vs screen print by color count)", () => {
  const tier = (cs: string, from: number, to: number | null, price: number) =>
    line({ id: `${cs}-${from}`, stock: "Tee", colorspec: cs, size_label: "S – XL", qty_from: from, qty_to: to, price_each: price, turnaround: [], addons: [] });
  const DTF = "DTF (Direct-to-Film) Transfer – Full Color";
  const S1 = "Screen Print – 1 Color (24 min)";
  const S4 = "Screen Print – 4 Color (24 min)";
  const VINYL = "Vinyl (HTV) – 1 Color";
  const m = matrix([
    tier(DTF, 1, 23, 18.49), tier(DTF, 24, null, 15.49),
    tier(S1, 24, 47, 13.99), tier(S1, 48, null, 10.99),
    tier(S4, 24, 47, 19.99), tier(S4, 48, null, 15.49),
    tier(VINYL, 1, null, 21.99),
  ]);

  it("names each method in plain words", () => {
    expect(printMethodInfo(DTF)).toMatchObject({ kind: "dtf", colors: null, name: "Full color (DTF)" });
    expect(printMethodInfo("DTG (Direct-to-Garment) – Full Color")).toMatchObject({ kind: "dtg", name: "Full color (DTG)" });
    expect(printMethodInfo(S1)).toMatchObject({ kind: "screen", colors: 1, name: "Screen print, 1 color" });
    expect(printMethodInfo("Screen Print – 3 Color (24 min)")).toMatchObject({ kind: "screen", colors: 3, name: "Screen print, 3 colors" });
    expect(printMethodInfo(VINYL)).toMatchObject({ kind: "vinyl", colors: 1 });
    expect(printMethodInfo("Embroidery")).toMatchObject({ kind: "other", name: "Embroidery" });
  });

  it("knows each method's minimum", () => {
    expect(methodMinimum(m.lines, "Tee", S1)).toBe(24);
    expect(methodMinimum(m.lines, "Tee", DTF)).toBe(1);
    expect(methodMinimum(m.lines, "Other", S1)).toBe(1);
  });

  it("prices every method at the same quantity and shows the savings of fewer colors", () => {
    const at48 = methodChoices(m, { qty: 48, stock: "Tee", size: "S – XL" }, [DTF, S1, S4, VINYL], 48);
    expect(at48.map((c) => [c.info.kind, c.unit, c.available, c.saving])).toEqual([
      ["dtf", 15.49, true, null],
      ["screen", 10.99, true, 4.5],
      ["screen", 15.49, true, 0],
      ["vinyl", 21.99, true, -6.5],
    ]);
    // Below the screen minimum: not available, priced at the minimum ("from"), against full color at the minimum.
    const at12 = methodChoices(m, { qty: 12, stock: "Tee", size: "S – XL" }, [DTF, S1], 12);
    expect(at12[1]).toMatchObject({ available: false, min: 24, unit: 13.99, saving: 1.5 });
  });

  it("tops the sizes up to a minimum on the biggest size", () => {
    expect(topUpSizes({ S: 2, M: 6, L: 4 }, 24)).toEqual({ S: 2, M: 18, L: 4 });
    expect(topUpSizes({}, 24)).toEqual({ M: 24 });
    const enough = { M: 30 };
    expect(topUpSizes(enough, 24)).toBe(enough);
  });

  it("tells the designer how many colors a screen print allows", () => {
    const url = new URL(designerLink("custom-t-shirts", { qty: 24, colorspec: S1 }, false, 1), "https://x.test");
    expect(url.searchParams.get("colors")).toBe("1");
    expect(new URL(designerLink("custom-t-shirts", null), "https://x.test").searchParams.has("colors")).toBe(false);
  });
});
