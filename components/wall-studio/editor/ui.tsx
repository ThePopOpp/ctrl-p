"use client";

import { useEffect, useId, useRef, useState } from "react";

import { cn } from "@/lib/utils";

// Small building blocks for the editor panels, in the designer's style
// (public/designer.html: cfg sections, opt buttons, dark primary buttons).

export const btn =
  "inline-flex items-center justify-center gap-1.5 rounded-md border border-zinc-200 bg-white px-3 py-2 text-[12.5px] font-medium text-zinc-800 transition-colors hover:border-zinc-400 hover:text-zinc-950 disabled:pointer-events-none disabled:opacity-45 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[color:var(--ws-accent)] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:border-zinc-500";
export const btnPrimary =
  "inline-flex items-center justify-center gap-1.5 rounded-md bg-zinc-900 px-3 py-2 text-[12.5px] font-semibold text-white transition-colors hover:bg-zinc-800 disabled:pointer-events-none disabled:opacity-45 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[color:var(--ws-accent)] dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white";
export const btnAccent =
  "inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-[12.5px] font-semibold text-white transition-opacity hover:opacity-90 disabled:pointer-events-none disabled:opacity-45 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-zinc-900 dark:focus-visible:outline-white";
export const optBtn = (on: boolean) =>
  cn(
    "inline-flex items-center justify-center gap-1 rounded-md border-[1.5px] px-2.5 py-1.5 text-[11.5px] font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[color:var(--ws-accent)]",
    on
      ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
      : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-400 hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-zinc-500",
  );
export const inputCls =
  "w-full rounded-md border-[1.5px] border-zinc-200 bg-white px-2.5 py-1.5 text-[13px] text-zinc-900 outline-none transition-colors focus:border-[color:var(--ws-accent)] dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100";

export function Section({
  title,
  children,
  action,
  className,
}: {
  title: string;
  children: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("border-b border-zinc-100 px-4 py-3.5 last:border-b-0 dark:border-zinc-800", className)}>
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <h3 className="text-[11px] font-bold uppercase tracking-[0.06em] text-zinc-600 dark:text-zinc-400">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Hint({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={cn("text-[11.5px] leading-relaxed text-zinc-500 dark:text-zinc-400", className)}>{children}</p>;
}

/**
 * A labelled slider that records ONE undo step per drag (or per run of key
 * presses): `onStart` at the start, `onLive` while moving, `onEnd` at the end.
 */
export function RangeRow({
  label,
  value,
  min,
  max,
  step = 1,
  display,
  onStart,
  onLive,
  onEnd,
  disabled,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  display?: string;
  onStart: () => void;
  onLive: (v: number) => void;
  onEnd: () => void;
  disabled?: boolean;
}) {
  const id = useId();
  const active = useRef(false);
  const begin = () => {
    if (active.current) return;
    active.current = true;
    onStart();
  };
  const end = () => {
    if (!active.current) return;
    active.current = false;
    onEnd();
  };
  return (
    <div className="mb-3 last:mb-0">
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-[12px] font-medium text-zinc-600 dark:text-zinc-300">
          {label}
        </label>
        <span className="text-[11px] tabular-nums text-zinc-500">{display ?? value}</span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onPointerDown={begin}
        onPointerUp={end}
        onKeyDown={(e) => {
          if (/^(Arrow|Page|Home|End)/.test(e.key)) begin();
        }}
        onKeyUp={end}
        onBlur={end}
        onChange={(e) => {
          begin();
          onLive(Number(e.target.value));
        }}
        className="w-full disabled:opacity-40"
        style={{ accentColor: "var(--ws-accent)" }}
      />
    </div>
  );
}

/** A number field that commits on blur / Enter (one undo step), not on every keystroke. */
export function NumberField({
  label,
  value,
  onCommit,
  min = 0.5,
  max = 250,
  step = 0.5,
  suffix,
}: {
  label: string;
  value: number;
  onCommit: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
}) {
  const id = useId();
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = () => {
    const v = parseFloat(text);
    if (Number.isFinite(v) && v >= min && v <= max) {
      if (v !== value) onCommit(v);
    } else setText(String(value));
  };
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-[11px] font-medium text-zinc-500">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type="number"
          inputMode="decimal"
          min={min}
          max={max}
          step={step}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commit();
            }
          }}
          className={cn(inputCls, suffix && "pr-8")}
        />
        {suffix && <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-zinc-400">{suffix}</span>}
      </div>
    </div>
  );
}

export function Toggle({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: string }) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-3 py-1">
      <label htmlFor={id} className="text-[12.5px] text-zinc-700 dark:text-zinc-300">
        {label}
        {hint && <span className="block text-[11px] text-zinc-500">{hint}</span>}
      </label>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative h-5 w-9 shrink-0 rounded-full transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--ws-accent)]",
          checked ? "bg-zinc-900 dark:bg-zinc-100" : "bg-zinc-200 dark:bg-zinc-700",
        )}
      >
        <span
          className={cn(
            "absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform dark:bg-zinc-900",
            checked && "translate-x-4",
          )}
        />
      </button>
    </div>
  );
}
