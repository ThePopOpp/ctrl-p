"use client";

import { Children, useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { cn } from "@/lib/utils";

export type CardSliderProps = {
  /** One child per card. */
  children: React.ReactNode;
  /** Accessible name for the carousel ("Our values"). */
  label: string;
  /** Left side of the control row (usually the section heading). */
  header?: React.ReactNode;
  className?: string;
};

/**
 * Horizontal multi-card slider: native scroll with scroll-snap (touch and
 * trackpad swipe), prev/next buttons, arrow keys on the focused track, and a
 * lime progress bar. Cards: ~1.15 per view on phones, 2 on tablets, 3 on desktop.
 */
export function CardSlider({ children, label, header, className }: CardSliderProps) {
  const trackRef = useRef<HTMLUListElement>(null);
  const items = Children.toArray(children);
  // Before the first measure: assume three cards in view (the desktop layout).
  const [progress, setProgress] = useState(() => ({ start: 0, size: Math.min(1, 3 / Math.max(1, items.length)) }));
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(false);

  const measure = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    const max = track.scrollWidth - track.clientWidth;
    const size = track.scrollWidth > 0 ? track.clientWidth / track.scrollWidth : 1;
    const ratio = max > 0 ? track.scrollLeft / max : 0;
    setProgress({ size, start: ratio * (1 - size) });
    setAtStart(track.scrollLeft <= 2);
    setAtEnd(track.scrollLeft >= max - 2);
  }, []);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    measure();
    track.addEventListener("scroll", measure, { passive: true });
    const ro = new ResizeObserver(measure);
    ro.observe(track);
    return () => {
      track.removeEventListener("scroll", measure);
      ro.disconnect();
    };
  }, [measure]);

  const slideBy = useCallback((dir: 1 | -1) => {
    const track = trackRef.current;
    if (!track) return;
    const card = track.querySelector<HTMLElement>("li");
    const gap = parseFloat(getComputedStyle(track).columnGap) || 20;
    const amount = card ? card.getBoundingClientRect().width + gap : track.clientWidth * 0.8;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    track.scrollBy({ left: dir * amount, behavior: reduce ? "auto" : "smooth" });
  }, []);

  function onKeyDown(e: React.KeyboardEvent<HTMLUListElement>) {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      slideBy(1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      slideBy(-1);
    }
  }

  const btn =
    "grid h-11 w-11 place-items-center rounded-full border-2 border-zinc-300 bg-white text-zinc-900 transition-colors hover:border-zinc-900 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-zinc-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 focus-visible:ring-offset-2 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:border-zinc-300 dark:focus-visible:ring-white dark:focus-visible:ring-offset-zinc-950";

  return (
    <div className={className} role="region" aria-roledescription="carousel" aria-label={label}>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-6">
        <div className="min-w-0">{header}</div>
        <div className="flex items-center gap-2">
          <button type="button" className={btn} onClick={() => slideBy(-1)} disabled={atStart} aria-label="Previous cards">
            <ChevronLeft className="h-5 w-5" aria-hidden />
          </button>
          <button type="button" className={btn} onClick={() => slideBy(1)} disabled={atEnd} aria-label="Next cards">
            <ChevronRight className="h-5 w-5" aria-hidden />
          </button>
        </div>
      </div>

      <ul
        ref={trackRef}
        tabIndex={0}
        onKeyDown={onKeyDown}
        aria-label={`${label}: use the arrow keys to scroll`}
        className="-mx-6 flex snap-x snap-mandatory scroll-px-6 gap-5 overflow-x-auto px-6 pb-2 [scrollbar-width:none] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-zinc-900/30 dark:focus-visible:ring-white/30 [&::-webkit-scrollbar]:hidden"
      >
        {items.map((child, i) => (
          <li
            key={i}
            aria-roledescription="slide"
            aria-label={`${i + 1} of ${items.length}`}
            className="flex shrink-0 basis-[86%] snap-start sm:basis-[calc((100%-1.25rem)/2)] lg:basis-[calc((100%-2.5rem)/3)] [&>*]:w-full"
          >
            {child}
          </li>
        ))}
      </ul>

      {/* Progress: thumb width = visible share of the row, position = scroll position. */}
      <div className="mt-8 flex items-center gap-4" aria-hidden>
        <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
          <div
            className={cn(
              "absolute inset-y-0 rounded-full bg-[#aeff00] shadow-[inset_0_0_0_1px_rgba(24,24,27,0.55)] transition-[left,width] duration-150 motion-reduce:transition-none dark:shadow-none",
            )}
            style={{ left: `${progress.start * 100}%`, width: `${progress.size * 100}%` }}
          />
        </div>
      </div>
    </div>
  );
}
