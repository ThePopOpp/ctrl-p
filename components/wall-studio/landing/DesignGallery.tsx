"use client";

import { ArrowRight } from "lucide-react";

import { DesignCard } from "@/components/wall-studio/DesignCard";
import { DesignSlider } from "@/components/wall-studio/DesignSlider";
import { FAMILY_COPY, GALLERY_ID, orderForShowcase } from "@/components/wall-studio/landing/families";
import { cn } from "@/lib/utils";
import { money } from "@/lib/wall-studio/pricing";
import { useWallStudio } from "@/lib/wall-studio/store";
import { WS_CATEGORIES, type WsCategory, type WsProduct } from "@/lib/wall-studio/types";

/** Cards per family row on the "All" tab. */
const ROW_SIZE = 8;

/**
 * The design catalog. "All" shows one slider per family (a handful of designs
 * each, with a "see all" tile); a family chip shows every design in a grid.
 */
export function DesignGallery() {
  const { products, rules, selected, openVisualizer, openSizeDialog, cat, setCat } = useWallStudio();

  const families = WS_CATEGORIES.map((c) => ({ ...c, designs: orderForShowcase(products, c.value) })).filter(
    (f) => f.designs.length > 0,
  );
  const active = cat === "all" ? null : families.find((f) => f.value === cat) ?? null;

  const card = (p: WsProduct) => (
    <DesignCard
      key={p.id}
      product={p}
      selected={selected?.id === p.id}
      onPreview={() => openVisualizer(p)}
      onAdd={() => openSizeDialog(p)}
    />
  );

  const chip = (value: WsCategory | "all", label: string, count: number) => {
    const on = cat === value;
    return (
      <button
        key={value}
        type="button"
        onClick={() => setCat(value)}
        aria-pressed={on}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full border px-4 py-1.5 text-[13px] font-medium transition-colors",
          on
            ? "border-transparent text-white"
            : "border-zinc-300 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800",
        )}
        style={on ? { backgroundColor: "var(--ws-accent)" } : undefined}
      >
        {label}
        <span className={cn("text-[11px] tabular-nums", on ? "text-white/75" : "text-zinc-400")}>{count}</span>
      </button>
    );
  };

  return (
    <section id={GALLERY_ID} className="mx-auto max-w-[1280px] scroll-mt-24 px-6 py-14 lg:py-20">
      <div className="mb-4 flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h2 className="text-[28px] font-bold tracking-tight text-zinc-900 dark:text-zinc-100 lg:text-[36px]">Designs</h2>
        <span className="text-[13px] text-zinc-500">
          Priced per square foot · {rules.minSqft} sq ft minimum per panel
        </span>
      </div>

      <div className="mb-6 flex flex-wrap gap-2" role="toolbar" aria-label="Filter designs by type">
        {chip("all", "All", products.length)}
        {families.map((f) => chip(f.value, f.label, f.designs.length))}
      </div>

      {families.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-300 py-16 text-center text-sm text-zinc-500 dark:border-zinc-700">
          No designs available yet.
        </div>
      ) : active ? (
        <div>
          <p className="mb-5 max-w-[70ch] text-[14px] text-zinc-600 dark:text-zinc-400">
            <span className="font-semibold text-zinc-900 dark:text-zinc-100">{active.label}.</span> {FAMILY_COPY[active.value].line}{" "}
            {active.designs.length} designs from {money(Math.min(...active.designs.map((p) => p.price_per_sqft)))} / sq ft.
          </p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{active.designs.map(card)}</div>
        </div>
      ) : (
        <div className="space-y-12">
          {families.map((f) => {
            const more = f.designs.length - ROW_SIZE;
            return (
              <div key={f.value}>
                <DesignSlider
                  header={
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                      <h3 className="text-[19px] font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">{f.label}</h3>
                      <span className="text-[13px] text-zinc-500">
                        {f.designs.length} designs · from {money(Math.min(...f.designs.map((p) => p.price_per_sqft)))} / sq ft
                      </span>
                      <button
                        type="button"
                        onClick={() => setCat(f.value)}
                        className="group inline-flex items-center gap-1 text-[13px] font-medium text-zinc-700 underline-offset-4 hover:text-zinc-950 hover:underline dark:text-zinc-300 dark:hover:text-white"
                      >
                        See all
                        <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
                      </button>
                    </div>
                  }
                >
                  {f.designs.slice(0, ROW_SIZE).map(card)}
                  {more > 0 && (
                    <button
                      type="button"
                      onClick={() => setCat(f.value)}
                      className="ws-card flex min-h-[260px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-zinc-300 text-center text-zinc-600 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-900"
                    >
                      <span className="text-[28px] font-bold tracking-tight text-zinc-900 dark:text-zinc-100">+{more}</span>
                      <span className="inline-flex items-center gap-1 text-[13px] font-medium">
                        See all {f.designs.length}
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                      </span>
                    </button>
                  )}
                </DesignSlider>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
