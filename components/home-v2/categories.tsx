import Link from "next/link";

import { cx, h2, sectionY, textLink, wrap } from "@/components/home-v2/ui";

export type CategoryTile = { key: string; title: string; href: string; image: string | null };

/** Four quick reassurances under the hero. Each matches a promise the site already makes (FAQ, cart). */
const TRUST = [
  { title: "Same-day pickup", body: "On select products in Chandler" },
  { title: "Free design review", body: "We check every file" },
  { title: "Print guarantee", body: "Or we reprint it free" },
  { title: "Ship or install", body: "Nationwide shipping, Arizona installs" },
];

export function TrustStrip() {
  return (
    <section className="border-b border-zinc-200 dark:border-zinc-800">
      <div className={cx(wrap, "grid grid-cols-2 gap-x-7 gap-y-5 py-[26px] text-sm text-zinc-600 dark:text-zinc-400 lg:grid-cols-4")}>
        {TRUST.map((t) => (
          <div key={t.title}>
            <strong className="block text-base text-zinc-900 dark:text-zinc-100">{t.title}</strong>
            {t.body}
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * "What are we printing?" bento: the first tile spans 2×2 on desktop; on
 * phones the tiles become a swipeable row.
 */
export function CategoryGrid({ tiles }: { tiles: CategoryTile[] }) {
  if (!tiles.length) return null;
  return (
    <section className={cx(wrap, sectionY)}>
      <div className="mb-[30px] flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <h2 className={h2}>What are we printing?</h2>
        <Link href="/shop" className={textLink}>Shop all products</Link>
      </div>
      <div
        className={cx(
          "-mx-5 flex snap-x snap-mandatory gap-4 overflow-x-auto px-5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
          "md:mx-0 md:grid md:auto-rows-[200px] md:grid-cols-4 md:overflow-visible md:px-0",
        )}
      >
        {tiles.map((t, i) => (
          <Link
            key={t.key}
            href={t.href}
            className={cx(
              "group relative block h-[300px] flex-[0_0_74%] snap-center overflow-hidden rounded-[14px] bg-zinc-200 dark:bg-zinc-800 md:h-auto",
              i === 0 && "md:col-span-2 md:row-span-2",
            )}
          >
            {t.image && (
              // eslint-disable-next-line @next/next/no-img-element -- remote catalog photos
              <img
                src={t.image}
                alt=""
                loading="lazy"
                className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 ease-[cubic-bezier(.2,.7,.2,1)] group-hover:scale-105"
              />
            )}
            <span className="absolute bottom-3 left-3 rounded-lg bg-white px-3.5 py-[9px] text-[15px] font-bold text-zinc-900">{t.title}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
