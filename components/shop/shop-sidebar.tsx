"use client";

// The shop's filter column: every category (departments with their
// sub-categories), product type, availability, price and material. The same
// panel renders in the desktop sidebar and in the mobile "Filters" drawer.
// Categories are links (/shop/category/<key>); the other filters change the
// URL's query through onChange (see shop-filters.ts).

import { useId, useState } from "react";
import Link from "next/link";
import { ChevronDown, SlidersHorizontal, X } from "lucide-react";

import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Checkbox } from "@/components/ui/checkbox";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { categoryHref, type CategoryFilter, type CategoryNode } from "@/components/shop/shop-categories";
import type { Facets, ShopFilters } from "@/components/shop/shop-filters";
import { cn } from "@/lib/utils";
import drawerStyles from "@/components/shop/shop-drawer.module.css";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const PRICE_PRESETS = [25, 50, 100, 250, 500, 1000];

export type ActiveFilter = { key: string; label: string; clear: () => void };

export type ShopFiltersPanelProps = {
  tree: CategoryNode[];
  total: number;
  current: CategoryFilter;
  facets: Facets;
  filters: ShopFilters;
  /** Query string (no "?") to keep when switching category. */
  linkQuery: string;
  active: ActiveFilter[];
  onChange: (patch: Partial<ShopFilters>) => void;
  onClear: () => void;
  /** Called when a category link is followed (closes the mobile drawer). */
  onNavigate?: () => void;
};

const toggle = (list: string[], value: string) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);

const triggerClass = "py-3.5 text-[13px] font-semibold uppercase tracking-[0.06em] text-zinc-900 hover:no-underline dark:text-zinc-100";

export function ShopFiltersPanel({ tree, total, current, facets, filters, linkQuery, active, onChange, onClear, onNavigate }: ShopFiltersPanelProps) {
  const href = (key: string) => categoryHref(key) + (linkQuery ? `?${linkQuery}` : "");
  const sections = ["categories", "type", "price", "availability", ...(facets.materials.length ? ["material"] : [])];

  return (
    <div className="text-sm">
      {active.length > 0 && (
        <div className="mb-2 rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-900/60">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-semibold">Active filters</span>
            <button type="button" onClick={onClear} className="text-xs text-zinc-500 underline underline-offset-2 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100">
              Clear all
            </button>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {active.map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={f.clear}
                aria-label={`Remove filter ${f.label}`}
                className="inline-flex items-center gap-1 rounded-full border border-zinc-300 bg-white px-2.5 py-0.5 text-xs font-medium transition-colors hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:hover:border-zinc-400"
              >
                {f.label} <X aria-hidden className="h-3 w-3" />
              </button>
            ))}
          </div>
        </div>
      )}

      <Accordion type="multiple" defaultValue={sections}>
        <AccordionItem value="categories" className="border-zinc-200 dark:border-zinc-800">
          <AccordionTrigger className={triggerClass}>Categories</AccordionTrigger>
          <AccordionContent className="pb-3">
            <ul className="space-y-0.5">
              <li>
                <CategoryLink href={href("all")} label="All products" count={total} active={current.key === "all"} onNavigate={onNavigate} />
              </li>
              {tree.map((node) => (
                <CategoryGroup key={node.key} node={node} current={current} href={href} onNavigate={onNavigate} />
              ))}
            </ul>
          </AccordionContent>
        </AccordionItem>

        {facets.types.length > 0 && (
          <AccordionItem value="type" className="border-zinc-200 dark:border-zinc-800">
            <AccordionTrigger className={triggerClass}>Product type</AccordionTrigger>
            <AccordionContent className="space-y-2 pb-4">
              {facets.types.map((t) => (
                <CheckRow
                  key={t.value}
                  label={t.label}
                  count={t.count}
                  checked={filters.types.includes(t.value)}
                  onToggle={() => onChange({ types: toggle(filters.types, t.value) })}
                />
              ))}
            </AccordionContent>
          </AccordionItem>
        )}

        <AccordionItem value="price" className="border-zinc-200 dark:border-zinc-800">
          <AccordionTrigger className={triggerClass}>Price</AccordionTrigger>
          <AccordionContent className="pb-4">
            <PriceFilter max={facets.maxPrice} value={filters.maxPrice} onChange={(maxPrice) => onChange({ maxPrice })} />
          </AccordionContent>
        </AccordionItem>

        <AccordionItem value="availability" className="border-zinc-200 dark:border-zinc-800">
          <AccordionTrigger className={triggerClass}>Availability</AccordionTrigger>
          <AccordionContent className="space-y-2 pb-4">
            {facets.avail.map((o) => (
              <CheckRow
                key={o.value}
                label={o.label}
                count={o.count}
                checked={filters.avail.includes(o.value)}
                onToggle={() => onChange({ avail: toggle(filters.avail, o.value) })}
              />
            ))}
          </AccordionContent>
        </AccordionItem>

        {facets.materials.length > 0 && (
          <AccordionItem value="material" className="border-zinc-200 dark:border-zinc-800">
            <AccordionTrigger className={triggerClass}>Material</AccordionTrigger>
            <AccordionContent className="pb-4">
              <MaterialList facets={facets} selected={filters.materials} onToggle={(m) => onChange({ materials: toggle(filters.materials, m) })} />
            </AccordionContent>
          </AccordionItem>
        )}
      </Accordion>
    </div>
  );
}

// ─── Categories ─────────────────────────────────────────────────────────────

function CategoryLink({
  href,
  label,
  count,
  active,
  strong,
  nested,
  onNavigate,
}: {
  href: string;
  label: string;
  count: number;
  active: boolean;
  strong?: boolean;
  nested?: boolean;
  onNavigate?: () => void;
}) {
  return (
    <Link
      href={href}
      scroll={false}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2.5 transition-colors",
        nested ? "py-1.5 text-[13px]" : "py-2",
        active
          ? "bg-zinc-900 font-semibold text-white dark:bg-brand-lime dark:text-zinc-900"
          : cn("text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/70 dark:hover:text-zinc-100", strong && "font-semibold text-zinc-900 dark:text-zinc-100"),
      )}
    >
      <span className="min-w-0 flex-1 truncate">{label}</span>
      <span
        className={cn(
          "shrink-0 rounded-full px-1.5 text-[11px] tabular-nums",
          active ? "bg-white/15 text-white dark:bg-zinc-900/10 dark:text-zinc-900" : "text-zinc-400 dark:text-zinc-500",
        )}
      >
        {count}
      </span>
    </Link>
  );
}

function CategoryGroup({
  node,
  current,
  href,
  onNavigate,
}: {
  node: CategoryNode;
  current: CategoryFilter;
  href: (key: string) => string;
  onNavigate?: () => void;
}) {
  const inside = current.tab === node.key;
  const [open, setOpen] = useState(inside);
  const listId = useId();
  const hasKids = node.children.length > 0;

  return (
    <li>
      <div className="flex items-center gap-0.5">
        <CategoryLink href={href(node.key)} label={node.label} count={node.count} active={current.key === node.key} strong={inside} onNavigate={onNavigate} />
        {hasKids && (
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-controls={listId}
            aria-label={`${open ? "Hide" : "Show"} ${node.label} categories`}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            <ChevronDown aria-hidden className={cn("h-4 w-4 transition-transform duration-200 motion-reduce:transition-none", open && "rotate-180")} />
          </button>
        )}
      </div>
      {hasKids && (
        <ul id={listId} hidden={!open} className="mb-1 ml-3 mt-0.5 space-y-0.5 border-l border-zinc-200 pl-2 dark:border-zinc-800">
          {node.children.map((c) => (
            <li key={c.key}>
              <CategoryLink href={href(c.key)} label={c.label} count={c.count} active={current.key === c.key} nested onNavigate={onNavigate} />
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

// ─── Checkbox rows, price, material ─────────────────────────────────────────

function CheckRow({ label, count, checked, onToggle }: { label: string; count: number; checked: boolean; onToggle: () => void }) {
  const id = useId();
  return (
    <div className="flex items-center gap-2.5">
      <Checkbox id={id} checked={checked} onCheckedChange={onToggle} className="h-[18px] w-[18px] rounded-[5px]" />
      <label htmlFor={id} className="flex flex-1 cursor-pointer items-center justify-between gap-2 text-zinc-700 dark:text-zinc-300">
        <span>{label}</span>
        <span className="text-xs tabular-nums text-zinc-400 dark:text-zinc-500">{count}</span>
      </label>
    </div>
  );
}

function PriceFilter({ max, value, onChange }: { max: number; value: number | null; onChange: (v: number | null) => void }) {
  const id = useId();
  const effective = value ?? max;
  const presets = PRICE_PRESETS.filter((p) => p < max);
  return (
    <div>
      <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
        <label htmlFor={id}>Up to</label>
        <span className="font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">{value === null ? "Any price" : money.format(effective)}</span>
      </div>
      <input
        id={id}
        type="range"
        min={0}
        max={max}
        step={max > 1000 ? 25 : 5}
        value={Math.min(effective, max)}
        onChange={(e) => {
          const v = Number(e.target.value);
          onChange(v >= max ? null : v);
        }}
        className="mt-2 w-full accent-zinc-900 dark:accent-brand-lime"
      />
      {presets.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {presets.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => onChange(value === p ? null : p)}
              aria-pressed={value === p}
              className={cn(
                "rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
                value === p
                  ? "border-zinc-900 bg-zinc-900 text-white dark:border-brand-lime dark:bg-brand-lime dark:text-zinc-900"
                  : "border-zinc-200 text-zinc-600 hover:border-zinc-900 hover:text-zinc-900 dark:border-zinc-700 dark:text-zinc-400 dark:hover:border-zinc-400 dark:hover:text-zinc-100",
              )}
            >
              Under {money.format(p)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function MaterialList({ facets, selected, onToggle }: { facets: Facets; selected: string[]; onToggle: (m: string) => void }) {
  const [more, setMore] = useState(false);
  const shown = more ? facets.materials : facets.materials.slice(0, 7);
  return (
    <div className="space-y-2">
      {shown.map((m) => (
        <CheckRow key={m.value} label={m.value.charAt(0).toUpperCase() + m.value.slice(1)} count={m.count} checked={selected.includes(m.value)} onToggle={() => onToggle(m.value)} />
      ))}
      {facets.materials.length > 7 && (
        <button type="button" onClick={() => setMore(!more)} className="text-xs font-medium text-zinc-500 underline underline-offset-2 hover:text-zinc-900 dark:hover:text-zinc-100">
          {more ? "Show less" : `Show ${facets.materials.length - 7} more`}
        </button>
      )}
    </div>
  );
}

// ─── Mobile drawer ──────────────────────────────────────────────────────────

/** The "Filters" button and slide-over used below the lg breakpoint. */
export function ShopFilterDrawer({ resultCount, ...panel }: Omit<ShopFiltersPanelProps, "onNavigate"> & { resultCount: number }) {
  const [open, setOpen] = useState(false);
  const activeCount = panel.active.length;
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <button
          type="button"
          className="inline-flex h-9 items-center gap-2 rounded-lg border border-zinc-300 bg-white px-3 text-sm font-semibold text-zinc-900 transition-colors hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:hover:border-zinc-400 lg:hidden"
        >
          <SlidersHorizontal aria-hidden className="h-4 w-4" />
          Filters
          {activeCount > 0 && (
            <span className="grid h-5 min-w-5 place-items-center rounded-full bg-brand-lime px-1 text-[11px] font-bold text-zinc-900">{activeCount}</span>
          )}
        </button>
      </SheetTrigger>
      <SheetContent className={cn(drawerStyles.panel, "left-0 right-auto flex w-[88vw] max-w-sm flex-col gap-0 border-l-0 border-r p-0 sm:max-w-sm")}>
        <SheetHeader className="border-b border-zinc-200 px-5 py-4 dark:border-zinc-800">
          <SheetTitle className="text-lg">Filters</SheetTitle>
          <SheetDescription className="sr-only">Choose a category and narrow the products.</SheetDescription>
        </SheetHeader>
        <div className="flex-1 overflow-y-auto px-5 py-2">
          <ShopFiltersPanel {...panel} onNavigate={() => setOpen(false)} />
        </div>
        <div className="border-t border-zinc-200 p-4 dark:border-zinc-800">
          <SheetClose asChild>
            <button
              type="button"
              className="inline-flex h-11 w-full items-center justify-center rounded-[10px] bg-zinc-900 text-[15px] font-bold text-white transition-colors hover:bg-zinc-700 dark:bg-brand-lime dark:text-zinc-900 dark:hover:bg-[#c5ff4d]"
            >
              Show {resultCount} {resultCount === 1 ? "product" : "products"}
            </button>
          </SheetClose>
        </div>
      </SheetContent>
    </Sheet>
  );
}
