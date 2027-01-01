"use client";

import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/** Donut progress ring with the step number ("01") in the middle; fills step/total. */
export function StepRing({ step, total }: { step: number; total: number }) {
  const r = 23;
  const c = 2 * Math.PI * r;
  const pct = Math.min(1, Math.max(0, step / total));
  return (
    <div className="relative h-14 w-14 shrink-0" role="img" aria-label={`Step ${step} of ${total}`}>
      <svg viewBox="0 0 56 56" className="h-14 w-14 -rotate-90" aria-hidden>
        <circle cx="28" cy="28" r={r} fill="none" strokeWidth="5" className="stroke-zinc-200 dark:stroke-zinc-800" />
        <circle
          cx="28"
          cy="28"
          r={r}
          fill="none"
          strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct)}
          className="stroke-zinc-900 transition-[stroke-dashoffset] duration-500 ease-out motion-reduce:transition-none dark:stroke-zinc-100"
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center text-sm font-semibold tabular-nums">{String(step).padStart(2, "0")}</span>
    </div>
  );
}

/**
 * Typeform-style step card: small uppercase eyebrow, big title, progress ring
 * top-right, animated body (slides in from the direction of travel), footer.
 * overflow-clip (not hidden) so a sticky block inside (the print-zone map on
 * phones) still sticks to the page.
 */
export function StepCard({
  eyebrow,
  title,
  description,
  step,
  total,
  direction,
  children,
  footer,
}: {
  eyebrow: string;
  title: string;
  description?: ReactNode;
  step: number;
  total: number;
  direction: "forward" | "back";
  children: ReactNode;
  footer: ReactNode;
}) {
  return (
    <section className="overflow-clip rounded-2xl border border-zinc-200 bg-card text-card-foreground shadow-sm dark:border-zinc-800">
      <div key={step} className={cn("motion-reduce:animate-none", direction === "forward" ? "animate-slide-in-right" : "animate-slide-in-left")}>
        <header className="flex items-start justify-between gap-4 px-5 pt-5 sm:px-7 sm:pt-7">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              Step {step} of {total} · {eyebrow}
            </p>
            <h2 className="mt-1.5 text-2xl font-bold leading-tight tracking-tight sm:text-[28px]">{title}</h2>
            {description ? <p className="mt-1.5 text-sm text-muted-foreground">{description}</p> : null}
          </div>
          <StepRing step={step} total={total} />
        </header>
        <div className="space-y-6 px-5 py-6 sm:px-7">{children}</div>
      </div>
      <footer className="border-t border-zinc-200 bg-zinc-50/70 px-5 py-4 dark:border-zinc-800 dark:bg-zinc-900/40 sm:px-7">{footer}</footer>
    </section>
  );
}

/** A labelled block inside a step ("Product Specifications", "Quantity"…). */
export function StepSection({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div>
      <div className="mb-2.5 flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-semibold">{title}</h3>
        {hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
      </div>
      {children}
    </div>
  );
}

/** Field label + control. */
export function Field({ label, htmlFor, children, className }: { label: string; htmlFor?: string; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <label htmlFor={htmlFor} className="mb-1.5 block text-xs font-medium text-muted-foreground">{label}</label>
      {children}
    </div>
  );
}

/** Dark pill (Continue / Add to cart). */
export const primaryPill =
  "inline-flex h-11 items-center justify-center gap-2 rounded-full bg-zinc-900 px-6 text-sm font-semibold text-white transition-colors hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300";
/** Outline pill (Back). */
export const outlinePill =
  "inline-flex h-11 items-center justify-center gap-2 rounded-full border border-zinc-300 bg-background px-5 text-sm font-semibold transition-colors hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-800";
