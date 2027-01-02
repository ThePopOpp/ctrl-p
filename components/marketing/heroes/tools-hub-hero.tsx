"use client";

import { useRef } from "react";
import {
  Calculator,
  ImageIcon,
  MessagesSquare,
  PanelsTopLeft,
  PenTool,
  PhoneCall,
  Sparkles,
  UserRound,
  type LucideIcon,
} from "lucide-react";

import { AnimatedBeam, BeamNode, Ripple, RotatingWords } from "@/components/marketing/animated";
import { HeroPanel, HeroPill } from "@/components/marketing/heroes/hero-panel";

type Tool = { icon: LucideIcon; label: string; sub: string };

const LEFT: Tool[] = [
  { icon: PenTool, label: "Designer", sub: "On the real product" },
  { icon: Sparkles, label: "AI Design", sub: "Describe it" },
  { icon: Calculator, label: "Live pricing", sub: "No quotes" },
];
const RIGHT: Tool[] = [
  { icon: ImageIcon, label: "Mockups", sub: "Before it prints" },
  { icon: PanelsTopLeft, label: "Wall Studio", sub: "On your wall" },
  { icon: MessagesSquare, label: "Real people", sub: "Every file checked" },
];

// Top beams bow up, bottom beams bow down, the middle ones run straight.
const CURVE = [22, 0, -22];
const ROWS = ["row-start-1", "row-start-2", "row-start-3"];

/**
 * /mission hero: hub and spoke. The tools print shops keep behind the
 * counter (designer, AI Design, live pricing, mockups, Wall Studio, and the
 * people who check every file) all beam into you, the lime key in the
 * middle.
 */
export function ToolsHubHero() {
  const box = useRef<HTMLDivElement>(null);
  const hub = useRef<HTMLDivElement>(null);
  const l0 = useRef<HTMLDivElement>(null);
  const l1 = useRef<HTMLDivElement>(null);
  const l2 = useRef<HTMLDivElement>(null);
  const r0 = useRef<HTMLDivElement>(null);
  const r1 = useRef<HTMLDivElement>(null);
  const r2 = useRef<HTMLDivElement>(null);
  const left = [l0, l1, l2];
  const right = [r0, r1, r2];

  return (
    <HeroPanel
      title="Behind the counter, now in your hands"
      status={<span className="hidden sm:inline">6 tools · 1 team</span>}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-zinc-600 dark:text-zinc-400">
          <span>
            Made for{" "}
            <RotatingWords
              words={["small businesses", "brands", "event planners", "makers", "everyone"]}
              className="font-semibold text-zinc-900 dark:text-zinc-100"
            />
          </span>
          <HeroPill>
            <PhoneCall className="h-3 w-3" aria-hidden /> Real people in Chandler, AZ
          </HeroPill>
        </div>
      }
    >
      <div
        ref={box}
        className="relative grid h-[360px] grid-cols-[1fr_1.3fr_1fr] grid-rows-3 place-items-center px-3 py-8 sm:h-[390px] sm:px-6"
      >
        <Ripple rings={4} size={110} step={70} duration={7} />

        {LEFT.map((t, i) => {
          const Icon = t.icon;
          return (
            <BeamNode
              key={t.label}
              ref={left[i]}
              wrapperClassName={`col-start-1 ${ROWS[i]}`}
              label={t.label}
              sublabel={t.sub}
              labelPosition={i === 0 ? "top" : "bottom"}
              size="sm"
            >
              <Icon className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden />
            </BeamNode>
          );
        })}

        <BeamNode
          ref={hub}
          wrapperClassName="col-start-2 row-start-2"
          size="lg"
          variant="lime"
          shape="rounded"
          label="You"
          sublabel="Design it, price it, see it"
        >
          <UserRound className="h-9 w-9" strokeWidth={1.6} aria-hidden />
        </BeamNode>

        {RIGHT.map((t, i) => {
          const Icon = t.icon;
          return (
            <BeamNode
              key={t.label}
              ref={right[i]}
              wrapperClassName={`col-start-3 ${ROWS[i]}`}
              label={t.label}
              sublabel={t.sub}
              labelPosition={i === 0 ? "top" : "bottom"}
              size="sm"
            >
              <Icon className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden />
            </BeamNode>
          );
        })}

        {left.map((ref, i) => (
          <AnimatedBeam
            key={`l${i}`}
            containerRef={box}
            fromRef={ref}
            toRef={hub}
            curvature={CURVE[i]}
            duration={2.2}
            repeatDelay={2.6}
            delay={i * 0.8}
            gap={6}
          />
        ))}
        {right.map((ref, i) => (
          <AnimatedBeam
            key={`r${i}`}
            containerRef={box}
            fromRef={ref}
            toRef={hub}
            curvature={-CURVE[i]}
            duration={2.2}
            repeatDelay={2.6}
            delay={0.4 + i * 0.8}
            gap={6}
          />
        ))}
      </div>
      <p className="sr-only">
        The online designer, AI Design, live pricing, mockups, Wall Studio and a real team that checks every file, all in
        your hands.
      </p>
    </HeroPanel>
  );
}
