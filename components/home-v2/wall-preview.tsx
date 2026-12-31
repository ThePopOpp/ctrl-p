"use client";

import Link from "next/link";
import { useState } from "react";

import { cx, h2, keyBtn, moneyCents, sectionY, wrap } from "@/components/home-v2/ui";
import type { V2WallDesign } from "@/lib/home/home-v2";

const tileStyle = (d: V2WallDesign, swatch = false) => ({
  backgroundImage: `url("${d.tile}")`,
  backgroundSize: d.repeat ? (swatch ? "46px" : "auto") : "100% 100%",
  backgroundPosition: d.repeat ? "0 0" : "center",
});

/** Illustrated living room (sofa, floor) drawn over the wall. */
function Room() {
  return (
    <svg viewBox="0 0 1000 440" preserveAspectRatio="xMidYMax slice" aria-hidden="true" className="absolute inset-0 h-full w-full">
      <ellipse cx="500" cy="408" rx="330" ry="14" fill="#7f6144" opacity=".5" />
      <g fill="#3b4a40">
        <rect x="270" y="250" width="460" height="110" rx="26" />
        <rect x="236" y="286" width="78" height="106" rx="24" />
        <rect x="686" y="286" width="78" height="106" rx="24" />
      </g>
      <g fill="#4c5e52">
        <rect x="308" y="318" width="188" height="48" rx="12" />
        <rect x="504" y="318" width="188" height="48" rx="12" />
      </g>
      <rect x="332" y="268" width="66" height="60" rx="10" fill="#e8dcc6" transform="rotate(-8 365 298)" />
      <rect x="606" y="268" width="66" height="60" rx="10" fill="#a8ff00" transform="rotate(7 639 298)" />
      <g fill="#2a2018">
        <rect x="268" y="390" width="10" height="18" />
        <rect x="722" y="390" width="10" height="18" />
      </g>
    </svg>
  );
}

/**
 * "See it on your wall before it ships." A before/after slider over a drawn
 * room, using Wall Studio's real designs and per-sq-ft prices. The button
 * opens Wall Studio, where customers use a photo of their own wall.
 */
export function WallPreview({ designs }: { designs: V2WallDesign[] }) {
  const [picked, setPicked] = useState(0);
  const [split, setSplit] = useState(38);
  if (!designs.length) return null;
  const design = designs[picked] ?? designs[0];

  return (
    <section className="bg-[#f1f3ec] dark:bg-zinc-900">
      <div className={cx(wrap, sectionY)}>
        <div className="mb-[30px] grid items-end gap-x-[60px] gap-y-4 lg:grid-cols-2">
          <h2 className={h2}>See it on your wall before it ships.</h2>
          <p className="m-0 text-lg text-zinc-700 dark:text-zinc-300">
            Snap a photo of your wall in Wall Studio, drop in a wallpaper, wrap or window film, then order it and book the install.
          </p>
        </div>

        <div className="relative h-[clamp(320px,34vw,480px)] overflow-hidden rounded-[18px] bg-[#e6e3dc]">
          <div className="absolute inset-x-0 bottom-[22%] top-0" style={{ ...tileStyle(design), clipPath: `inset(0 0 0 ${split}%)` }} />
          <div className="absolute inset-x-0 bottom-0 h-[22%] border-t-[10px] border-[#f7f5f0] bg-[#a98560]" />
          <Room />
          <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 -ml-0.5 w-1 bg-zinc-900" style={{ left: `${split}%` }}>
            <span className="absolute left-1/2 top-[40%] -m-[26px] grid h-[52px] w-[52px] place-items-center rounded-xl border-2 border-zinc-900 bg-[#a8ff00] text-lg font-extrabold text-zinc-900">↔</span>
          </div>
          <span className="absolute left-3.5 top-3.5 rounded-lg bg-white px-3 py-1.5 text-sm font-semibold text-zinc-900">Before</span>
          <span className="absolute right-3.5 top-3.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-sm font-semibold text-white">{design.name}</span>
          <input
            type="range"
            min={4}
            max={96}
            value={split}
            onChange={(e) => setSplit(Number(e.target.value))}
            aria-label="Slide to compare before and after"
            className="absolute inset-0 m-0 h-full w-full cursor-ew-resize opacity-0"
          />
        </div>

        <div className="mt-[22px] flex flex-wrap items-center justify-between gap-5">
          <div className="grid w-full grid-cols-2 gap-2.5 md:flex md:w-auto md:flex-wrap">
            {designs.map((d, i) => (
              <button
                key={d.slug}
                type="button"
                aria-pressed={i === picked}
                onClick={() => setPicked(i)}
                className={cx(
                  "flex min-h-[52px] items-center gap-2.5 rounded-[11px] border-2 bg-white py-[5px] pl-1.5 pr-3.5 text-left text-sm leading-tight text-zinc-900",
                  i === picked ? "border-zinc-900" : "border-zinc-300 hover:border-zinc-900",
                )}
              >
                <span className="h-[38px] w-10 flex-none rounded-md" style={tileStyle(d, true)} />
                <span>
                  <strong className="block">{d.name}</strong>
                  {moneyCents(d.pricePerSqft)} / sq ft
                </span>
              </button>
            ))}
          </div>
          <Link href="/studio" className={keyBtn()}>Try it on my wall</Link>
        </div>
      </div>
    </section>
  );
}
