import Link from "next/link";

import { DesignPreview, PreviewFonts } from "@/components/templates/library-gallery";
import { cx, h2, sectionY, snapRow, textLink, wrap } from "@/components/home-v2/ui";
import type { LibraryPicks } from "@/lib/design/library-gallery";

/**
 * "Start from a design": a few templates and styles from the designer's
 * library (the same previews as /templates). Each opens the designer on a
 * fitting product with the design added as editable layers.
 */
export function DesignLibrary({ library }: { library: LibraryPicks }) {
  if (!library.cards.length) return null;
  return (
    <section className={cx(wrap, sectionY)} aria-labelledby="design-library">
      <PreviewFonts urls={library.fontUrls} />
      <div className="mb-[30px] flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div>
          <h2 id="design-library" className={h2}>Start from a design</h2>
          <p className="mb-0 mt-3 max-w-[38em] text-lg text-zinc-600 dark:text-zinc-400">
            {library.counts.templates} templates for real businesses and {library.counts.styles} styles from vintage to varsity. Change any word, color or font yourself, or ask AI Design to.
          </p>
        </div>
        <Link href="/templates" className={textLink}>See all templates &amp; styles</Link>
      </div>
      {/* Phones: a swipeable row like Best sellers (the next card peeks in). md and up: a 4-column grid. */}
      <div className={cx(snapRow, "md:grid md:grid-cols-4 md:gap-6 md:overflow-visible md:pb-0")}>
        {library.cards.map((card) => (
          <a
            key={`${card.kind}:${card.id}`}
            href={card.href}
            aria-label={`${card.name}: open this ${card.kind === "templates" ? "template" : "style"} in the designer`}
            className="group block w-[min(300px,74vw)] md:w-auto"
          >
            <div className="relative aspect-[4/3] overflow-hidden rounded-[14px] bg-[#e7eadf] dark:bg-zinc-800">
              <DesignPreview card={card} inset="inset-[9%]" />
            </div>
            <div className="mb-0.5 mt-3 truncate text-base font-semibold md:text-lg">{card.name}</div>
            <div className="truncate text-sm text-zinc-600 dark:text-zinc-400">
              {card.kind === "templates" ? "Template" : "Style"} · {card.categoryName}
            </div>
          </a>
        ))}
      </div>
    </section>
  );
}
