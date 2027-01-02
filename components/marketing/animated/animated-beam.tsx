"use client";

import { forwardRef, useEffect, useId, useState, type RefObject } from "react";

import { cn } from "@/lib/utils";

import {
  beamEndpoints,
  controlPoint,
  curvedPath,
  pulseKeyframes,
  pulseShare,
  quadLength,
  relativeBox,
  travelPercent,
  type BeamAnchor,
  type Point,
} from "./beam-path";
import { AnimatedKitStyles, cssVars } from "./styles";

/*
 * Animated beams: a light pulse that travels along a curved line between two
 * elements, for "data flows from here to there" diagrams.
 *
 *   const box = useRef<HTMLDivElement>(null);
 *   const a = useRef<HTMLDivElement>(null);
 *   const b = useRef<HTMLDivElement>(null);
 *   <div ref={box} className="relative">
 *     <BeamNode ref={a}><Upload /></BeamNode>
 *     <BeamNode ref={b}><Store /></BeamNode>
 *     <AnimatedBeam containerRef={box} fromRef={a} toRef={b} curvature={40} />
 *   </div>
 *
 * The beam measures its nodes (ResizeObserver + window resize + font load) and
 * draws an absolutely positioned SVG over the container, so it never moves
 * the layout. Nothing is drawn until the first measurement, so the server and
 * first client render match. Under prefers-reduced-motion the pulse is hidden
 * and the line is drawn in the beam's colors instead.
 */

type Geometry = { w: number; h: number; d: string; start: Point; end: Point; length: number };

export type AnimatedBeamProps = {
  /** The positioned (relative) element the beam is drawn in. Nodes must be inside it. */
  containerRef: RefObject<HTMLElement | null>;
  fromRef: RefObject<HTMLElement | null>;
  toRef: RefObject<HTMLElement | null>;
  /** Bow of the curve in px; positive bows a left-to-right beam up. Default 0 (straight). */
  curvature?: number;
  /** Run the pulse from `to` back to `from` (a response, a return trip). */
  reverse?: boolean;
  /** Seconds for one trip. Default 2.4. */
  duration?: number;
  /** Seconds before the first trip. Default 0. */
  delay?: number;
  /** Seconds the pulse waits off the line between trips. Default 0. */
  repeatDelay?: number;
  /** Number of trips, or "infinite" (default). */
  iterations?: number | "infinite";
  /** Change it to replay the pulse from the start (e.g. a step counter). */
  playKey?: React.Key;
  /** Pause the pulse where it is. */
  paused?: boolean;
  /** Draw the travelling pulse. false leaves just the line (a connector, or a beam waiting for its turn). Default true. */
  pulse?: boolean;
  /** Length of the bright pulse in px (its faint tail is ~3× this). Default 36. */
  pulseLength?: number;
  /** Stroke width in px. Default 2. */
  width?: number;
  /** Gradient colors along the beam. Default: brand lime, darker in light mode. */
  colorFrom?: string;
  colorTo?: string;
  /** Soft blurred glow under the pulse. Default true. */
  glow?: boolean;
  /** Draw the faint track line. Default true. */
  track?: boolean;
  /** Dashed track (e.g. for a planned / optional route). */
  dashed?: boolean;
  fromAnchor?: BeamAnchor;
  toAnchor?: BeamAnchor;
  /** Space between a node's outline and the beam end, px. Default 4. */
  gap?: number;
  fromOffset?: Point;
  toOffset?: Point;
  className?: string;
};

function sameGeometry(a: Geometry | null, b: Geometry) {
  return !!a && a.w === b.w && a.h === b.h && a.d === b.d;
}

function useBeamGeometry(
  containerRef: RefObject<HTMLElement | null>,
  fromRef: RefObject<HTMLElement | null>,
  toRef: RefObject<HTMLElement | null>,
  opts: {
    curvature: number;
    reverse: boolean;
    fromAnchor?: BeamAnchor;
    toAnchor?: BeamAnchor;
    gap?: number;
    fromOffset?: Point;
    toOffset?: Point;
  },
): Geometry | null {
  const [geo, setGeo] = useState<Geometry | null>(null);
  const { curvature, reverse, fromAnchor, toAnchor, gap } = opts;
  const fox = opts.fromOffset?.x ?? 0;
  const foy = opts.fromOffset?.y ?? 0;
  const tox = opts.toOffset?.x ?? 0;
  const toy = opts.toOffset?.y ?? 0;

  useEffect(() => {
    const container = containerRef.current;
    const from = fromRef.current;
    const to = toRef.current;
    if (!container || !from || !to) return;

    let frame = 0;
    const measure = () => {
      frame = 0;
      const c = container.getBoundingClientRect();
      if (!c.width || !c.height) return;
      // Undo any transform on the container (entrance scale) so paths use layout pixels.
      const scale = {
        x: container.offsetWidth ? c.width / container.offsetWidth : 1,
        y: container.offsetHeight ? c.height / container.offsetHeight : 1,
      };
      const fb = relativeBox(from.getBoundingClientRect(), c, scale);
      const tb = relativeBox(to.getBoundingClientRect(), c, scale);
      const ends = beamEndpoints(fb, tb, {
        fromAnchor,
        toAnchor,
        gap,
        fromOffset: { x: fox, y: foy },
        toOffset: { x: tox, y: toy },
      });
      const a = reverse ? ends.end : ends.start;
      const b = reverse ? ends.start : ends.end;
      const k = reverse ? -curvature : curvature;
      const next: Geometry = {
        w: Math.round(c.width / scale.x),
        h: Math.round(c.height / scale.y),
        d: curvedPath(a, b, k),
        start: a,
        end: b,
        length: quadLength(a, controlPoint(a, b, k), b),
      };
      setGeo((prev) => (sameGeometry(prev, next) ? prev : next));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };

    measure();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(schedule) : null;
    ro?.observe(container);
    ro?.observe(from);
    ro?.observe(to);
    window.addEventListener("resize", schedule);
    let alive = true;
    document.fonts?.ready.then(() => alive && schedule()).catch(() => {});
    return () => {
      alive = false;
      if (frame) cancelAnimationFrame(frame);
      ro?.disconnect();
      window.removeEventListener("resize", schedule);
    };
  }, [containerRef, fromRef, toRef, curvature, reverse, fromAnchor, toAnchor, gap, fox, foy, tox, toy]);

  return geo;
}

export function AnimatedBeam({
  containerRef,
  fromRef,
  toRef,
  curvature = 0,
  reverse = false,
  duration = 2.4,
  delay = 0,
  repeatDelay = 0,
  iterations = "infinite",
  playKey,
  paused = false,
  pulse = true,
  pulseLength = 36,
  width = 2,
  colorFrom = "var(--ak-beam-from)",
  colorTo = "var(--ak-beam-to)",
  glow = true,
  track = true,
  dashed = false,
  fromAnchor,
  toAnchor,
  gap,
  fromOffset,
  toOffset,
  className,
}: AnimatedBeamProps) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const geo = useBeamGeometry(containerRef, fromRef, toRef, {
    curvature,
    reverse,
    fromAnchor,
    toAnchor,
    gap,
    fromOffset,
    toOffset,
  });
  if (!geo) return <AnimatedKitStyles />;

  const gradId = `ak-bg-${id}`;
  const glowId = `ak-bf-${id}`;
  const head = pulseShare(pulseLength, geo.length);
  const tail = Math.min(60, Math.max(head + 2, pulseShare(pulseLength * 3, geo.length)));
  const travel = travelPercent(duration, repeatDelay);
  const headKf = pulseKeyframes(head, tail, travel);
  const tailKf = pulseKeyframes(tail, tail, travel);
  const anim = (name: string): React.CSSProperties => ({
    animationName: name,
    animationDuration: `${duration + Math.max(0, repeatDelay)}s`,
    animationDelay: `${delay}s`,
    animationIterationCount: iterations,
    animationPlayState: paused ? "paused" : "running",
  });
  const common = { d: geo.d, fill: "none", strokeLinecap: "round" as const, pathLength: 100 };

  return (
    <>
      <AnimatedKitStyles />
      <style href={headKf.name} precedence="default">
        {headKf.css}
      </style>
      <style href={tailKf.name} precedence="default">
        {tailKf.css}
      </style>
      <svg
        aria-hidden
        focusable="false"
        width={geo.w}
        height={geo.h}
        viewBox={`0 0 ${geo.w} ${geo.h}`}
        className={cn("ak-beam pointer-events-none absolute left-0 top-0 overflow-visible", className)}
      >
        <defs>
          <linearGradient
            id={gradId}
            gradientUnits="userSpaceOnUse"
            x1={geo.start.x}
            y1={geo.start.y}
            x2={geo.end.x === geo.start.x && geo.end.y === geo.start.y ? geo.end.x + 1 : geo.end.x}
            y2={geo.end.y}
          >
            <stop offset="0" style={{ stopColor: colorFrom }} />
            <stop offset="1" style={{ stopColor: colorTo }} />
          </linearGradient>
          {glow && (
            // User-space region: a straight horizontal beam has a zero-height bounding box.
            <filter id={glowId} x={-40} y={-40} width={geo.w + 80} height={geo.h + 80} filterUnits="userSpaceOnUse">
              <feGaussianBlur stdDeviation={Math.max(2, width * 1.6)} />
            </filter>
          )}
        </defs>

        {track && (
          <path
            d={geo.d}
            fill="none"
            strokeLinecap="round"
            strokeWidth={width}
            strokeDasharray={dashed ? `${width * 2} ${width * 3}` : undefined}
            className="ak-beam-track"
          />
        )}
        {/* Reduced motion: the whole line in the beam colors, no pulse. */}
        <path d={geo.d} fill="none" strokeLinecap="round" strokeWidth={width} stroke={`url(#${gradId})`} className="ak-beam-static" opacity={0.75} />

        {pulse && (
          <g key={playKey} className="ak-beam-pulses">
            {glow && (
              <path
                {...common}
                stroke={`url(#${gradId})`}
                strokeWidth={width * 4}
                strokeDasharray={`${head} 1000`}
                filter={`url(#${glowId})`}
                opacity={0.55}
                className="ak-beam-pulse"
                style={anim(headKf.name)}
              />
            )}
            <path
              {...common}
              stroke={`url(#${gradId})`}
              strokeWidth={width}
              strokeDasharray={`${tail} 1000`}
              opacity={0.35}
              className="ak-beam-pulse"
              style={anim(tailKf.name)}
            />
            <path
              {...common}
              stroke={`url(#${gradId})`}
              strokeWidth={width + 0.5}
              strokeDasharray={`${head} 1000`}
              className="ak-beam-pulse"
              style={anim(headKf.name)}
            />
          </g>
        )}
      </svg>
    </>
  );
}

export type BeamNodeProps = {
  children?: React.ReactNode;
  /** Caption under the node (not measured, so beams meet the node itself). */
  label?: React.ReactNode;
  sublabel?: React.ReactNode;
  /** Where the caption sits. Put it on the side no beam leaves from. Default bottom. */
  labelPosition?: "top" | "bottom" | "left" | "right";
  size?: "sm" | "md" | "lg";
  /** default: white card. lime: the brand "key". ink: solid black / white. */
  variant?: "default" | "lime" | "ink";
  shape?: "circle" | "rounded";
  /** Soft ring pinging out of the node; a number sets its delay in seconds. */
  ping?: boolean | number;
  /** Lit state (e.g. the current step): lime ring. */
  active?: boolean;
  className?: string;
  /** Classes for the wrapper that holds the node and its label. */
  wrapperClassName?: string;
  /** Classes for the caption (e.g. a narrower max-width in tight rows). */
  labelClassName?: string;
  title?: string;
};

const NODE_SIZE = { sm: "h-10 w-10", md: "h-12 w-12 sm:h-14 sm:w-14", lg: "h-[72px] w-[72px] sm:h-20 sm:w-20" } as const;

const LABEL_POS = {
  bottom: "left-1/2 top-full mt-2 -translate-x-1/2 text-center",
  top: "bottom-full left-1/2 mb-2 -translate-x-1/2 text-center",
  left: "right-full top-1/2 mr-3 -translate-y-1/2 text-right",
  right: "left-full top-1/2 ml-3 -translate-y-1/2 text-left",
} as const;

const NODE_VARIANT = {
  default:
    "border border-zinc-200 bg-white text-zinc-900 shadow-[0_10px_24px_-14px_rgba(24,24,27,0.45)] dark:border-zinc-700 dark:bg-zinc-900 dark:text-[#aeff00]",
  lime: "border-2 border-zinc-900 bg-[#aeff00] text-zinc-900 shadow-[4px_4px_0_#18181b] dark:border-white dark:shadow-[4px_4px_0_#fff]",
  ink: "border-2 border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-900",
} as const;

/**
 * A round (or rounded-square) icon node for beam diagrams. The ref lands on
 * the node itself, so beams meet its outline rather than its caption.
 */
export const BeamNode = forwardRef<HTMLDivElement, BeamNodeProps>(function BeamNode(
  { children, label, sublabel, labelPosition = "bottom", size = "md", variant = "default", shape = "circle", ping, active, className, wrapperClassName, labelClassName, title },
  ref,
) {
  const radius = shape === "circle" ? "rounded-full" : size === "lg" ? "rounded-[22px]" : "rounded-2xl";
  return (
    <div className={cn("relative z-10 flex flex-col items-center", wrapperClassName)}>
      <div
        ref={ref}
        title={title}
        className={cn(
          "relative grid place-items-center transition-[box-shadow,transform,background-color,color,border-color] duration-500",
          NODE_SIZE[size],
          radius,
          NODE_VARIANT[variant],
          active && variant === "default" && "border-zinc-900 ring-4 ring-[#aeff00]/70 dark:border-[#aeff00] dark:ring-[#aeff00]/25",
          className,
        )}
      >
        {ping !== undefined && ping !== false && (
          <span
            aria-hidden
            className={cn("ak-ring pointer-events-none absolute inset-0 border-2 border-[#aeff00]", radius)}
            style={typeof ping === "number" ? cssVars({ "--ak-d": `${ping}s` }) : undefined}
          />
        )}
        {children}
      </div>
      {label && (
        <div className={cn("pointer-events-none absolute w-max max-w-[11rem]", LABEL_POS[labelPosition], labelClassName)}>
          <div className="text-[12px] font-semibold leading-tight text-zinc-900 dark:text-zinc-100 sm:text-[13px]">{label}</div>
          {sublabel && <div className="mt-0.5 text-[11px] leading-tight text-zinc-500 max-[400px]:hidden dark:text-zinc-400">{sublabel}</div>}
        </div>
      )}
    </div>
  );
});
