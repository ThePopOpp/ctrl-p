// Pricing helpers for the editor (pure; shared by the Pricing tab and the summary card).

import { activeSale, buildRetailMatrix, costMatrix, fromPrice, type PricingProduct, type RetailMatrix, type VendorPriceRow } from "@/lib/pricing/product-price";

import { dateToIso, isoToDate, parseNum, type ProductForm } from "./model";

/** The pricing fields of the form as the pricing engine reads them (live, unsaved). */
export function pricingFromForm(form: ProductForm): PricingProduct {
  const keep = (date: string, orig: string | null, end: boolean) => (orig && isoToDate(orig) === date ? orig : dateToIso(date, end));
  return {
    id: form.id ?? "new",
    pricing_method: form.pricing_method,
    markup_pct: parseNum(form.markup_pct) ?? 75,
    rounding_rule: form.rounding_rule,
    base_price: parseNum(form.base_price),
    sale_price: form.sale_mode === "price" ? parseNum(form.sale_price) : null,
    sale_pct: form.sale_mode === "pct" ? parseNum(form.sale_pct) : null,
    sale_starts_at: form.sale_mode === "none" ? null : keep(form.sale_starts_at, form.origSaleStarts, false),
    sale_ends_at: form.sale_mode === "none" ? null : keep(form.sale_ends_at, form.origSaleEnds, true),
  };
}

export type LivePricing = { product: PricingProduct; retail: RetailMatrix; cost: RetailMatrix; from: number | null };

export function livePricing(form: ProductForm, rows: VendorPriceRow[]): LivePricing {
  const product = pricingFromForm(form);
  // A flat product ignores vendor lines; a vendor-priced one uses them.
  const lines = form.pricing_method === "flat" ? [] : rows;
  const retail = buildRetailMatrix(lines, product);
  return { product, retail, cost: costMatrix(lines, product), from: fromPrice(retail) };
}

/** Margin % (against retail) for a price and cost. */
export function marginPct(retail: number | null | undefined, cost: number | null | undefined): number | null {
  if (!retail || retail <= 0 || cost === null || cost === undefined) return null;
  return ((retail - cost) / retail) * 100;
}

/** The nominal margin a markup gives before rounding: 75% markup → 42.9% margin. */
export const markupToMargin = (markup: number) => (markup / (100 + markup)) * 100;

export type SaleState = { label: string; tone: "live" | "scheduled" | "ended" | "off" };

export function saleState(product: PricingProduct, now = new Date()): SaleState {
  const hasSale = (Number(product.sale_price) || 0) > 0 || (Number(product.sale_pct) || 0) > 0;
  if (!hasSale) return { label: "No sale", tone: "off" };
  if (activeSale(product, now)) return { label: "Sale active now", tone: "live" };
  if (product.sale_starts_at && new Date(product.sale_starts_at) > now) return { label: "Sale scheduled", tone: "scheduled" };
  return { label: "Sale ended", tone: "ended" };
}

const num = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));

/** Human labels for one vendor cost line. */
export function describeVendorRow(row: VendorPriceRow) {
  const wMin = num(row.width_min);
  const wMax = num(row.width_max);
  const hMin = num(row.height_min);
  const hMax = num(row.height_max);
  const range = (a: number | null, b: number | null) => (a === null && b === null ? "any" : a === b ? `${a}` : `${a ?? 0}–${b ?? "∞"}`);
  const size = row.fixed_size_label || (wMin !== null || wMax !== null || hMin !== null || hMax !== null ? `${range(wMin, wMax)} × ${range(hMin, hMax)} in` : "—");
  const qty = row.pricing_method === "run_size" ? `${row.run_qty ?? "?"} pcs` : `${row.qty_from ?? 1}${row.qty_to ? `–${row.qty_to}` : "+"}`;
  return { size, qty };
}

/** A comparable unit for cost vs retail on a line: per sq ft (sq_in), each (fixed) or per run. */
export function lineUnit(method: string): string {
  return method === "sq_in" ? "/sq ft" : method === "run_size" ? "/run" : "/ea";
}

export function lineCost(row: VendorPriceRow): number | null {
  if (row.pricing_method === "sq_in") return row.rate_sq_in === null ? null : Number(row.rate_sq_in) * 144;
  if (row.pricing_method === "run_size") return num(row.run_total);
  return num(row.price_each);
}

export function lineRetail(line: RetailMatrix["lines"][number] | undefined): number | null {
  if (!line) return null;
  if (line.method === "sq_in") return line.rate_sq_in === null ? null : line.rate_sq_in * 144;
  if (line.method === "run_size") return line.run_total;
  return line.price_each;
}
