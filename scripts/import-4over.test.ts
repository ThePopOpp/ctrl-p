import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { buildRetailMatrix, fromPrice, quoteProductPrice, type PricingProduct, type VendorPriceRow } from "@/lib/pricing/product-price";

// @ts-expect-error — plain ESM helper without type declarations
import * as lib from "./import-4over-lib.mjs";

const ROOT = path.resolve(__dirname, "..");

describe("parseCsv", () => {
  it("handles quotes, escaped quotes, commas and newlines inside fields, CRLF and a BOM", () => {
    const text = '﻿a,b,c\r\n1,"x, y","say ""hi"""\r\n2,"line1\nline2",\r\n';
    expect(lib.parseCsv(text)).toEqual([
      ["a", "b", "c"],
      ["1", "x, y", 'say "hi"'],
      ["2", "line1\nline2", ""],
    ]);
  });

  it("keeps empty fields and a last line without a newline", () => {
    expect(lib.parseCsv('a,,c\n"",x,')).toEqual([
      ["a", "", "c"],
      ["", "x", ""],
    ]);
  });

  it("maps rows to objects by header", () => {
    expect(lib.csvObjects("Product,Price\nSigns,1.5\n")).toEqual([{ Product: "Signs", Price: "1.5" }]);
  });
});

describe("parseAddonText / addonsFromGroups", () => {
  const coro =
    "Flute Directions: Flute Direction (Horizontal) / Flute Direction (Vertical) | Finish Options: Contour Cut & H-Stakes / H-Stakes & Grommets | Grommets: None / All 4 Corners (+$0.48 ea) / Top Corners Only (+$0.24 ea) | H-Stakes: No / Yes (+$1.14 ea) | Contour Cut: No / Yes (+$0.001876/sq in = $0.2701/sq ft)";

  it("parses groups, options, per-piece and per-area prices", () => {
    const groups = lib.parseAddonText(coro);
    expect(groups.map((g: { group: string }) => g.group)).toEqual(["Flute Directions", "Finish Options", "Grommets", "H-Stakes", "Contour Cut"]);
    expect(groups[2].options).toEqual([
      { label: "None", price: 0, unit: "each" },
      { label: "All 4 Corners", price: 0.48, unit: "each" },
      { label: "Top Corners Only", price: 0.24, unit: "each" },
    ]);
    // Per square inch → per square foot.
    expect(groups[4].options[1]).toEqual({ label: "Yes", price: 0.270144, unit: "sq_ft" });
  });

  it("keeps option labels that contain slashes", () => {
    const [g] = lib.parseAddonText('Drill hole and Hardware: None / 5/8"X1" Silver Standoff w/ 3/8" Drill Hole All 4 Corners (+$16.79 ea)');
    expect(g.options[1]).toEqual({ label: '5/8"X1" Silver Standoff w/ 3/8" Drill Hole All 4 Corners', price: 16.79, unit: "each" });
  });

  it("drops the Finish Options selector and builds stable kebab-case keys", () => {
    const { addons, included } = lib.addonsFromGroups(lib.parseAddonText(coro));
    expect(addons.some((a: { group: string }) => a.group === "Finish Options")).toBe(false);
    expect(addons.map((a: { key: string }) => a.key)).toContain("grommets-all-4-corners");
    expect(addons.map((a: { key: string }) => a.key)).toContain("h-stakes-yes");
    expect(included).toEqual([]);
  });

  it("treats a single unpriced option as included and a single priced option as optional", () => {
    const { addons, included } = lib.addonsFromGroups(
      lib.parseAddonText("Grommets: Corners only | Hardware: White 6ft Post (Gothic Cap) (+$108.00 ea) | Round Corners: Yes (+$0.30 ea) / No"),
    );
    expect(included).toEqual([{ group: "Grommets", label: "Corners only" }]);
    const hardware = addons.filter((a: { group: string }) => a.group === "Hardware");
    expect(hardware.map((a: { label: string; price: number }) => [a.label, a.price])).toEqual([
      ["White 6ft Post (Gothic Cap)", 108],
      ["None", 0],
    ]);
    // "No" moves first so the default choice costs nothing.
    const corners = addons.filter((a: { group: string }) => a.group === "Round Corners");
    expect(corners.map((a: { label: string }) => a.label)).toEqual(["No", "Yes"]);
  });
});

describe("parseTurnaroundText", () => {
  it("reads tiers, surcharges and the largest qty each option is offered for", () => {
    expect(lib.parseTurnaroundText("qty up to 50: Same Business Day (+100%), Next Day Express (+50%), Next Business Day; qty up to 499: 4 Business Days")).toEqual([
      { key: "same-business-day", label: "Same Business Day", surcharge_pct: 100, max_qty: 50 },
      { key: "next-day-express", label: "Next Day Express", surcharge_pct: 50, max_qty: 50 },
      { key: "next-business-day", label: "Next Business Day", surcharge_pct: 0, max_qty: 50 },
      { key: "4-business-days", label: "4 Business Days", surcharge_pct: 0, max_qty: 499 },
    ]);
  });

  it("extends max_qty when an option appears in several tiers", () => {
    const out = lib.parseTurnaroundText("qty up to 300: Same Business Day, Next Business Day; qty up to 400: Next Business Day; qty up to 499: 2 Business Days");
    expect(out.find((t: { key: string }) => t.key === "next-business-day").max_qty).toBe(400);
    expect(out.find((t: { key: string }) => t.key === "same-business-day").max_qty).toBe(300);
  });

  it("returns nothing for empty text", () => {
    expect(lib.parseTurnaroundText("")).toEqual([]);
  });
});

describe("turnaroundFromJson", () => {
  const ta = {
    tatOptionLabels: { "1": "Next Business Day", "2": "2 Business Days", "4": "4 Business Days" },
    tatOptionOrder: { "1": 2, "2": 3, "4": 5 },
    globalTatPriceConfig: { "1": "30", "2": "10", "4": "0" },
    defaultTatOptions: { "1": "15", "2": "", "4": "0" },
    defaultAvailableOptions: { "5": ["1"], "25": ["4"] },
    productAvailableOptions: { "61443": { "5": ["2"], "25": ["4"] } },
    productTatOptions: [],
  };

  it("prefers the variant's own availability", () => {
    expect(lib.turnaroundFromJson(ta, "61443")).toEqual({
      source: "variant",
      options: [
        { key: "2-business-days", label: "2 Business Days", surcharge_pct: 10, max_qty: 5 },
        { key: "4-business-days", label: "4 Business Days", surcharge_pct: 0, max_qty: 25 },
      ],
    });
  });

  it("falls back to the default availability and default surcharge", () => {
    expect(lib.turnaroundFromJson(ta, "99999")?.options[0]).toEqual({ key: "next-business-day", label: "Next Business Day", surcharge_pct: 15, max_qty: 5 });
  });
});

describe("small parsers", () => {
  it("parses other specs, dimensions and keys", () => {
    expect(lib.parseOtherSpecs('Size: 24" x 18"; Coating: No Coating')).toEqual([
      { name: "Size", value: '24" x 18"' },
      { name: "Coating", value: "No Coating" },
    ]);
    expect(lib.parseDims('32" x 123" (12 ft Regular)')).toEqual({ w: 32, h: 123 });
    expect(lib.parseDims("34 x 44")).toEqual({ w: 34, h: 44 });
    expect(lib.kebab("1” Round Corners: Yes")).toBe("1-round-corners-yes");
  });

  it("rounds like lib/pricing/calculate (charm_99 rounds up)", () => {
    expect(lib.applyRounding(19.425, "charm_99")).toBe(19.99);
    expect(lib.applyRounding(19.99, "charm_99")).toBe(19.99);
    expect(lib.applyRounding(20.0, "charm_99")).toBe(20.99);
  });
});

// ─── Real data: the import agrees with the pricing engine ───────────────────

// The vendor files live untracked in docs/vendor-pricing-4over; skip where they aren't checked out.
const WHOLESALE_CSV = path.join(ROOT, "docs/vendor-pricing-4over/4over Signs and Banners - wholesale.csv");

describe.skipIf(!fs.existsSync(WHOLESALE_CSV))("4over wholesale CSV", () => {
  const csv = lib.csvObjects(fs.readFileSync(WHOLESALE_CSV, "utf8"));
  const json = JSON.parse(fs.readFileSync(path.join(ROOT, "docs/vendor-pricing-4over/4over_signs_banners.json"), "utf8"));
  const map = JSON.parse(fs.readFileSync(path.join(ROOT, "data/4over-product-map.json"), "utf8"));
  const byProduct = new Map<string, Record<string, string>[]>();
  for (const r of csv) byProduct.set(r.Product, [...(byProduct.get(r.Product) ?? []), r]);

  type Built = { name: string; rows: (VendorPriceRow & Record<string, unknown>)[]; method: "sq_in" | "fixed" | "run_size" };
  const built: Built[] = [...byProduct].map(([name, rows]) => {
    const res = lib.buildVendorRows(rows, json[new URL(rows[0]["4over URL"]).pathname], { stockLabels: map.stock_labels });
    expect(res.problems).toEqual([]);
    lib.sortRows(res.rows);
    return { name, method: res.method, rows: res.rows.map((r: object, i: number) => ({ ...lib.dbRow(r), id: `l${i}`, product_id: "p" })) };
  });
  const product = (method: string): PricingProduct => ({ id: "p", pricing_method: method as PricingProduct["pricing_method"], markup_pct: 75, rounding_rule: "charm_99", base_price: null });

  it("has 1,501 rows across 60 products, every one in the product map", () => {
    expect(csv.length).toBe(1501);
    expect(byProduct.size).toBe(60);
    const mapped = new Set(map.products.map((e: { "4over_product": string }) => e["4over_product"]));
    expect([...byProduct.keys()].filter((n) => !mapped.has(n))).toEqual([]);
    expect(map.products.length).toBe(60);
  });

  it("4mm Coroplast 24×36 qty 1 costs $11.10 and retails at $19.99", () => {
    const coro = built.find((b) => b.name === "4mm Coroplast Signs")!;
    const config = { qty: 1, width: 24, height: 36, stock: "4mm White Coroplast", colorspec: "4/0 (4 color front)" };
    const cost = quoteProductPrice(buildRetailMatrix(coro.rows, { ...product("sq_in"), markup_pct: 0, rounding_rule: "none" }), config);
    const retail = quoteProductPrice(buildRetailMatrix(coro.rows, product("sq_in")), config);
    expect(cost.ok && cost.total).toBe(11.1);
    expect(retail.ok && retail.total).toBe(19.99);
  });

  it("computes the same from-price as fromPrice() for every product", () => {
    for (const b of built) {
      expect(lib.fromPriceOf(b.rows, 75, "charm_99"), b.name).toBe(fromPrice(buildRetailMatrix(b.rows, product(b.method))));
    }
  });

  it("every price line is reachable: quoting its own config picks that exact line", () => {
    for (const b of built) {
      const matrix = buildRetailMatrix(b.rows, product(b.method));
      for (const r of b.rows) {
        const config =
          b.method === "sq_in"
            ? { qty: r.qty_from ?? 1, width: Number(r.width_min), height: Number(r.height_min), stock: r.stock, colorspec: r.colorspec }
            : b.method === "run_size"
              ? { qty: r.run_qty ?? 1, size: r.fixed_size_label, stock: r.stock, colorspec: r.colorspec }
              : { qty: r.qty_from ?? 1, size: r.fixed_size_label, stock: r.stock, colorspec: r.colorspec };
        const q = quoteProductPrice(matrix, config);
        expect(q.ok, `${b.name} ${r.id}`).toBe(true);
        if (q.ok) expect(q.breakdown.line_id, `${b.name} ${JSON.stringify(config)}`).toBe(r.id);
        const mine = lib.quoteBase(b.rows, b.method, 75, "charm_99", config);
        if (q.ok) expect(mine.total, `${b.name} ${r.id}`).toBe(q.breakdown.base);
      }
    }
  });

  it("add-on keys are unique per line and every add-on quotes", () => {
    for (const b of built) {
      const matrix = buildRetailMatrix(b.rows, product(b.method));
      const r = b.rows[0];
      const keys = (r.addons ?? []).map((a) => a.key);
      expect(new Set(keys).size, b.name).toBe(keys.length);
      const base =
        b.method === "sq_in"
          ? { qty: r.qty_from ?? 1, width: Number(r.width_min), height: Number(r.height_min), stock: r.stock, colorspec: r.colorspec }
          : { qty: (b.method === "run_size" ? r.run_qty : r.qty_from) ?? 1, size: r.fixed_size_label, stock: r.stock, colorspec: r.colorspec };
      for (const key of keys) expect(quoteProductPrice(matrix, { ...base, addons: [key] }).ok, `${b.name} ${key}`).toBe(true);
    }
  });
});
