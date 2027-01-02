"use client";

import Link from "next/link";
import { useState, type CSSProperties } from "react";
import { preload } from "react-dom";

import { cx, h2, keyBtn, moneyCents, sectionY, wrap } from "@/components/home-v2/ui";
import type { V2WallDesign } from "@/lib/home/wall-scene";
import { roomLayer, WALL_ROOMS, type RoomLayer, type WallRoom } from "@/lib/wall-studio/rooms";

/**
 * Each room photo is built from layers (lib/wall-studio/rooms, made from
 * docs/products/Wall Wraps/Wall Wrap Scene), bottom to top:
 *  1. room-bottom: the empty room (its own wall shading comes through the design);
 *  2. the wall layer: the chosen design, multiplied onto the back wall;
 *  3. room-light: the wall's light, screened on so dark wraps still catch it
 *     (the bare photo already has it, so the "before" side skips this layer);
 *  4. room-shadow: the owner's shadow pass (furniture shadows on the wall and
 *     floor, soft corner shading), on both sides;
 *  5. room-top: the furniture cut out on a transparent WebP.
 * Every back wall faces the camera square-on, so the wall layer is a plain
 * rectangle, measured from each photo (WallRoom.wall).
 */
const LAYER_SIZES = "(min-width: 1320px) 1280px, 100vw";
const layer = (room: WallRoom, name: RoomLayer) => ({ ...roomLayer(room, name), sizes: LAYER_SIZES });

/** Start fetching a room's layers before it's picked (hover / focus on its button). */
function warm(room: WallRoom) {
  for (const name of ["bottom", "top", "shadow", "light"] as const) {
    const l = roomLayer(room, name);
    preload(l.src, { as: "image", imageSrcSet: l.srcSet, imageSizes: LAYER_SIZES });
  }
}

/** Pattern tiles keep a steady size on the wall: a 120px tile ≈ 1/12 of the wall's width. */
const tilePct = (d: V2WallDesign) => ((d.tileWidth ?? 120) / 14).toFixed(2);

function wallStyle(room: WallRoom, d: V2WallDesign): CSSProperties {
  return {
    left: `${room.wall.left}%`,
    top: `${room.wall.top}%`,
    right: `${room.wall.right}%`,
    bottom: `${room.wall.bottom}%`,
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
    backgroundImage: `url("${d.swatch}")`,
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
function Stage({ room, design }: { room: WallRoom; design: V2WallDesign | null }) {
  return (
    <div className="absolute left-1/2 top-1/2 aspect-[16/9] w-[max(100cqw,177.78cqh)] -translate-x-1/2 -translate-y-1/2 [isolation:isolate]">
      {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized local WebP layers that must stay pixel-aligned */}
      <img {...layer(room, "bottom")} alt="" className="absolute inset-0 h-full w-full" />
      {design ? (
        <>
          <div aria-hidden="true" className="absolute" style={wallStyle(room, design)} />
          {/* eslint-disable-next-line @next/next/no-img-element -- wall-light layer, black where there is no extra light */}
          <img {...layer(room, "light")} alt="" className="pointer-events-none absolute inset-0 h-full w-full mix-blend-screen" />
        </>
      ) : null}
      {/* eslint-disable-next-line @next/next/no-img-element -- shadow pass: black + alpha, or grey multiplied on */}
      <img {...layer(room, "shadow")} alt="" className={cx("pointer-events-none absolute inset-0 h-full w-full", room.shadow === "multiply" && "mix-blend-multiply")} />
      {/* eslint-disable-next-line @next/next/no-img-element -- furniture cut-out over the wall layer */}
      <img {...layer(room, "top")} alt="" className="pointer-events-none absolute inset-0 h-full w-full" />
    </div>
  );
}

const GROUPS = [
  { kind: "wrap", label: "Wall wraps" },
  { kind: "wallpaper", label: "Wallpaper" },
] as const;

/**
 * "See it on your wall before it ships." A before/after slider over a real
 * room photo (four rooms to pick from): the bare wall on the left, the chosen
 * wrap or wallpaper on the right, with the furniture in front of it. Each room
 * opens on a design that suits it until the shopper picks one; their pick then
 * follows them from room to room. The button opens Wall Studio, where
 * customers use a photo of their own wall.
 */
export function WallPreview({ designs }: { designs: V2WallDesign[] }) {
  const [roomId, setRoomId] = useState(WALL_ROOMS[0].id);
  const [picked, setPicked] = useState<string | null>(null);
  const [split, setSplit] = useState(32);
  if (!designs.length) return null;
  const room = WALL_ROOMS.find((r) => r.id === roomId) ?? WALL_ROOMS[0];
  const design =
    designs.find((d) => d.slug === picked) ??
    designs.find((d) => d.slug === room.suggest) ??
    designs.find((d) => d.kind === "wallpaper") ??
    designs[0];
  const kindLabel = design.kind === "wrap" ? "Wall wrap" : "Wallpaper";

  return (
    <section className="bg-[#f3f4f6] dark:bg-zinc-900">
      <div className={cx(wrap, sectionY)}>
        <div className="mb-[30px] grid items-end gap-x-[60px] gap-y-4 lg:grid-cols-2">
          <h2 className={h2}>See it on your wall before it ships.</h2>
          <p className="m-0 text-lg text-zinc-700 dark:text-zinc-300">
            Snap a photo of your wall in Wall Studio, drop in a wallpaper, wrap or window film, then order it and book the install.
          </p>
        </div>

        <figure className="m-0">
          <div className="relative h-[clamp(300px,46vw,600px)] overflow-hidden rounded-[18px] bg-[#ecedef] dark:bg-zinc-800 [container-type:size]">
            <div
              role="img"
              aria-label={`${room.alt}. Left: the bare wall. Right: the wall covered in ${design.name} (${kindLabel.toLowerCase()}).`}
              className="absolute inset-0"
            >
              <Stage room={room} design={design} />
              {/* Before: the same room with the bare wall, clipped to the left of the slider. */}
              <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}>
                <Stage room={room} design={null} />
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

        <div role="group" aria-labelledby="wall-scene-room" className="mt-[22px]">
          <h3 id="wall-scene-room" className="m-0 mb-2.5 text-sm font-bold uppercase tracking-[0.08em] text-zinc-600 dark:text-zinc-400">
            Room
          </h3>
          <div className="grid grid-cols-4 gap-2 sm:flex sm:gap-2.5">
            {WALL_ROOMS.map((r) => (
              <button
                key={r.id}
                type="button"
                aria-pressed={r.id === room.id}
                onClick={() => setRoomId(r.id)}
                onPointerEnter={() => warm(r)}
                onFocus={() => warm(r)}
                className={cx(
                  "flex min-w-0 flex-col gap-1 rounded-[11px] border-2 bg-white p-1 text-left text-xs font-semibold leading-tight text-zinc-900 sm:w-[150px] sm:p-1.5 sm:text-sm",
                  r.id === room.id ? "border-zinc-900 dark:border-[#a8ff00]" : "border-zinc-300 hover:border-zinc-900 dark:hover:border-zinc-400",
                )}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- 320×180 local WebP preview */}
                <img src={r.thumb} alt="" width={320} height={180} loading="lazy" className="aspect-video w-full rounded-md object-cover" />
                <span className="px-0.5 sm:truncate">{r.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="mt-[26px] grid gap-x-8 gap-y-6 lg:grid-cols-[3fr_2fr]">
          {GROUPS.map((g) => {
            const items = designs.filter((d) => d.kind === g.kind);
            if (!items.length) return null;
            const id = `wall-scene-${g.kind}`;
            return (
              <div key={g.kind} role="group" aria-labelledby={id} className="min-w-0">
                <h3 id={id} className="m-0 mb-2.5 text-sm font-bold uppercase tracking-[0.08em] text-zinc-600 dark:text-zinc-400">
                  {g.label} <span className="font-semibold normal-case tracking-normal">· {items.length}</span>
                </h3>
                <div
                  className={cx(
                    "-mx-5 flex snap-x snap-mandatory gap-2.5 overflow-x-auto scroll-px-5 px-5 pb-1 [scrollbar-width:none] md:mx-0 md:grid md:grid-cols-4 md:overflow-visible md:px-0 lg:grid-cols-2 [&::-webkit-scrollbar]:hidden",
                    g.kind === "wrap" && "xl:grid-cols-3",
                  )}
                >
                  {items.map((d) => (
                    <button
                      key={d.slug}
                      type="button"
                      aria-pressed={d.slug === design.slug}
                      onClick={() => setPicked(d.slug)}
                      className={cx(
                        "flex min-h-[56px] w-[188px] flex-none snap-start items-center gap-2.5 rounded-[11px] border-2 bg-white py-[5px] pl-1.5 pr-3 text-left text-sm leading-tight text-zinc-900 md:w-auto",
                        d.slug === design.slug ? "border-zinc-900 dark:border-[#a8ff00]" : "border-zinc-300 hover:border-zinc-900 dark:hover:border-zinc-400",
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
            Prices are per sq ft, printed. &ldquo;From&rdquo; prices start at our lowest price for that kind of design; your quote depends on the art and the wall.
          </p>
          <Link href="/studio" className={keyBtn()}>Try it on my wall</Link>
        </div>
      </div>
    </section>
  );
}
