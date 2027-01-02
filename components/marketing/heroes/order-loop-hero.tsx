"use client";

import { useRef } from "react";
import { PenTool, Printer, ScanSearch, Truck, type LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { AnimatedBeam, BeamNode, Ripple, ScrambleText, beamRun, useStepper } from "@/components/marketing/animated";
import { HeroPanel } from "@/components/marketing/heroes/hero-panel";

type Step = { icon: LucideIcon; label: string; sub: string; status: string };

// Around the loop, clockwise from the top left: the customer, then the shop in
// Chandler, then back to the customer.
const STEPS: Step[] = [
  { icon: PenTool, label: "You", sub: "Design or upload", status: "Artwork received" },
  { icon: ScanSearch, label: "File check", sub: "A person reviews it", status: "File approved" },
  { icon: Printer, label: "Printed", sub: "In our Chandler shop", status: "Printing" },
  { icon: Truck, label: "Back to you", sub: "Pickup, ship or install", status: "On its way" },
];

// Grid cells for the four corners (clockwise) in the 3 × 3 layout.
const CELLS = ["col-start-1 row-start-1", "col-start-3 row-start-1", "col-start-3 row-start-3", "col-start-1 row-start-3"];

const STEP_MS = 1800;

/**
 * /about hero: an order's round trip. A pulse runs from you to the file
 * check, the press in Chandler, and back to you (pickup, shipping or
 * install), lighting each step as it arrives, around the lime Ctrl+P key.
 */
export function OrderLoopHero() {
  const box = useRef<HTMLDivElement>(null);
  const n0 = useRef<HTMLDivElement>(null);
  const n1 = useRef<HTMLDivElement>(null);
  const n2 = useRef<HTMLDivElement>(null);
  const n3 = useRef<HTMLDivElement>(null);
  const nodes = [n0, n1, n2, n3];
  const { tick } = useStepper(box, STEP_MS);
  const current = tick % STEPS.length;

  return (
    <HeroPanel
      title="Order #1042"
      status={
        <span className="inline-flex items-center gap-1.5 rounded-full bg-zinc-100 px-2.5 py-1 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
          <ScrambleText text={STEPS[current].status} duration={600} />
        </span>
      }
      footer={
        <div className="flex items-center gap-3">
          <div className="flex flex-1 gap-1.5" aria-hidden>
            {STEPS.map((s, i) => (
              <span
                key={s.label}
                className={cn(
                  "h-1.5 flex-1 rounded-full transition-colors duration-500",
                  i <= current ? "bg-zinc-900 dark:bg-[#aeff00]" : "bg-zinc-200 dark:bg-zinc-800",
                )}
              />
            ))}
          </div>
          <span className="shrink-0 text-[12px] text-zinc-500 dark:text-zinc-400">Most orders ship in 3–5 days</span>
        </div>
      }
    >
      <div ref={box} className="relative grid h-[360px] grid-cols-3 grid-rows-3 place-items-center px-4 pb-12 pt-12 sm:h-[400px] sm:px-8">
        <Ripple rings={3} size={120} step={80} />

        {STEPS.map((s, i) => {
          const Icon = s.icon;
          return (
            <BeamNode
              key={s.label}
              ref={nodes[i]}
              wrapperClassName={CELLS[i]}
              variant={i === 0 ? "ink" : "default"}
              active={i === current}
              ping={i === current ? 0 : undefined}
              label={s.label}
              sublabel={s.sub}
              labelPosition={i < 2 ? "top" : "bottom"}
            >
              <Icon className="h-5 w-5 sm:h-6 sm:w-6" strokeWidth={1.75} aria-hidden />
            </BeamNode>
          );
        })}

        <BeamNode
          wrapperClassName="col-start-2 row-start-2"
          size="lg"
          variant="lime"
          shape="rounded"
          label="Ctrl+P"
          sublabel="Chandler, Arizona"
        >
          <span className="text-[34px] font-black leading-none tracking-tight sm:text-[40px]" aria-hidden>
            P
          </span>
        </BeamNode>

        {STEPS.map((s, k) => {
          const run = beamRun(tick, k, STEPS.length);
          return (
            <AnimatedBeam
              key={s.label}
              containerRef={box}
              fromRef={nodes[k]}
              toRef={nodes[(k + 1) % STEPS.length]}
              curvature={26}
              gap={8}
              duration={STEP_MS / 1000 - 0.35}
              iterations={1}
              pulse={run !== null}
              playKey={run ?? -1}
              pulseLength={44}
            />
          );
        })}
      </div>
      <p className="sr-only">
        How an order moves: you design or upload your artwork, a person checks the file, it is printed in our Chandler,
        Arizona shop, and it comes back to you by pickup, shipping or installation.
      </p>
    </HeroPanel>
  );
}
