// Ambient and entrance effects for the animation kit. No hooks, so they work
// in server and client components; all motion is CSS (see styles.tsx) and
// stops under prefers-reduced-motion.

import { Children } from "react";

import { cn } from "@/lib/utils";

import { AnimatedKitStyles, cssVars } from "./styles";

/** Fade + rise on load, after `delay` seconds. */
export function FadeIn({
  children,
  delay = 0,
  y = 14,
  className,
  as: Tag = "div",
}: {
  children: React.ReactNode;
  delay?: number;
  /** Starting offset in px. */
  y?: number;
  className?: string;
  as?: "div" | "span" | "li" | "section";
}) {
  return (
    <Tag className={cn("ak-fade-up", className)} style={cssVars({ "--ak-d": `${delay}s`, "--ak-y": `${y}px` })}>
      <AnimatedKitStyles />
      {children}
    </Tag>
  );
}

/** Slow bob; give neighbours different delays so they drift out of phase. */
export function Float({ children, delay = 0, className }: { children: React.ReactNode; delay?: number; className?: string }) {
  return (
    <div className={cn("ak-float", className)} style={cssVars({ "--ak-d": `${-delay}s` })}>
      <AnimatedKitStyles />
      {children}
    </div>
  );
}

/**
 * Concentric rings that swell out of the center of the parent (which must be
 * positioned): a "signal" behind a hub node. Decorative.
 */
export function Ripple({
  rings = 4,
  size = 140,
  step = 90,
  duration = 6,
  className,
  ringClassName,
}: {
  rings?: number;
  /** Diameter of the smallest ring, px. */
  size?: number;
  /** Diameter added per ring, px. */
  step?: number;
  /** Seconds per swell. */
  duration?: number;
  className?: string;
  ringClassName?: string;
}) {
  return (
    <div aria-hidden className={cn("pointer-events-none absolute inset-0 overflow-hidden", className)}>
      <AnimatedKitStyles />
      {Array.from({ length: rings }, (_, i) => {
        const d = size + i * step;
        return (
          <span
            key={i}
            className={cn("ak-ripple border border-zinc-300/70 dark:border-white/10", ringClassName)}
            style={{
              width: d,
              height: d,
              ...cssVars({ "--ak-d": `${-(i * duration) / rings}s`, "--ak-dur": `${duration}s`, "--ak-o": 0.9 - i * 0.15 }),
            }}
          />
        );
      })}
    </div>
  );
}

/**
 * A card whose border has a lime light running around it. The light is a
 * spinning conic gradient behind a 1px inset; `className` styles the inner
 * card (background, padding).
 */
export function ShineBorder({
  children,
  duration = 7,
  radius = 24,
  width = 1.5,
  className,
  outerClassName,
}: {
  children: React.ReactNode;
  duration?: number;
  /** Corner radius, px. */
  radius?: number;
  /** Border width, px. */
  width?: number;
  className?: string;
  outerClassName?: string;
}) {
  return (
    <div
      className={cn("relative isolate overflow-hidden bg-zinc-200 dark:bg-zinc-800", outerClassName)}
      style={{ borderRadius: radius, padding: width }}
    >
      <AnimatedKitStyles />
      <span
        aria-hidden
        className="ak-shine-spin -z-10 bg-[conic-gradient(from_0deg,transparent_0deg,transparent_250deg,#aeff00_320deg,transparent_360deg)]"
        style={cssVars({ "--ak-dur": `${duration}s` })}
      />
      <div className={cn("relative h-full bg-white dark:bg-zinc-950", className)} style={{ borderRadius: radius - width }}>
        {children}
      </div>
    </div>
  );
}

/**
 * An endless horizontal ticker. The children are drawn twice; the copy is
 * hidden from screen readers and keyboard focus.
 */
export function Marquee({
  children,
  duration = 30,
  gap = 12,
  reverse = false,
  pauseOnHover = true,
  fade = true,
  className,
}: {
  children: React.ReactNode;
  /** Seconds per loop. */
  duration?: number;
  /** Space between items, px. */
  gap?: number;
  reverse?: boolean;
  pauseOnHover?: boolean;
  fade?: boolean;
  className?: string;
}) {
  const items = Children.toArray(children);
  return (
    <div
      className={cn(
        "ak-marquee-wrap relative overflow-hidden",
        fade && "[mask-image:linear-gradient(to_right,transparent,#000_10%,#000_90%,transparent)]",
        className,
      )}
    >
      <AnimatedKitStyles />
      <div
        className="ak-marquee"
        data-reverse={reverse || undefined}
        data-pause={pauseOnHover || undefined}
        style={cssVars({ "--ak-dur": `${duration}s`, "--ak-gap": `${gap}px` })}
      >
        <div className="flex shrink-0" style={{ gap }}>
          {items}
        </div>
        <div className="flex shrink-0" style={{ gap }} aria-hidden inert>
          {items}
        </div>
      </div>
    </div>
  );
}

/**
 * Children circling the center of the parent (which must be positioned) on a
 * ring of `radius` px, evenly spaced, staying upright.
 */
export function Orbit({
  children,
  radius = 140,
  duration = 40,
  reverse = false,
  startAngle = -90,
  className,
}: {
  children: React.ReactNode;
  radius?: number;
  /** Seconds per revolution. */
  duration?: number;
  reverse?: boolean;
  /** Degrees for the first child (−90 is the top). */
  startAngle?: number;
  className?: string;
}) {
  const items = Children.toArray(children);
  return (
    <div aria-hidden className={cn("pointer-events-none absolute inset-0", className)}>
      <AnimatedKitStyles />
      <span
        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-dashed border-zinc-300 dark:border-zinc-700"
        style={{ width: radius * 2, height: radius * 2 }}
      />
      {items.map((child, i) => (
        <div
          key={i}
          className="ak-orbit"
          data-reverse={reverse || undefined}
          style={cssVars({
            "--ak-a": `${startAngle + (360 / items.length) * i}deg`,
            "--ak-r": `${radius}px`,
            "--ak-dur": `${duration}s`,
          })}
        >
          <div className="-translate-x-1/2 -translate-y-1/2">{child}</div>
        </div>
      ))}
    </div>
  );
}
