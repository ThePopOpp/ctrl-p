"use client";

// The /studio hero: the copy and actions on the left, and on the right an
// animated "how it works" that walks through the Wall Studio process on a real
// room photo: snap a photo of your wall → pick a wall wrap, wallpaper or
// window film → see it on your wall → order it and book the install. A beam
// carries the order from step to step while the room above acts each step out.

import { useRef } from "react";
import { CalendarCheck, Camera, Check, Layers, ShoppingCart, View, type LucideIcon } from "lucide-react";

import { AnimatedBeam, BeamNode, ScrambleText, beamRun, useStepper } from "@/components/marketing/animated";
import { HeroPanel } from "@/components/marketing/heroes/hero-panel";
import { GALLERY_ID } from "@/components/wall-studio/landing/families";
import { cn } from "@/lib/utils";
import { money } from "@/lib/wall-studio/pricing";
import { roomLayer, WALL_ROOMS } from "@/lib/wall-studio/rooms";
import { useWallStudio } from "@/lib/wall-studio/store";

type Step = { icon: LucideIcon; label: string; short: string; status: string };

const STEPS: Step[] = [
  { icon: Camera, label: "Snap your wall", short: "Snap", status: "Photo captured" },
  { icon: Layers, label: "Pick a finish", short: "Pick", status: "Design picked" },
  { icon: View, label: "See it on your wall", short: "See it", status: "Previewing on your wall" },
  { icon: CalendarCheck, label: "Order & book install", short: "Order", status: "Install booked" },
];

const STEP_MS = 2300;
const ROOM = WALL_ROOMS[0];
const DESIGN_DIR = "/home-v2/wall-scene/designs";

// Finishes in the picker tray. Each loop puts the next wall design on the wall;
// window film is shown as a choice (it goes on glass, not this wall).
const FINISHES = [
  { kind: "Wall wrap", name: "Sunset ridges mural", slug: "sunset-ridges-mural" },
  { kind: "Wallpaper", name: "Navy & gold geometric", slug: "navy-gold-geometric" },
  { kind: "Window film", name: "Frosted stripe", slug: null },
] as const;
const WALL_PICKS = [0, 1] as const;

const SIZES = "(min-width: 1024px) 600px, 100vw";
const layerImg = (name: "bottom" | "top" | "shadow" | "light") => ({ ...roomLayer(ROOM, name), sizes: SIZES });

const FROSTED: React.CSSProperties = {
  backgroundColor: "#e8eef0",
  backgroundImage: "repeating-linear-gradient(90deg, rgba(255,255,255,.9) 0 6px, rgba(203,213,225,.55) 6px 9px)",
};

function Brackets() {
  const corner = "absolute h-6 w-6 border-white/90 sm:h-8 sm:w-8";
  return (
    <div aria-hidden className="pointer-events-none absolute inset-[7%]">
      <span className={cn(corner, "left-0 top-0 rounded-tl-lg border-l-2 border-t-2")} />
      <span className={cn(corner, "right-0 top-0 rounded-tr-lg border-r-2 border-t-2")} />
      <span className={cn(corner, "bottom-0 left-0 rounded-bl-lg border-b-2 border-l-2")} />
      <span className={cn(corner, "bottom-0 right-0 rounded-br-lg border-b-2 border-r-2")} />
    </div>
  );
}

function RoomStage({ step, pick, still }: { step: number; pick: number; still: boolean }) {
  const finish = FINISHES[pick];
  const onWall = step >= 2;
  const w = ROOM.wall;
  return (
    <div className="relative aspect-[16/9] w-full overflow-hidden bg-zinc-200 [isolation:isolate] dark:bg-zinc-800">
      {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized local WebP layers that must stay pixel-aligned */}
      <img {...layerImg("bottom")} alt={ROOM.alt} className="absolute inset-0 h-full w-full" />
      <div
        aria-hidden
        className="absolute"
        style={{
          left: `${w.left}%`,
          top: `${w.top}%`,
          right: `${w.right}%`,
          bottom: `${w.bottom}%`,
          backgroundImage: finish.slug ? `url("${DESIGN_DIR}/${finish.slug}.webp")` : undefined,
          backgroundSize: "cover",
          backgroundPosition: "center",
          mixBlendMode: "multiply",
          clipPath: onWall ? "inset(0 0 0 0)" : "inset(0 100% 0 0)",
          transition: onWall && !still ? "clip-path 1.3s cubic-bezier(.65,0,.35,1)" : "none",
        }}
      />
      {/* eslint-disable-next-line @next/next/no-img-element -- shadow pass over the wall layer */}
      <img {...layerImg("shadow")} alt="" className="pointer-events-none absolute inset-0 h-full w-full" />
      {/* eslint-disable-next-line @next/next/no-img-element -- furniture cut-out over the wall layer */}
      <img {...layerImg("top")} alt="" className="pointer-events-none absolute inset-0 h-full w-full" />

      {/* Before / after handle riding the wipe. */}
      <div
        aria-hidden
        className={cn(
          "pointer-events-none absolute bottom-[20%] top-[3%] w-0.5 bg-white shadow-[0_0_0_1px_rgba(0,0,0,.15)] motion-reduce:hidden",
          onWall && step === 2 ? "opacity-100" : "opacity-0",
        )}
        style={{
          left: onWall ? `${100 - w.right}%` : `${w.left}%`,
          transition: onWall ? "left 1.3s cubic-bezier(.65,0,.35,1), opacity .4s" : "opacity .2s",
        }}
      >
        <span className="absolute left-1/2 top-1/2 grid h-7 w-7 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-white bg-zinc-900/70 text-[10px] font-bold text-white">
          ‹›
        </span>
      </div>

      {/* 1 · Snap: viewfinder, flash and a "captured" chip. */}
      <div aria-hidden className={cn("transition-opacity duration-500", step === 0 ? "opacity-100" : "opacity-0")}>
        <Brackets />
        <span key={step === 0 ? "flash" : "idle"} className="ws-flash pointer-events-none absolute inset-0 bg-white" />
        <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-zinc-900/75 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur">
          <Camera className="h-3 w-3" aria-hidden /> Photo captured
        </span>
      </div>

      {/* 2 · Pick: a tray of finishes, the picked one ringed in lime. */}
      <div
        aria-hidden
        className={cn(
          "absolute inset-x-3 bottom-3 flex gap-2 transition-[opacity,transform] duration-500 motion-reduce:transition-none",
          step === 1 ? "translate-y-0 opacity-100" : "translate-y-3 opacity-0",
        )}
      >
        {FINISHES.map((f, i) => (
          <span
            key={f.kind}
            className={cn(
              "flex min-w-0 flex-1 items-center gap-1.5 rounded-xl bg-white/95 p-1 pr-2 text-[10.5px] font-semibold text-zinc-900 shadow-lg transition-[box-shadow,transform] duration-300 sm:text-[11.5px]",
              i === pick ? "-translate-y-1 ring-2 ring-[#aeff00] ring-offset-1 ring-offset-zinc-900" : "",
            )}
          >
            <span
              className="h-7 w-7 shrink-0 rounded-lg bg-cover bg-center sm:h-8 sm:w-8"
              style={f.slug ? { backgroundImage: `url("${DESIGN_DIR}/${f.slug}-thumb.webp")` } : FROSTED}
            />
            <span className="truncate">{f.kind}</span>
          </span>
        ))}
      </div>

      {/* 4 · Order: cart and install booking. */}
      <div
        aria-hidden
        className={cn(
          "absolute bottom-3 right-3 w-[min(240px,70%)] rounded-xl bg-white/95 p-2.5 text-zinc-900 shadow-xl transition-[opacity,transform] duration-500 motion-reduce:transition-none",
          step === 3 ? "translate-y-0 opacity-100" : "translate-y-3 opacity-0",
        )}
      >
        <div className="flex items-center gap-2 text-[11.5px] font-semibold">
          <ShoppingCart className="h-3.5 w-3.5" aria-hidden /> {finish.kind} · {finish.name}
        </div>
        <div className="mt-1.5 flex items-center gap-2 rounded-lg bg-[#aeff00] px-2 py-1.5 text-[11.5px] font-bold">
          <CalendarCheck className="h-3.5 w-3.5" aria-hidden /> Install booked
          <Check className="ml-auto h-3.5 w-3.5" strokeWidth={3} aria-hidden />
        </div>
      </div>
    </div>
  );
}

/** The animated process panel on the right of the hero. */
function StudioProcess() {
  const row = useRef<HTMLDivElement>(null);
  const n0 = useRef<HTMLDivElement>(null);
  const n1 = useRef<HTMLDivElement>(null);
  const n2 = useRef<HTMLDivElement>(null);
  const n3 = useRef<HTMLDivElement>(null);
  const nodes = [n0, n1, n2, n3];
  const { tick, reduced } = useStepper(row, STEP_MS);
  // Reduced motion: hold on the finished preview.
  const step = reduced ? 2 : tick % STEPS.length;
  const pick = WALL_PICKS[Math.floor(tick / STEPS.length) % WALL_PICKS.length];

  return (
    <HeroPanel
      title="How Wall Studio works"
      status={
        <span className="inline-flex items-center rounded-full bg-zinc-100 px-2.5 py-1 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
          <ScrambleText text={STEPS[step].status} duration={600} />
        </span>
      }
      bodyClassName="p-3 sm:p-4"
    >
      <div className="relative overflow-hidden rounded-2xl border border-zinc-200 dark:border-zinc-800">
        <RoomStage step={step} pick={pick} still={reduced} />
      </div>

      <div ref={row} className="relative mt-1 grid grid-cols-4 place-items-center px-1 pb-14 pt-5 sm:pb-12">
        {STEPS.map((s, i) => {
          const Icon = s.icon;
          return (
            <BeamNode
              key={s.label}
              ref={nodes[i]}
              active={i === step}
              variant={i < step ? "ink" : "default"}
              ping={i === step ? 0 : undefined}
              label={
                <>
                  <span className="mr-1 tabular-nums text-zinc-400">{i + 1}</span>
                  {/* Phones get one-word labels so the four columns don't collide. */}
                  <span className="sm:hidden">{s.short}</span>
                  <span className="hidden sm:inline">{s.label}</span>
                </>
              }
              labelClassName="max-w-[5.5rem] sm:max-w-[8rem]"
            >
              <Icon className="h-5 w-5" strokeWidth={1.75} aria-hidden />
            </BeamNode>
          );
        })}
        {STEPS.slice(0, -1).map((s, k) => {
          const run = beamRun(tick, k, STEPS.length);
          return (
            <AnimatedBeam
              key={s.label}
              containerRef={row}
              fromRef={nodes[k]}
              toRef={nodes[k + 1]}
              gap={6}
              duration={STEP_MS / 1000 - 0.8}
              iterations={1}
              pulse={run !== null}
              playKey={run ?? -1}
              pulseLength={30}
            />
          );
        })}
      </div>
      <p className="sr-only">
        How it works: snap a photo of your wall, pick a wall wrap, wallpaper or window film, see it on your wall in real
        perspective, then order it and book the install.
      </p>
    </HeroPanel>
  );
}

// Step 1's camera flash, and Wall Studio's own hero CSS.
const HERO_CSS = `
@keyframes ws-flash{0%{opacity:0}8%{opacity:.85}100%{opacity:0}}
.ws-flash{opacity:0;animation:ws-flash .9s ease-out .25s both}
@media (prefers-reduced-motion:reduce){.ws-flash{animation:none}}
`;

const secondaryBtn =
  "inline-flex items-center rounded-md border border-zinc-300 px-5 py-2.5 text-[15px] font-medium text-zinc-900 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-800";

export function StudioHero() {
  const { products, openVisualizer, setInstallOpen, setBookingOpen } = useWallStudio();
  const familyCount = new Set(products.map((p) => p.category)).size;
  const fromPrice = products.length ? Math.min(...products.map((p) => p.price_per_sqft)) : null;

  return (
    <section className="relative isolate overflow-hidden border-b border-zinc-200 dark:border-zinc-800">
      <style href="ctrlp-ws-hero" precedence="default">
        {HERO_CSS}
      </style>
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute -right-[10%] -top-[30%] h-[520px] w-[620px] rounded-full bg-[radial-gradient(closest-side,rgba(174,255,0,0.22),rgba(174,255,0,0)_70%)] blur-2xl dark:bg-[radial-gradient(closest-side,rgba(174,255,0,0.1),rgba(174,255,0,0)_70%)]" />
      </div>

      <div className="mx-auto grid w-full max-w-[1280px] items-center gap-10 px-6 pb-14 pt-12 lg:grid-cols-2 lg:gap-14 lg:pb-20 lg:pt-16">
        <div className="min-w-0">
          <p className="mk-rise mb-3 text-[11px] font-semibold uppercase tracking-[0.15em] text-zinc-400" style={{ ["--mk-i" as string]: 0 }}>
            Wall Studio
          </p>
          <h1
            className="mk-rise max-w-[18ch] text-[40px] font-bold leading-[1.05] tracking-tight text-zinc-900 [text-wrap:balance] dark:text-zinc-50 lg:text-[54px]"
            style={{ ["--mk-i" as string]: 1 }}
          >
            See it on <span className="ws-accent-text">your wall</span> before it ships.
          </h1>
          <p
            className="mk-rise mt-4 max-w-[52ch] text-[16px] leading-relaxed text-zinc-600 dark:text-zinc-400"
            style={{ ["--mk-i" as string]: 2 }}
          >
            Wall wraps, wallpaper, wall panels, Roman clay, Venetian plaster, cladding and window film for homes and
            businesses. Snap a photo of your wall, drop a design on it in real perspective, then order it and book the
            install, all in one place.
          </p>
          <div className="mk-rise mt-6 flex flex-wrap gap-3" style={{ ["--mk-i" as string]: 3 }}>
            <button
              type="button"
              onClick={() => openVisualizer()}
              className="inline-flex items-center gap-2 rounded-md bg-zinc-900 px-5 py-2.5 text-[15px] font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
            >
              <Camera className="h-4 w-4" aria-hidden /> Try it on your wall
            </button>
            <a href={`#${GALLERY_ID}`} className={secondaryBtn}>
              Browse designs
            </a>
            <button type="button" onClick={() => setInstallOpen(true)} className={secondaryBtn}>
              Installation quote
            </button>
            <button type="button" onClick={() => setBookingOpen(true)} className={secondaryBtn}>
              Book installation
            </button>
          </div>
          {products.length > 0 && (
            <p
              className="mk-rise mt-6 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-zinc-500"
              style={{ ["--mk-i" as string]: 4 }}
            >
              <span>
                <strong className="font-semibold text-zinc-900 dark:text-zinc-100">{products.length}</strong> designs
              </span>
              <span aria-hidden className="text-zinc-300 dark:text-zinc-700">·</span>
              <span>
                <strong className="font-semibold text-zinc-900 dark:text-zinc-100">{familyCount}</strong> finishes
              </span>
              {fromPrice != null && (
                <>
                  <span aria-hidden className="text-zinc-300 dark:text-zinc-700">·</span>
                  <span>
                    from <strong className="font-semibold text-zinc-900 dark:text-zinc-100">{money(fromPrice)}</strong> / sq ft
                  </span>
                </>
              )}
              <span aria-hidden className="text-zinc-300 dark:text-zinc-700">·</span>
              <span>Installed across the Phoenix area</span>
            </p>
          )}
        </div>

        <div className="mk-rise min-w-0" style={{ ["--mk-i" as string]: 3 }}>
          <StudioProcess />
        </div>
      </div>
    </section>
  );
}
