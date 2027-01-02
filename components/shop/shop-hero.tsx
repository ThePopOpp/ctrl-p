// The shop's top section (/shop and /shop/category/<key>): title, one-line
// description, product count and calls to action beside a few of the
// category's product photos floating over a lime glow. Server component; the
// motion is CSS only (shop-hero.module.css) and stops for reduced-motion users.

import type { CSSProperties } from "react";
import Link from "next/link";
import { ArrowDown, Check, ChevronRight } from "lucide-react";

import { cn } from "@/lib/utils";
import styles from "@/components/shop/shop-hero.module.css";

export type HeroCrumb = { label: string; href?: string };
export type HeroPhoto = { src: string; alt: string };

type Props = {
  heading: string;
  blurb: string;
  count: number;
  crumbs: HeroCrumb[];
  photos: HeroPhoto[];
};

// Where each floating tile sits, its tilt, and when it arrives.
const TILE_LAYOUT = [
  { className: "left-[4%] top-[8%] w-[46%]", r: "-6deg", delay: "0.15s", float: "7s" },
  { className: "right-[2%] top-0 w-[40%]", r: "5deg", delay: "0.3s", float: "8s" },
  { className: "left-[24%] bottom-[2%] w-[42%]", r: "3deg", delay: "0.45s", float: "6.5s" },
  { className: "right-0 bottom-[16%] w-[30%]", r: "-4deg", delay: "0.6s", float: "7.5s" },
];

// Shown when a category has fewer than two photos: blank "prints" in brand tones.
const PLACEHOLDER_TONES = [
  "bg-brand-lime",
  "bg-zinc-900 dark:bg-zinc-100",
  "bg-white dark:bg-zinc-800",
  "bg-zinc-200 dark:bg-zinc-700",
];

const POINTS = ["Instant online pricing", "Design online or upload art", "Custom sizes on request"];

export function ShopHero({ heading, blurb, count, crumbs, photos }: Props) {
  const words = heading.split(" ");
  const last = words.pop() ?? heading;
  const lead = words.join(" ");
  const tiles = photos.length >= 2 ? photos.slice(0, 4) : null;

  return (
    <section className="relative isolate overflow-hidden border-b border-zinc-200 bg-zinc-50 text-zinc-900 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100">
      <div aria-hidden className={styles.dots} />
      <div aria-hidden className={styles.glow} />

      <div className="relative mx-auto grid w-full max-w-[1280px] items-center gap-10 px-6 py-10 sm:py-12 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:py-14">
        <div>
          <nav aria-label="Breadcrumb" className={cn(styles.fadeUp, "mb-5 flex flex-wrap items-center gap-1 text-sm text-zinc-500 dark:text-zinc-400")}>
            {crumbs.map((c, i) => (
              <span key={`${c.label}-${i}`} className="inline-flex items-center gap-1">
                {i > 0 && <ChevronRight aria-hidden className="h-3.5 w-3.5 opacity-60" />}
                {c.href ? (
                  <Link href={c.href} className="transition-colors hover:text-zinc-900 dark:hover:text-zinc-100">
                    {c.label}
                  </Link>
                ) : (
                  <span aria-current="page" className="text-zinc-900 dark:text-zinc-100">
                    {c.label}
                  </span>
                )}
              </span>
            ))}
          </nav>

          <div
            className={cn(styles.fadeUp, "mb-4 inline-flex items-center gap-2 rounded-full border border-zinc-200 bg-white/80 px-3 py-1 text-xs font-semibold backdrop-blur dark:border-zinc-700 dark:bg-zinc-900/80")}
            style={{ "--delay": "0.05s" } as CSSProperties}
          >
            <span aria-hidden className={cn(styles.pulse, "h-2 w-2 rounded-full bg-brand-lime ring-2 ring-brand-lime/30")} />
            {count} {count === 1 ? "product" : "products"}
          </div>

          <h1 className={cn(styles.fadeUp, "m-0 text-[clamp(36px,5.2vw,64px)] font-extrabold leading-[0.95] tracking-[-0.04em]")} style={{ "--delay": "0.1s" } as CSSProperties}>
            {lead && <>{lead} </>}
            <span className="relative z-0 inline-block whitespace-nowrap">
              {last}
              <span aria-hidden className={cn(styles.mark, "dark:opacity-80")} />
            </span>
          </h1>

          <p className={cn(styles.fadeUp, "mt-4 max-w-[34em] text-base text-zinc-600 sm:text-lg dark:text-zinc-400")} style={{ "--delay": "0.18s" } as CSSProperties}>
            {blurb}
          </p>

          <div className={cn(styles.fadeUp, "mt-7 flex flex-wrap gap-3")} style={{ "--delay": "0.26s" } as CSSProperties}>
            <a
              href="#products"
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-[10px] bg-zinc-900 px-5 text-[15px] font-bold text-white transition-colors hover:bg-zinc-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime focus-visible:ring-offset-2 dark:bg-brand-lime dark:text-zinc-900 dark:hover:bg-[#c5ff4d] dark:focus-visible:ring-offset-zinc-950"
            >
              Shop {count === 1 ? "the product" : `${count} products`}
              <ArrowDown aria-hidden className="h-4 w-4" />
            </a>
            <Link
              href="/contact"
              className="inline-flex min-h-[46px] items-center justify-center rounded-[10px] border-2 border-zinc-900 bg-transparent px-5 text-[15px] font-bold transition-colors hover:bg-zinc-900 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime dark:border-zinc-100 dark:hover:bg-zinc-100 dark:hover:text-zinc-900"
            >
              Get a custom quote
            </Link>
          </div>

          <ul className={cn(styles.fadeUp, "mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm text-zinc-600 dark:text-zinc-400")} style={{ "--delay": "0.34s" } as CSSProperties}>
            {POINTS.map((p) => (
              <li key={p} className="inline-flex items-center gap-1.5">
                <Check aria-hidden className="h-4 w-4 text-zinc-900 dark:text-brand-lime" />
                {p}
              </li>
            ))}
          </ul>
        </div>

        <div aria-hidden className="relative hidden h-[320px] lg:block xl:h-[340px]">
          {(tiles ?? PLACEHOLDER_TONES).map((t, i) => {
            const layout = TILE_LAYOUT[i];
            return (
              <div
                key={i}
                className={cn(styles.tile, "absolute", layout.className)}
                style={{ "--r": layout.r, "--delay": layout.delay, "--float": layout.float } as CSSProperties}
              >
                <div className="rounded-2xl border border-zinc-200 bg-white p-1.5 shadow-[0_18px_40px_-18px_rgba(0,0,0,0.35)] dark:border-zinc-700 dark:bg-zinc-900">
                  {typeof t === "string" ? (
                    <div className={cn("aspect-[4/3] rounded-xl", t)} />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={t.src} alt="" loading="lazy" decoding="async" className="aspect-[4/3] w-full rounded-xl object-cover" />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
