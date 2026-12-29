"use client";

import { Check, Circle, Minus } from "lucide-react";

import { cn } from "@/lib/utils";

import { completeness, parseNum, type ProductForm } from "./model";
import { marginPct, markupToMargin, saleState, type LivePricing } from "./pricing";
import { StatusBadge } from "./status-badge";
import type { EditorTab } from "./types";

const money = (n: number | null) => (n === null || !Number.isFinite(n) ? "—" : `$${n.toFixed(2)}`);

export function SummaryCard({ form, live, vendorRowCount, openTab }: { form: ProductForm; live: LivePricing; vendorRowCount: number; openTab: (tab: EditorTab) => void }) {
  const items = completeness(form, vendorRowCount);
  const required = items.filter((i) => !i.optional);
  const done = required.filter((i) => i.done).length;
  const flat = form.pricing_method === "flat";
  const markup = parseNum(form.markup_pct) ?? 75;
  const margin = flat ? marginPct(parseNum(form.base_price), parseNum(form.base_cost)) : vendorRowCount ? markupToMargin(markup) : null;
  const sale = saleState(live.product);

  return (
    <aside className="space-y-3 rounded-xl border bg-card p-4" aria-label="Product summary">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Summary</h2>
        <StatusBadge status={form.status} />
      </div>

      <dl className="grid grid-cols-2 gap-3">
        <div>
          <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">Price from</dt>
          <dd className="text-xl font-semibold tabular-nums">{money(live.from)}</dd>
        </div>
        <div>
          <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">Margin</dt>
          <dd className={cn("text-xl font-semibold tabular-nums", margin !== null && margin < 20 && "text-destructive")}>{margin === null ? "—" : `${margin.toFixed(0)}%`}</dd>
          {!flat && margin !== null && <dd className="text-[10px] text-muted-foreground">at {markup}% markup, before rounding</dd>}
        </div>
      </dl>
      {sale.tone !== "off" && (
        <p className={cn("rounded-md px-2 py-1 text-xs", sale.tone === "live" ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "bg-muted text-muted-foreground")}>{sale.label}</p>
      )}

      <div>
        <div className="mb-1.5 flex items-center justify-between text-xs">
          <span className="font-medium">Ready to publish</span>
          <span className="tabular-nums text-muted-foreground">{done}/{required.length}</span>
        </div>
        <div className="mb-2 h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={required.length} aria-valuenow={done} aria-label="Completeness">
          <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${(done / Math.max(1, required.length)) * 100}%` }} />
        </div>
        <ul className="space-y-0.5">
          {items.map((item) => (
            <li key={item.key}>
              <button type="button" onClick={() => openTab(item.tab as EditorTab)} className="flex w-full items-center gap-2 rounded-md px-1.5 py-1 text-left text-xs hover:bg-accent">
                {item.done ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden />
                ) : item.optional ? (
                  <Minus className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
                ) : (
                  <Circle className="h-3.5 w-3.5 text-amber-600" aria-hidden />
                )}
                <span className={cn(item.done || item.optional ? "text-muted-foreground" : "font-medium")}>{item.label}</span>
                <span className="sr-only">{item.done ? "done" : item.optional ? "not needed" : "missing"}</span>
                {item.optional && !item.done && <span className="ml-auto text-[10px] text-muted-foreground">designer off</span>}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </aside>
  );
}
