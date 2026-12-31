"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Pause, Play } from "lucide-react";

import { PHONE, cx, ghostBtn, keyBtn, wrap } from "@/components/home-v2/ui";

export type HeroSlide = {
  key: string;
  /** Tab label. */
  tab: string;
  title: string;
  /** "From $4.99", "Free quote". */
  note: string;
  image: string | null;
  cta: { label: string; href: string };
};

const SLIDE_MS = 5000;

/** Big headline on the left, a crossfading product slideshow on the right. */
export function HeroV2({ slides }: { slides: HeroSlide[] }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  // Respect reduced motion: no autoplay, the tabs still switch slides.
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setPaused(true);
  }, []);

  useEffect(() => {
    if (paused || slides.length < 2) return;
    const t = setTimeout(() => setIndex((i) => (i + 1) % slides.length), SLIDE_MS);
    return () => clearTimeout(t);
  }, [index, paused, slides.length]);

  const slide = slides[index] ?? null;

  return (
    <section
      className="border-b border-zinc-200 bg-[#f8f9f6] [--grid:#e9ebe4] dark:border-zinc-800 dark:bg-zinc-900 dark:[--grid:rgba(255,255,255,0.05)]"
      style={{
        backgroundImage: "linear-gradient(var(--grid) 1px, transparent 1px), linear-gradient(90deg, var(--grid) 1px, transparent 1px)",
        backgroundSize: "32px 32px",
      }}
    >
      <div className={cx(wrap, "grid items-center gap-[clamp(36px,5vw,72px)] pb-[clamp(40px,4vw,56px)] pt-[clamp(36px,4vw,56px)] lg:grid-cols-2")}>
        <div className="min-w-0">
          <h1 className="m-0 text-[clamp(44px,5.6vw,80px)] font-extrabold leading-none tracking-[-0.04em] [text-wrap:balance]">
            Prints, signs, wraps &amp; designs. <span className="text-zinc-500 dark:text-zinc-400">Done right.</span>
          </h1>
          <p className="mb-0 mt-6 max-w-[31em] text-[clamp(17px,1.4vw,20px)] text-zinc-700 [text-wrap:pretty] dark:text-zinc-300">
            Design it online, see your price as you go, and we print, ship or install it from our shop in Chandler.
          </p>
          <div className="mt-8 flex flex-wrap gap-x-4 gap-y-3.5">
            <a href="#customize" className={keyBtn()}>Design yours</a>
            <Link href="/shop" className={ghostBtn()}>Upload artwork</Link>
          </div>
          <p className="mb-0 mt-[22px] text-[15px] text-zinc-600 dark:text-zinc-400">
            Not sure what you need?{" "}
            <a href={PHONE.tel} className="font-semibold text-zinc-900 underline underline-offset-[3px] dark:text-white">Call {PHONE.label}</a>
          </p>
        </div>

        {slide && (
          <div className="min-w-0">
            <div className="overflow-hidden rounded-[18px] border border-zinc-300 bg-white shadow-[0_24px_48px_-28px_rgba(24,24,27,0.4)] dark:border-zinc-700 dark:bg-zinc-950">
              <div className="relative aspect-[4/3] overflow-hidden bg-zinc-200 dark:bg-zinc-800">
                {slides.map((s, i) =>
                  s.image ? (
                    // eslint-disable-next-line @next/next/no-img-element -- remote catalog photos, same as the current homepage
                    <img
                      key={s.key}
                      src={s.image}
                      alt={s.title}
                      aria-hidden={i !== index}
                      loading={i === 0 ? "eager" : "lazy"}
                      className={cx(
                        "absolute inset-0 h-full w-full object-cover transition-[opacity,transform] duration-[800ms,1400ms] ease-[cubic-bezier(.2,.7,.2,1)]",
                        i === index ? "scale-100 opacity-100" : "scale-[1.04] opacity-0",
                      )}
                    />
                  ) : null,
                )}
                {slides.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setPaused((p) => !p)}
                    aria-label={paused ? "Play slideshow" : "Pause slideshow"}
                    className="absolute right-3.5 top-3.5 grid h-11 w-11 place-items-center rounded-[10px] border border-zinc-300 bg-white text-zinc-900 hover:border-zinc-900"
                  >
                    {paused ? <Play className="h-3.5 w-3.5 fill-current" /> : <Pause className="h-3.5 w-3.5 fill-current" />}
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-3.5" aria-live="polite">
                <span className="text-lg">
                  <strong>{slide.title}</strong> <span className="text-zinc-600 dark:text-zinc-400">{slide.note}</span>
                </span>
                <Link href={slide.cta.href} className="inline-flex min-h-[44px] items-center text-[15px] font-semibold underline underline-offset-4">
                  {slide.cta.label}
                </Link>
              </div>
            </div>

            {slides.length > 1 && (
              <div className="mt-5 flex flex-wrap justify-center gap-2.5" role="group" aria-label="Choose a product">
                {slides.map((s, i) => (
                  <button
                    key={s.key}
                    type="button"
                    aria-pressed={i === index}
                    onClick={() => { setIndex(i); setPaused(true); }}
                    className={cx(
                      "min-h-[44px] rounded-[9px] border-2 border-zinc-900 px-[15px] text-sm font-semibold text-zinc-900 transition-colors",
                      i === index ? "bg-[#a8ff00] shadow-[3px_3px_0_#18181b]" : "bg-white hover:bg-zinc-50",
                    )}
                  >
                    {s.tab}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
