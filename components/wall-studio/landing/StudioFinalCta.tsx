import { ArrowRight } from "lucide-react";

import type { Family } from "@/components/wall-studio/landing/families";
import { WS_CONTAINER } from "@/components/wall-studio/landing/SectionHeading";
import { DesignSwatch, StudioActionButton } from "@/components/wall-studio/landing/StudioActions";
import { cn } from "@/lib/utils";

/** Closing call to action, over a slow-drifting band of one swatch per family. */
export function StudioFinalCta({ families }: { families: Family[] }) {
  const swatches = families.map((f) => f.designs[0]);

  return (
    <section aria-labelledby="ws-cta-title" className={cn(WS_CONTAINER, "py-14 lg:py-20")}>
      <div className="relative overflow-hidden rounded-3xl bg-zinc-900 text-white dark:bg-zinc-900 dark:ring-1 dark:ring-zinc-800">
        {/* Swatch band: decorative, one real design per family. */}
        {swatches.length > 0 && (
          <div aria-hidden className="absolute inset-y-0 right-0 hidden w-[46%] md:block">
            <div className="ws-cta-drift flex h-full gap-1.5 p-1.5">
              {swatches.map((p) => (
                <DesignSwatch key={p.id} productId={p.id} size={80} className="h-full min-w-0 flex-1 rounded-2xl" />
              ))}
            </div>
            <div className="absolute inset-0 bg-gradient-to-r from-zinc-900 via-zinc-900/40 to-transparent" />
          </div>
        )}

        <div className="relative max-w-[560px] px-7 py-12 sm:px-10 lg:py-16">
          <h2 id="ws-cta-title" className="text-[30px] font-bold leading-[1.08] tracking-tight lg:text-[40px]">
            Pick a wall. <span className="text-zinc-400">We&apos;ll handle the rest.</span>
          </h2>
          <p className="mt-4 max-w-[46ch] text-[15px] leading-relaxed text-zinc-300">
            Grab a photo of the wall you&apos;re thinking about, try every finish on it, and we&apos;ll install whichever one
            you pick.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <StudioActionButton
              action="visualize"
              className="group inline-flex items-center gap-2 rounded-md bg-white px-5 py-2.5 text-[15px] font-semibold text-zinc-900 transition-colors hover:bg-zinc-100"
            >
              Try the visualizer
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
            </StudioActionButton>
            <StudioActionButton
              action="booking"
              className="inline-flex items-center rounded-md border border-white/25 px-5 py-2.5 text-[15px] font-medium text-white transition-colors hover:bg-white/10"
            >
              Book installation
            </StudioActionButton>
          </div>
        </div>
      </div>
    </section>
  );
}
