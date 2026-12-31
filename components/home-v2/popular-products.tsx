"use client";

import Link from "next/link";
import { useRef, useState } from "react";

import { cx, h2, sectionY, snapRow, wrap } from "@/components/home-v2/ui";
import type { V2Popular } from "@/lib/home/home-v2";

/** "From $4.99" → "$4.99+" (the mockup's compact price). */
const shortPrice = (p: string | null) => (p ? `${p.replace(/^From\s+/i, "")}+` : null);

/**
 * Popular products as a swipeable row with filter chips and arrows. Same list
 * as the current homepage (staff-Featured first, else the default picks).
 */
export function PopularProducts({ products }: { products: V2Popular[] }) {
  const [filter, setFilter] = useState("All");
  const row = useRef<HTMLDivElement>(null);
  if (!products.length) return null;

  const filters = ["All", ...Array.from(new Set(products.map((p) => p.filter)))];
  const shown = filter === "All" ? products : products.filter((p) => p.filter === filter);
  const scroll = (dir: 1 | -1) => row.current?.scrollBy({ left: dir * Math.max(320, row.current.clientWidth * 0.8), behavior: "smooth" });

  return (
    <section className={cx(wrap, sectionY)}>
      <div className="mb-7 flex flex-wrap items-end justify-between gap-x-6 gap-y-[18px]">
        <h2 className={h2}>Popular products</h2>
        <div className="flex min-w-0 max-w-full items-center gap-3.5">
          {filters.length > 2 && (
            <div className={cx(snapRow, "gap-1.5 p-0")} role="group" aria-label="Filter products">
              {filters.map((f) => (
                <button
                  key={f}
                  type="button"
                  aria-pressed={f === filter}
                  onClick={() => {
                    setFilter(f);
                    row.current?.scrollTo({ left: 0 });
                  }}
                  className={cx(
                    "min-h-[44px] rounded-[9px] border-2 px-4 text-sm font-semibold transition-colors",
                    f === filter
                      ? "border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-900"
                      : "border-zinc-300 bg-white text-zinc-900 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100",
                  )}
                >
                  {f}
                </button>
              ))}
            </div>
          )}
          <div className="hidden gap-1.5 md:flex">
            {([-1, 1] as const).map((dir) => (
              <button
                key={dir}
                type="button"
                onClick={() => scroll(dir)}
                aria-label={dir < 0 ? "Previous products" : "More products"}
                className="h-11 w-11 rounded-[9px] border-2 border-zinc-900 bg-white font-bold text-zinc-900 hover:bg-zinc-50 dark:border-zinc-500 dark:bg-zinc-900 dark:text-white"
              >
                {dir < 0 ? "←" : "→"}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div ref={row} className={snapRow}>
        {shown.map((p) => (
          <div key={p.slug} className="group relative w-[min(300px,74vw)]">
            <Link href={p.href} className="block">
              <span className="block overflow-hidden rounded-[14px] bg-zinc-100 dark:bg-zinc-800">
                {p.image ? (
                  // eslint-disable-next-line @next/next/no-img-element -- remote catalog photos
                  <img
                    src={p.image}
                    alt={p.name}
                    loading="lazy"
                    className="block aspect-[10/9] w-full object-cover transition-transform duration-500 ease-[cubic-bezier(.2,.7,.2,1)] group-hover:scale-105"
                  />
                ) : (
                  <span className="block aspect-[10/9] w-full" />
                )}
              </span>
              <span className="mt-3.5 flex justify-between gap-3 text-base">
                <strong>{p.name}</strong>
                {p.price && <span className="whitespace-nowrap">{shortPrice(p.price)}</span>}
              </span>
            </Link>
            <a
              href={p.designHref ?? p.href}
              className="inline-flex min-h-[44px] items-center text-[15px] font-semibold underline underline-offset-4 hover:decoration-2"
            >
              {p.designHref ? "Customize" : "View product"}
              <span className="sr-only"> {p.name}</span>
            </a>
          </div>
        ))}
      </div>
    </section>
  );
}
