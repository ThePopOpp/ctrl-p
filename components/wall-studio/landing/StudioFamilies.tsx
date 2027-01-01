import { ArrowRight, Camera } from "lucide-react";

import type { Family } from "@/components/wall-studio/landing/families";
import { SectionHeading, WS_CONTAINER } from "@/components/wall-studio/landing/SectionHeading";
import { PreviewDesignButton, ShowFamilyButton, StudioActionButton } from "@/components/wall-studio/landing/StudioActions";
import { cn } from "@/lib/utils";
import { money } from "@/lib/wall-studio/pricing";

const SLICES = 4;

/** "Acoustic Slat · Shou Sugi Ban" → "Shou Sugi Ban"; names without a dot stay whole. */
function shortName(name: string): string {
  const i = name.lastIndexOf(" · ");
  return i === -1 ? name : name.slice(i + 3);
}

/** Every product family at a glance: a swatch strip of real designs, what it is, price, and ways in. */
export function StudioFamilies({ families }: { families: Family[] }) {
  if (!families.length) return null;
  const total = families.reduce((n, f) => n + f.count, 0);

  return (
    <section aria-labelledby="ws-families-title" className={cn(WS_CONTAINER, "py-14 lg:py-20")}>
      <SectionHeading
        eyebrow={`${families.length} finishes · ${total} designs`}
        title={<span id="ws-families-title">Every kind of wall, in one studio</span>}
        intro="Wallpaper, wall wraps, wall panels, Roman clay, Venetian plaster, cladding and window film. Tap any swatch to see it on your own wall, or open a family to browse every design."
      />

      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {families.map((f) => (
          <article
            key={f.category}
            className="flex flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white transition-shadow duration-300 hover:shadow-lg dark:border-zinc-800 dark:bg-zinc-900 dark:hover:shadow-black/40"
          >
            {/* Swatch strip: each slice is a real design; hover widens it and names it. */}
            <div className="relative flex h-[168px] gap-px bg-zinc-200 dark:bg-zinc-800">
              {f.designs.slice(0, SLICES).map((p) => (
                <PreviewDesignButton
                  key={p.id}
                  productId={p.id}
                  aria-label={`Preview ${p.name} on your wall`}
                  title={p.name}
                  className="group/slice relative min-w-0 flex-1 overflow-hidden transition-[flex-grow] duration-500 ease-out hover:grow-[2.6] focus-visible:grow-[2.6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white motion-reduce:transition-none"
                  swatchSize={90}
                >
                  <span className="pointer-events-none absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/70 to-transparent px-2 pb-1.5 pt-5 text-left text-[11px] font-medium text-white opacity-0 transition-opacity duration-300 group-hover/slice:opacity-100 group-focus-visible/slice:opacity-100 [@media(hover:none)]:opacity-100">
                    {shortName(p.name)}
                  </span>
                </PreviewDesignButton>
              ))}
              <span className="pointer-events-none absolute left-3 top-3 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-semibold text-zinc-900 shadow-sm backdrop-blur dark:bg-zinc-950/85 dark:text-zinc-100">
                {f.count} {f.count === 1 ? "design" : "designs"}
              </span>
            </div>

            <div className="flex flex-1 flex-col px-5 pb-5 pt-4">
              <h3 className="text-[18px] font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">{f.label}</h3>
              <p className="mt-1.5 text-[13.5px] leading-snug text-zinc-600 dark:text-zinc-400">{f.line}</p>
              <ul className="mt-3 flex flex-wrap gap-1.5" aria-label={`${f.label} styles`}>
                {f.includes.map((t) => (
                  <li
                    key={t}
                    className="rounded-full bg-zinc-100 px-2 py-0.5 text-[11.5px] text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
                  >
                    {t}
                  </li>
                ))}
              </ul>

              <div className="mt-auto pt-4">
                <p className="mb-3 text-[13px] text-zinc-500">
                  from{" "}
                  <strong className="text-[15px] font-semibold text-zinc-900 dark:text-zinc-100">{money(f.fromPrice)}</strong>
                  {" "}/ sq ft
                  <span className="mx-1.5 text-zinc-300 dark:text-zinc-700">·</span>
                  install from {money(f.installRate)}
                </p>
                <div className="flex items-center justify-between gap-3">
                  <PreviewDesignButton
                    productId={f.designs[0].id}
                    className="inline-flex items-center justify-center rounded-md px-3.5 py-2 text-[13px] font-semibold text-white transition-opacity hover:opacity-90"
                    style={{ backgroundColor: "var(--ws-accent)" }}
                  >
                    Preview on your wall
                  </PreviewDesignButton>
                  <ShowFamilyButton
                    category={f.category}
                    aria-label={`See all ${f.count} ${f.label} designs`}
                    className="group/all inline-flex shrink-0 items-center gap-1 text-[13px] font-medium text-zinc-700 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-white"
                  >
                    All {f.count}
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover/all:translate-x-0.5" aria-hidden />
                  </ShowFamilyButton>
                </div>
              </div>
            </div>
          </article>
        ))}

        {/* Fills the grid's last cell: the way into the visualizer for the undecided. */}
        <div className="flex flex-col justify-between gap-6 rounded-2xl bg-zinc-900 p-6 text-white dark:bg-zinc-800/70">
          <div>
            <span className="grid h-10 w-10 place-items-center rounded-full bg-white/10">
              <Camera className="h-5 w-5" strokeWidth={1.75} aria-hidden />
            </span>
            <h3 className="mt-4 text-[20px] font-semibold leading-tight tracking-tight">Not sure yet? Try them all on your wall.</h3>
            <p className="mt-2 text-[13.5px] leading-relaxed text-zinc-300">
              Snap or upload a photo, or start from a sample room, then flip between finishes until one feels right.
            </p>
          </div>
          <StudioActionButton
            action="visualize"
            className="inline-flex items-center justify-center gap-2 self-start rounded-md bg-white px-4 py-2.5 text-[14px] font-semibold text-zinc-900 transition-colors hover:bg-zinc-100"
          >
            Try the visualizer
            <ArrowRight className="h-4 w-4" aria-hidden />
          </StudioActionButton>
        </div>
      </div>
    </section>
  );
}
