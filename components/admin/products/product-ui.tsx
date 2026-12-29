"use client";

import { Package } from "lucide-react";

import { usd } from "@/components/admin/pipeline/pipeline-ui";
import { activeSale, type PricingMethod } from "@/lib/pricing/product-price";
import type { AdminProduct, ProductStatus } from "@/lib/products/admin-types";
import { cn } from "@/lib/utils";

// Small display pieces for the products workspace: status badge, thumbnail,
// price with sale, labels, and the CSV export.

export const STATUS_META: Record<ProductStatus, { label: string; tone: string; dot: string }> = {
  draft: { label: "Draft", tone: "bg-amber-500/15 text-amber-700 dark:text-amber-300", dot: "bg-amber-500" },
  active: { label: "Active", tone: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300", dot: "bg-emerald-500" },
  archived: { label: "Archived", tone: "bg-zinc-500/15 text-zinc-600 dark:text-zinc-300", dot: "bg-zinc-400" },
};

export const VENDOR_LABEL: Record<string, string> = { in_house: "In-house", "4over": "4over", b2sign: "B2Sign" };
export const vendorLabel = (vendor: string | null | undefined) => (vendor ? VENDOR_LABEL[vendor] ?? vendor : "—");

export const METHOD_LABEL: Record<PricingMethod, string> = { flat: "Flat price", sq_in: "Per sq in", fixed: "Fixed sizes", run_size: "Run size" };
export const methodLabel = (method: string | null | undefined) => (method ? METHOD_LABEL[method as PricingMethod] ?? method : "—");

export function StatusBadge({ status, className }: { status: ProductStatus; className?: string }) {
  const meta = STATUS_META[status] ?? STATUS_META.draft;
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium", meta.tone, className)}>
      <span className={cn("h-1.5 w-1.5 rounded-full", meta.dot)} />
      {meta.label}
    </span>
  );
}

export function ProductThumb({ product, className }: { product: Pick<AdminProduct, "image_url" | "name">; className?: string }) {
  return product.image_url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={product.image_url} alt="" loading="lazy" className={cn("h-10 w-10 shrink-0 rounded-lg border bg-muted object-cover", className)} />
  ) : (
    <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border bg-muted text-muted-foreground", className)} aria-hidden>
      <Package className="h-4 w-4" />
    </span>
  );
}

export type SaleState = "live" | "scheduled" | "ended" | null;

/** Whether the product has a sale, and where it is in its window. */
export function saleState(product: AdminProduct, now = new Date()): SaleState {
  const hasSale = Number(product.sale_pct) > 0 || Number(product.sale_price) > 0;
  if (!hasSale) return null;
  if (activeSale(product, now)) return "live";
  if (product.sale_starts_at && new Date(product.sale_starts_at) > now) return "scheduled";
  return "ended";
}

/** The unit price a shopper pays right now (flat price products; others show their base). */
export function effectivePrice(product: AdminProduct, now = new Date()): number | null {
  const base = product.base_price === null || product.base_price === undefined ? null : Number(product.base_price);
  const sale = activeSale(product, now);
  if (!sale) return base;
  if (sale.kind === "price") return sale.price;
  return base === null ? null : Math.round(base * (1 - sale.pct / 100) * 100) / 100;
}

export function PriceCell({ product, className }: { product: AdminProduct; className?: string }) {
  const base = product.base_price === null || product.base_price === undefined ? null : Number(product.base_price);
  const sale = activeSale(product);
  const now = effectivePrice(product);
  const state = saleState(product);
  if (base === null && now === null) return <span className="text-muted-foreground">—</span>;
  return (
    <span className={cn("inline-flex flex-wrap items-baseline gap-x-1.5", className)}>
      {sale && now !== null && base !== null && now !== base ? (
        <>
          <span className="font-medium text-emerald-700 dark:text-emerald-300">{usd(now)}</span>
          <span className="text-xs text-muted-foreground line-through">{usd(base)}</span>
        </>
      ) : (
        <span className="font-medium">{usd(base ?? now)}</span>
      )}
      {product.pricing_method !== "flat" && <span className="text-[11px] text-muted-foreground">from</span>}
      {state === "live" && sale?.kind === "pct" && <span className="rounded bg-emerald-500/15 px-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">-{sale.pct}%</span>}
      {state === "scheduled" && <span className="rounded bg-sky-500/15 px-1 text-[10px] font-semibold text-sky-700 dark:text-sky-300">sale soon</span>}
    </span>
  );
}

export function hasDescription(product: AdminProduct) {
  return Boolean(product.description?.trim() || product.short_description?.trim());
}

// ─── CSV export ───────────────────────────────────────────────────────────────

const CSV_COLUMNS: [string, (p: AdminProduct) => unknown][] = [
  ["id", (p) => p.id],
  ["sku", (p) => p.sku],
  ["slug", (p) => p.slug],
  ["name", (p) => p.name],
  ["category", (p) => p.category],
  ["status", (p) => p.status],
  ["vendor", (p) => p.vendor],
  ["vendor_sku", (p) => p.vendor_sku],
  ["pricing_method", (p) => p.pricing_method],
  ["base_cost", (p) => p.base_cost],
  ["base_price", (p) => p.base_price],
  ["sale_price", (p) => p.sale_price],
  ["sale_pct", (p) => p.sale_pct],
  ["sale_starts_at", (p) => p.sale_starts_at],
  ["sale_ends_at", (p) => p.sale_ends_at],
  ["markup_pct", (p) => p.markup_pct],
  ["rounding_rule", (p) => p.rounding_rule],
  ["customizer_enabled", (p) => p.customizer_enabled],
  ["featured", (p) => p.featured],
  ["image_url", (p) => p.image_url],
  ["short_description", (p) => p.short_description],
  ["tags", (p) => (p.tags ?? []).join("; ")],
  ["shop_url", (p) => `https://controlp.io/shop/${p.slug}`],
  ["created_at", (p) => p.created_at],
  ["updated_at", (p) => p.updated_at],
];

const csvCell = (value: unknown) => {
  if (value === null || value === undefined) return "";
  const text = String(value);
  // Neutralise spreadsheet formulas; quote anything with separators.
  const safe = /^[=+\-@\t\r]/.test(text) && !/^-?\d/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export function productsToCsv(products: AdminProduct[]) {
  const lines = [CSV_COLUMNS.map(([name]) => name).join(",")];
  for (const product of products) lines.push(CSV_COLUMNS.map(([, get]) => csvCell(get(product))).join(","));
  return `${lines.join("\r\n")}\r\n`;
}

export function downloadCsv(filename: string, csv: string) {
  const blob = new Blob(["﻿", csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
