"use client";

import Link from "next/link";
import { useState, type CSSProperties } from "react";

import { cx, h2, keyBtn, moneyCents, sectionY, wrap } from "@/components/home-v2/ui";
import type { V2WallDesign } from "@/lib/home/home-v2";

/**
 * The room photo is built from layers (public/home-v2/wall-scene, made from
 * docs/products/Wall Wraps/Wall Wrap Scene), bottom to top:
 *  1. room-bottom: the empty room (its own wall shading comes through the design);
 *  2. the wall layer: the chosen design, multiplied onto the wall;
 *  3. room-light: the window light from the owner's lighting render, kept to
 *     the back wall, screened on so dark wraps still catch the light (the bare
 *     photo already has it, so the "before" side skips this layer);
 *  4. room-shadow: the owner's shadow pass (black + alpha): the furniture's
 *     shadows on the wall and floor plus soft corner shading, on both sides;
 *  5. room-top: the furniture cut out on a transparent WebP.
 * The back wall faces the camera square-on, so the wall layer is a plain
 * rectangle, measured from the photo (2720×1530 original): x 81 → right edge,
 * y 49 (ceiling line) → 1227 (top of the skirting board).
 */
const WALL = { left: 2.98, top: 3.2, bottom: 19.8 } as const; // % of the photo

const SCENE = "/home-v2/wall-scene";
const photo = (name: string) => ({
  src: `${SCENE}/${name}.webp`,
  srcSet: `${SCENE}/${name}-960.webp 960w, ${SCENE}/${name}.webp 1920w`,
});
const BOTTOM = photo("room-bottom");
const TOP = photo("room-top");
const LIGHT = photo("room-light");
const SHADOW = photo("room-shadow");
const LAYER_SIZES = "(min-width: 1320px) 1280px, 100vw";

/** Pattern tiles keep a steady size on the wall: a 120px tile ≈ 1/12 of the wall's width. */
const tilePct = (d: V2WallDesign) => ((d.tileWidth ?? 120) / 14).toFixed(2);

function wallStyle(d: V2WallDesign): CSSProperties {
  return {
    left: `${WALL.left}%`,
    top: `${WALL.top}%`,
    right: 0,
    bottom: `${WALL.bottom}%`,
    backgroundImage: `url("${d.tile}")`,
    backgroundRepeat: d.repeat ? "repeat" : "no-repeat",
    backgroundSize: d.repeat ? `${tilePct(d)}% auto` : "cover",
    backgroundPosition: d.repeat ? "0 0" : "center",
    // Print on the wall, not over it: the photo's light and shadow show through.
    mixBlendMode: "multiply",
  };
}

function swatchStyle(d: V2WallDesign): CSSProperties {
  return {
    backgroundImage: `url("${d.tile}")`,
    backgroundSize: d.repeat ? `${Math.round((d.tileWidth ?? 120) * 0.4)}px` : "cover",
    backgroundPosition: d.repeat ? "0 0" : "center",
  };
}

const price = (d: V2WallDesign) =>
  d.pricePerSqft == null ? "Custom quote" : `${d.source === "sample" ? "from " : ""}${moneyCents(d.pricePerSqft)} / sq ft`;

/**
 * A 16:9 stage that always covers the frame (cropping the sides on phones),
 * so every layer inside lines up in the photo's own percentages.
 */
function Stage({ design }: { design: V2WallDesign | null }) {
  return (
    <div className="absolute left-1/2 top-1/2 aspect-[16/9] w-[max(100cqw,177.78cqh)] -translate-x-1/2 -translate-y-1/2 [isolation:isolate]">
      {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized local WebP layers that must stay pixel-aligned */}
      <img {...BOTTOM} sizes={LAYER_SIZES} alt="" className="absolute inset-0 h-full w-full" />
      {design ? (
        <>
          <div aria-hidden="true" className="absolute" style={wallStyle(design)} />
          {/* eslint-disable-next-line @next/next/no-img-element -- window-light layer, black where there is no extra light */}
          <img {...LIGHT} sizes={LAYER_SIZES} alt="" className="pointer-events-none absolute inset-0 h-full w-full mix-blend-screen" />
        </>
      ) : null}
      {/* eslint-disable-next-line @next/next/no-img-element -- shadow pass: black with alpha */}
      <img {...SHADOW} sizes={LAYER_SIZES} alt="" className="pointer-events-none absolute inset-0 h-full w-full" />
      {/* eslint-disable-next-line @next/next/no-img-element -- furniture cut-out over the wall layer */}
      <img {...TOP} sizes={LAYER_SIZES} alt="" className="pointer-events-none absolute inset-0 h-full w-full" />
    </div>
  );
}

const GROUPS = [
  { kind: "wrap", label: "Wall wraps" },
  { kind: "wallpaper", label: "Wallpaper" },
] as const;

/**
 * "See it on your wall before it ships." A before/after slider over a real
 * room photo: the bare wall on the left, the chosen Wall Studio wrap or
 * wallpaper on the right, with the furniture in front of it. The button opens
 * Wall Studio, where customers use a photo of their own wall.
 */
export function WallPreview({ designs }: { designs: V2WallDesign[] }) {
  const [picked, setPicked] = useState((designs.find((d) => d.kind === "wallpaper") ?? designs[0])?.slug ?? "");
  const [split, setSplit] = useState(32);
  if (!designs.length) return null;
  const design = designs.find((d) => d.slug === picked) ?? designs[0];
  const kindLabel = design.kind === "wrap" ? "Wall wrap" : "Wallpaper";

  return (
    <section className="bg-[#f1f3ec] dark:bg-zinc-900">
      <div className={cx(wrap, sectionY)}>
        <div className="mb-[30px] grid items-end gap-x-[60px] gap-y-4 lg:grid-cols-2">
          <h2 className={h2}>See it on your wall before it ships.</h2>
          <p className="m-0 text-lg text-zinc-700 dark:text-zinc-300">
            Snap a photo of your wall in Wall Studio, drop in a wallpaper, wrap or window film, then order it and book the install.
          </p>
        </div>

        <figure className="m-0">
          <div className="relative h-[clamp(300px,46vw,600px)] overflow-hidden rounded-[18px] bg-[#e6e3dc] [container-type:size]">
            <div
              role="img"
              aria-label={`Living room with a sofa, side table, olive tree and floor lamp. Left: the bare white wall. Right: the wall covered in ${design.name} (${kindLabel.toLowerCase()}).`}
              className="absolute inset-0"
            >
              <Stage design={design} />
              {/* Before: the same room with the bare wall, clipped to the left of the slider. */}
              <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}>
                <Stage design={null} />
              </div>
            </div>

            <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 -ml-0.5 w-1 bg-zinc-900" style={{ left: `${split}%` }}>
              <span className="absolute left-1/2 top-[40%] -m-[26px] grid h-[52px] w-[52px] place-items-center rounded-xl border-2 border-zinc-900 bg-[#a8ff00] text-lg font-extrabold text-zinc-900">↔</span>
            </div>
            <span aria-hidden="true" className="absolute left-3.5 top-3.5 rounded-lg bg-white px-3 py-1.5 text-sm font-semibold text-zinc-900">Before</span>
            <span aria-hidden="true" className="absolute right-3.5 top-3.5 max-w-[60%] truncate rounded-lg bg-zinc-900 px-3 py-1.5 text-sm font-semibold text-white">
              {design.name}
            </span>
            <input
              type="range"
              min={4}
              max={96}
              value={split}
              onChange={(e) => setSplit(Number(e.target.value))}
              aria-label="Slide to compare the bare wall with the design"
              aria-valuetext={`${split}% bare wall, ${100 - split}% ${design.name}`}
              className="absolute inset-0 m-0 h-full w-full cursor-ew-resize opacity-0"
            />
          </div>
        </figure>

        <div className="mt-[26px] grid gap-x-8 gap-y-6 lg:grid-cols-2">
          {GROUPS.map((g) => {
            const items = designs.filter((d) => d.kind === g.kind);
            if (!items.length) return null;
            const id = `wall-scene-${g.kind}`;
            return (
              <div key={g.kind} role="group" aria-labelledby={id} className="min-w-0">
                <h3 id={id} className="m-0 mb-2.5 text-sm font-bold uppercase tracking-[0.08em] text-zinc-600 dark:text-zinc-400">
                  {g.label} <span className="font-semibold normal-case tracking-normal">· {items.length}</span>
                </h3>
                <div className="-mx-5 flex snap-x snap-mandatory gap-2.5 overflow-x-auto scroll-px-5 px-5 pb-1 [scrollbar-width:none] md:mx-0 md:grid md:grid-cols-4 md:overflow-visible md:px-0 lg:grid-cols-2 [&::-webkit-scrollbar]:hidden">
                  {items.map((d) => (
                    <button
                      key={d.slug}
                      type="button"
                      aria-pressed={d.slug === design.slug}
                      onClick={() => setPicked(d.slug)}
                      className={cx(
                        "flex min-h-[56px] w-[188px] flex-none snap-start items-center gap-2.5 rounded-[11px] border-2 bg-white py-[5px] pl-1.5 pr-3 text-left text-sm leading-tight text-zinc-900 md:w-auto",
                        d.slug === design.slug ? "border-zinc-900" : "border-zinc-300 hover:border-zinc-900",
                      )}
                    >
                      <span aria-hidden="true" className="h-[42px] w-[42px] flex-none rounded-md border border-black/10" style={swatchStyle(d)} />
                      <span className="min-w-0">
                        <strong className="block">{d.name}</strong>
                        <span className="block whitespace-nowrap">{price(d)}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-[22px] flex flex-wrap items-center justify-between gap-x-5 gap-y-4">
          <p className="m-0 text-sm text-zinc-600 dark:text-zinc-400">
            Prices are per sq ft, printed. &ldquo;From&rdquo; prices are for custom designs; your quote depends on the art and the wall.
          </p>
          <Link href="/studio" className={keyBtn()}>Try it on my wall</Link>
        </div>
      </div>
    </section>
  );
}
