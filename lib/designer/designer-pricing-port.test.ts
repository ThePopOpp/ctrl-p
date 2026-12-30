// public/designer.html is a static page and carries a JS port of
// quoteProductPrice (between "// >>> pricing-port" and "// <<< pricing-port").
// This test runs that port against the real TypeScript on a spread of
// configurations so the two can't drift apart silently.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import {
  buildRetailMatrix,
  quoteProductPrice,
  type PriceConfig,
  type PricingProduct,
  type RetailMatrix,
  type VendorPriceRow,
} from "@/lib/pricing/product-price";

type Quote = ReturnType<typeof quoteProductPrice>;

function loadPort(): (m: RetailMatrix, c: PriceConfig) => Quote {
  const html = readFileSync(resolve(__dirname, "../../public/designer.html"), "utf8");
  const start = html.indexOf("// >>> pricing-port");
  const end = html.indexOf("// <<< pricing-port");
  if (start < 0 || end < 0) throw new Error("pricing-port markers not found in public/designer.html");
  const code = html.slice(start, end);
  return new Function(`${code}\nreturn quoteProductPrice;`)() as (m: RetailMatrix, c: PriceConfig) => Quote;
}

const product = (over: Partial<PricingProduct> = {}): PricingProduct => ({
  id: "p1",
  pricing_method: "sq_in",
  markup_pct: 75,
  rounding_rule: "charm_99",
  base_price: 0,
  ...over,
});

const row = (over: Partial<VendorPriceRow>): VendorPriceRow => ({
  id: "r1",
  product_id: "p1",
  stock: "4mm White Coroplast",
  colorspec: "4/0",
  other_specs: null,
  pricing_method: "sq_in",
  fixed_size_label: null,
  width_min: 6,
  width_max: 36,
  height_min: 6,
  height_max: 46,
  size_step: 1,
  qty_from: 1,
  qty_to: 5,
  rate_sq_in: 0.012847,
  price_each: null,
  run_qty: null,
  run_total: null,
  max_qty: null,
  turnaround: [{ key: "next-day", label: "Next Business Day", surcharge_pct: 50, max_qty: 300 }],
  addons: [
    { key: "h-stakes", group: "H-Stakes", label: "Yes", price: 1.14, unit: "each" },
    { key: "grommets", group: "Grommets", label: "4 corners", price: 0.4, unit: "sq_ft" },
    { key: "setup", group: "Setup", label: "File setup", price: 5, unit: "order" },
  ],
  ...over,
});

const port = loadPort();
// JSON round trip: the designer gets the matrix as JSON from /api/designer/products.
const asJson = (m: RetailMatrix) => JSON.parse(JSON.stringify(m)) as RetailMatrix;

function same(m: RetailMatrix, configs: PriceConfig[]) {
  for (const c of configs) expect(port(asJson(m), c), JSON.stringify(c)).toEqual(quoteProductPrice(m, c));
}

describe("designer.html pricing port matches lib/pricing/product-price.ts", () => {
  it("sq_in", () => {
    const rules = ["charm_99", "charm_95", "nearest_dollar", "nearest_five", "round_up_dollar", "none"] as const;
    for (const rounding_rule of rules) {
      const m = buildRetailMatrix(
        [row({}), row({ id: "r2", qty_from: 6, qty_to: 25, rate_sq_in: 0.0095 }), row({ id: "r3", stock: "Aluminum", colorspec: "4/4", rate_sq_in: 0.03, max_qty: 10 })],
        product({ rounding_rule }),
      );
      same(m, [
        { qty: 1, width: 24, height: 36 },
        { qty: 10, width: 36, height: 24 },
        { qty: 3, width: 18.5, height: 12.25, addons: ["h-stakes", "grommets", "setup"], turnaround: "next-day" },
        { qty: 1, width: 60, height: 60 },
        { qty: 1, width: 0, height: 10 },
        { qty: 0, width: 10, height: 10 },
        { qty: 1, width: 24, height: 36, addons: ["nope"] },
        { qty: 1, width: 24, height: 36, turnaround: "nope" },
        { qty: 400, width: 24, height: 36, turnaround: "next-day" },
        { qty: 11, width: 24, height: 36, stock: "Aluminum", colorspec: "4/4" },
        { qty: 1, width: 24, height: 36, stock: "Vinyl" },
      ]);
    }
  });

  it("vendor minimums, linear-foot add-ons and size-capped turnarounds", () => {
    for (const rounding_rule of ["charm_99", "none"] as const) {
      const m = buildRetailMatrix(
        [
          row({
            id: "b1", width_max: 1800, height_max: 600, qty_from: 1, qty_to: 1, rate_sq_in: 0.79 / 144, min_each: 8,
            turnaround: [{ key: "next", label: "Next Day", surcharge_pct: 0 }, { key: "same", label: "Same Day", surcharge_pct: 100, max_sq_ft: 100 }],
            addons: [
              { key: "web", group: "Webbing", label: "1in webbing", price: 0.825, unit: "lin_ft", edges: { w: 2, h: 2 } },
              { key: "rope", group: "Rope", label: "Top", price: 4.95, unit: "lin_ft", edges: { w: 1 } },
              { key: "pocket", group: "Pole pocket", label: "3in top", price: 0.087, unit: "sq_ft" },
              { key: "corners", group: "Corners", label: "Top", price: 22, unit: "each" },
            ],
          }),
          row({ id: "b2", width_max: 1800, height_max: 600, qty_from: 2, qty_to: null, rate_sq_in: 0.79 / 144, min_each: 5.25, turnaround: [], addons: [] }),
        ],
        product({ rounding_rule, markup_pct: 50 }),
      );
      same(m, [
        { qty: 1, width: 12, height: 12 },
        { qty: 1, width: 36, height: 72, addons: ["web", "rope", "pocket", "corners"] },
        { qty: 1, width: 60, height: 120, addons: ["web"], turnaround: "same" },
        { qty: 1, width: 144, height: 120, turnaround: "same" },
        { qty: 4, width: 24, height: 36 },
      ]);
    }
  });

  it("fixed and run_size", () => {
    const fixed = buildRetailMatrix(
      [
        row({ id: "f1", pricing_method: "fixed", fixed_size_label: '24"x18"', rate_sq_in: null, price_each: 6.2, qty_from: 1, qty_to: 9 }),
        row({ id: "f2", pricing_method: "fixed", fixed_size_label: '24"x18"', rate_sq_in: null, price_each: 4.1, qty_from: 10, qty_to: null }),
      ],
      product({ pricing_method: "fixed" }),
    );
    same(fixed, [{ qty: 1, size: '24"x18"' }, { qty: 25, size: '24"x18"', addons: ["setup"] }, { qty: 1, size: "nope" }]);

    const runs = buildRetailMatrix(
      [100, 250, 500, 1000, 2500, 5000, 10000].map((q, i) =>
        row({ id: `run${i}`, pricing_method: "run_size", fixed_size_label: '3.5" x 2"', stock: "16pt Matte", rate_sq_in: null, run_qty: q, run_total: 9.5 + i * 7.25, turnaround: [] }),
      ),
      product({ pricing_method: "run_size", rounding_rule: "charm_95" }),
    );
    same(runs, [{ qty: 250, size: '3.5" x 2"' }, { qty: 300, size: '3.5" x 2"' }, { qty: 100, stock: "16pt Matte" }]);
  });

  it("apparel per-size quantities", () => {
    const tee = (id: string, size: string, from: number, to: number | null, each: number, colorspec = "DTG") =>
      row({ id, pricing_method: "fixed", fixed_size_label: size, stock: "Tee", colorspec, rate_sq_in: null, width_min: null, width_max: null, height_min: null, height_max: null, qty_from: from, qty_to: to, price_each: each });
    const m = buildRetailMatrix(
      [
        tee("a1", "S – XL", 1, 5, 12.5), tee("a2", "S – XL", 6, null, 11),
        tee("b1", "2XL", 1, 5, 13.5), tee("b2", "2XL", 6, null, 12),
        tee("c1", "3XL", 1, null, 14),
        tee("s1", "S – XL", 24, null, 7, "Screen"), tee("s2", "2XL", 24, null, 8, "Screen"),
      ],
      product({ pricing_method: "fixed" }),
    );
    same(m, [
      { qty: 6, stock: "Tee", colorspec: "DTG", size: "S – XL", size_qty: { M: 4, "2XL": 2 } },
      { qty: 9, stock: "Tee", colorspec: "DTG", size: "S – XL", size_qty: { s: 3, xxl: 3, "3xl": 3 }, addons: ["h-stakes", "setup"], turnaround: "next-day" },
      { qty: 5, stock: "Tee", colorspec: "DTG", size_qty: { M: 4, "2XL": 2 } },
      { qty: 2, stock: "Tee", colorspec: "DTG", size_qty: { "5XL": 2 } },
      { qty: 2, stock: "Tee", colorspec: "DTG", size_qty: { L: 0 } },
      { qty: 10, stock: "Tee", colorspec: "Screen", size: "S – XL", size_qty: { M: 10 } },
      { qty: 30, stock: "Tee", colorspec: "Screen", size: "S – XL", size_qty: { M: 20, "2XL": 10 } },
    ]);
  });

  it("flat with sales", () => {
    const flat = buildRetailMatrix([], product({ pricing_method: "flat", base_price: 29, sale_price: 24 }));
    same(flat, [{ qty: 1 }, { qty: 7 }]);
    const pct = buildRetailMatrix([row({})], product({ sale_pct: 15 }));
    same(pct, [{ qty: 2, width: 24, height: 36 }]);
  });
});
