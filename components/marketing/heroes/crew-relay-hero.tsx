"use client";

import { useRef } from "react";
import { Check, PackageCheck } from "lucide-react";

import { cn } from "@/lib/utils";
import { AnimatedBeam, BeamNode, ShimmerText, beamRun, useStepper } from "@/components/marketing/animated";
import { HeroPanel, HeroPill } from "@/components/marketing/heroes/hero-panel";

export type CrewMember = {
  name: string;
  role: string;
  initials: string;
  /** Avatar fill. */
  color: string;
  /** What they do to your order, one line. */
  task: string;
};

const STEP_MS = 1900;

/**
 * /team hero: your order passed hand to hand. A pulse runs down the line of
 * avatars (design, review, production) to you; the person holding it now is
 * highlighted with a shimmering "on it" line, the ones before are checked off.
 * Takes up to three people; the last stop is always you.
 */
export function CrewRelayHero({ crew }: { crew: CrewMember[] }) {
  const box = useRef<HTMLDivElement>(null);
  const a = useRef<HTMLDivElement>(null);
  const b = useRef<HTMLDivElement>(null);
  const c = useRef<HTMLDivElement>(null);
  const you = useRef<HTMLDivElement>(null);
  const people = crew.slice(0, 3);
  const refs = [a, b, c].slice(0, people.length).concat(you);
  const stops = people.length + 1;
  // One extra beat on "delivered" before the loop starts over.
  const { tick, reduced } = useStepper(box, STEP_MS);
  const current = reduced ? stops - 1 : tick % stops;

  const rows = [
    ...people.map((p) => ({ key: p.name, title: p.name, meta: p.role, task: p.task })),
    { key: "you", title: "You", meta: "Your order", task: "Picked up in Chandler, shipped or installed" },
  ];

  return (
    <HeroPanel
      title="Your order, hand to hand"
      status={<HeroPill>Chandler, AZ</HeroPill>}
      footer={
        <p className="text-[12.5px] text-zinc-600 dark:text-zinc-400">
          Small team, no hand-offs to strangers: the people above touch every job.
        </p>
      }
    >
      <div ref={box} className="relative flex flex-col gap-2.5 px-4 py-6 sm:px-6">
        {rows.map((row, i) => {
          const done = i < current;
          const now = i === current;
          const person = people[i];
          return (
            <div
              key={row.key}
              className={cn(
                "relative flex items-center gap-4 rounded-2xl border px-3 py-3 transition-[background-color,border-color,box-shadow] duration-500 sm:px-4",
                now
                  ? "border-zinc-900 bg-white shadow-[0_14px_30px_-22px_rgba(24,24,27,0.6)] dark:border-[#aeff00]/60 dark:bg-zinc-900"
                  : "border-transparent bg-transparent",
              )}
            >
              <BeamNode
                ref={refs[i]}
                size="md"
                variant={person ? "default" : "ink"}
                ping={now ? 0 : undefined}
                className={person ? "border-2 border-zinc-900 text-[15px] font-bold text-zinc-900 dark:border-zinc-950 dark:text-zinc-900" : undefined}
              >
                {person ? (
                  <span
                    aria-hidden
                    className="absolute inset-0 grid place-items-center rounded-full"
                    style={{ backgroundColor: person.color }}
                  >
                    {person.initials}
                  </span>
                ) : (
                  <PackageCheck className="h-5 w-5" strokeWidth={1.75} aria-hidden />
                )}
              </BeamNode>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <span className="text-[15px] font-semibold text-zinc-900 dark:text-zinc-50">{row.title}</span>
                  <span className="text-[12.5px] text-zinc-500 dark:text-zinc-400">{row.meta}</span>
                </div>
                <div className="mt-0.5 truncate text-[13px] text-zinc-600 dark:text-zinc-400">{row.task}</div>
              </div>

              <span className="w-16 shrink-0 text-right text-[12px] font-semibold" aria-hidden>
                {done ? (
                  <span className="inline-flex items-center gap-1 text-zinc-900 dark:text-[#aeff00]">
                    <Check className="h-3.5 w-3.5" strokeWidth={2.5} /> Done
                  </span>
                ) : now ? (
                  <ShimmerText>On it</ShimmerText>
                ) : (
                  <span className="text-zinc-300 dark:text-zinc-700">Next</span>
                )}
              </span>
            </div>
          );
        })}

        {refs.slice(0, -1).map((ref, k) => {
          const run = beamRun(tick, k, stops);
          return (
            <AnimatedBeam
              key={k}
              containerRef={box}
              fromRef={ref}
              toRef={refs[k + 1]}
              curvature={k % 2 ? 14 : -14}
              gap={5}
              duration={STEP_MS / 1000 - 0.5}
              iterations={1}
              pulse={run !== null}
              playKey={run ?? -1}
              pulseLength={28}
            />
          );
        })}
      </div>
    </HeroPanel>
  );
}
