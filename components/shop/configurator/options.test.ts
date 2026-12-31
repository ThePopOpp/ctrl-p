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
