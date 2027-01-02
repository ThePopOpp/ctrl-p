"use client";

import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

import { useInView, usePrefersReducedMotion, useTicker } from "./hooks";
import { scrambleFrame } from "./sequence";
import { AnimatedKitStyles, cssVars } from "./styles";

/**
 * Words (or letters) rise out of a blur one after another, on load. Pure CSS;
 * screen readers get the plain text once.
 */
export function TextReveal({
  text,
  by = "word",
  delay = 0,
  stagger,
  className,
  partClassName,
}: {
  text: string;
  by?: "word" | "letter";
  /** Seconds before the first part. */
  delay?: number;
  /** Seconds between parts. Default 0.07 for words, 0.025 for letters. */
  stagger?: number;
  className?: string;
  partClassName?: string;
}) {
  const step = stagger ?? (by === "word" ? 0.07 : 0.025);
  const parts = by === "word" ? text.split(/(\s+)/) : Array.from(text);
  let n = 0;
  return (
    <span className={className}>
      <AnimatedKitStyles />
      <span className="sr-only">{text}</span>
      <span aria-hidden>
        {parts.map((part, i) =>
          /^\s+$/.test(part) ? (
            <span key={i}>{part === " " || by === "word" ? " " : part}</span>
          ) : (
            <span key={i} className={cn("ak-word", partClassName)} style={cssVars({ "--ak-d": `${(delay + n++ * step).toFixed(3)}s` })}>
              {part}
            </span>
          ),
        )}
      </span>
    </span>
  );
}

/**
 * Cycles through words in place: the current word rolls up and blurs out as
 * the next rises in. All words share one grid cell, so the slot is always as
 * wide as the longest word and the line never reflows. Screen readers hear
 * the first word only.
 */
export function RotatingWords({
  words,
  interval = 2600,
  className,
  wordClassName,
}: {
  words: string[];
  /** Milliseconds each word stays. Default 2600. */
  interval?: number;
  className?: string;
  wordClassName?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [state, setState] = useState({ index: 0, prev: -1 });
  const inView = useInView(ref);
  const reduced = usePrefersReducedMotion();

  useTicker(words.length > 1 && inView && !reduced, interval, () =>
    setState((s) => ({ index: (s.index + 1) % words.length, prev: s.index })),
  );

  return (
    <span ref={ref} className={className}>
      <AnimatedKitStyles />
      <span className="sr-only">{words[0]}</span>
      <span aria-hidden className="ak-rotate">
        {words.map((w, i) => (
          <span
            key={w}
            data-state={i === state.index ? "in" : i === state.prev ? "out" : "idle"}
            className={wordClassName}
          >
            {w}
          </span>
        ))}
      </span>
    </span>
  );
}

/**
 * "Decoder" text: random glyphs resolve left to right into the real text the
 * first time it is on screen, and again whenever `text` changes. The real text is
 * rendered on the server and stays in the layout as the sizing layer, so the
 * scramble never moves anything.
 */
export function ScrambleText({
  text,
  duration = 900,
  delay = 0,
  className,
}: {
  text: string;
  /** Milliseconds to resolve. Default 900. */
  duration?: number;
  /** Milliseconds before it starts. */
  delay?: number;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref);
  const reduced = usePrefersReducedMotion();
  const [frame, setFrame] = useState<string | null>(null);
  const played = useRef<string | null>(null);

  useEffect(() => {
    // Once per text: scrolling back to it doesn't replay.
    if (!inView || reduced || played.current === text) return;
    let raf = 0;
    let last = 0;
    let start = 0;
    const timer = window.setTimeout(() => {
      const tick = (t: number) => {
        if (!start) start = t;
        const p = (t - start) / duration;
        if (p >= 1) {
          played.current = text;
          setFrame(null);
          return;
        }
        if (t - last > 45) {
          last = t;
          setFrame(scrambleFrame(text, p));
        }
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    }, delay);
    return () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(raf);
      setFrame(null);
    };
  }, [text, inView, reduced, duration, delay]);

  return (
    <span ref={ref} className={cn("relative inline-block whitespace-pre", className)}>
      <span className={frame ? "opacity-0" : undefined}>{text}</span>
      {frame && (
        <span aria-hidden className="absolute left-0 top-0 whitespace-pre">
          {frame}
        </span>
      )}
    </span>
  );
}

/** A light sweep across the text (status lines: "Printing…"). */
export function ShimmerText({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("ak-shimmer", className)}>
      <AnimatedKitStyles />
      {children}
    </span>
  );
}

/** A lime highlighter stroke that sweeps in under the text. */
export function MarkerHighlight({ children, delay = 0.5, className }: { children: React.ReactNode; delay?: number; className?: string }) {
  return (
    <span className={cn("ak-marker", className)} style={cssVars({ "--ak-d": `${delay}s` })}>
      <AnimatedKitStyles />
      {children}
    </span>
  );
}
