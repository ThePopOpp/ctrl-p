"use client";

import Link from "next/link";
import { useState } from "react";

import { cx, inkBtn, money, sectionY, wrap } from "@/components/home-v2/ui";
import type { V2Product } from "@/lib/home/home-v2";

export type Occasion = { key: string; label: string; products: V2Product[]; cta: { label: string; href: string } };

/** "I'm getting ready for…" — pick an occasion, see three products for it. */
export function Occasions({ occasions }: { occasions: Occasion[] }) {
  const [active, setActive] = useState(0);
  if (!occasions.length) return null;
  const occasion = occasions[active] ?? occasions[0];

  return (
    <section className={cx(wrap, sectionY, "grid gap-x-[60px] gap-y-9 lg:grid-cols-2")}>
      <div className="min-w-0">
        <h2 className="m-0 mb-6 text-xl font-bold leading-snug text-zinc-600 dark:text-zinc-400">I&apos;m getting ready for...</h2>
        <div className="flex flex-col items-start" role="group" aria-label="Occasions">
          {occasions.map((o, i) => (
            <button
              key={o.key}
              type="button"
              aria-pressed={i === active}
              onClick={() => setActive(i)}
              className={cx(
                "border-0 bg-transparent py-[7px] text-left text-[clamp(30px,3.7vw,52px)] font-extrabold leading-[1.1] tracking-[-0.035em] transition-colors",
                i === active ? "text-zinc-900" : "text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300",
              )}
            >
              <span className={cx("rounded-lg", i === active && "bg-[#a8ff00] px-3 [box-decoration-break:clone]")}>{o.label}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="flex min-w-0 flex-col gap-3.5" aria-live="polite">
        {occasion.products.map((p) => (
          <Link
            key={p.slug}
            href={p.href}
            className="group flex items-center gap-5 rounded-[14px] border-2 border-zinc-200 p-2.5 transition-colors hover:border-zinc-900 dark:border-zinc-800 dark:hover:border-zinc-400"
          >
            <span className="w-[clamp(104px,13vw,168px)] flex-none overflow-hidden rounded-lg bg-zinc-100 dark:bg-zinc-800">
              {p.image ? (
                // eslint-disable-next-line @next/next/no-img-element -- remote catalog photos
                <img src={p.image} alt="" loading="lazy" className="block aspect-[4/3] w-full object-cover transition-transform duration-500 group-hover:scale-105" />
              ) : (
                <span className="block aspect-[4/3] w-full" />
              )}
            </span>
            <span>
              <strong className="block text-lg leading-snug">{p.name}</strong>
              {p.price !== null && <span className="text-zinc-600 dark:text-zinc-400">From {money(p.price)}</span>}
            </span>
          </Link>
        ))}
        <Link href={occasion.cta.href} className={cx(inkBtn, "self-start")}>{occasion.cta.label}</Link>
      </div>
    </section>
  );
}
