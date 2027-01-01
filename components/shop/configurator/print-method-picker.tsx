"use client";

import { Check, HelpCircle } from "lucide-react";

import { cn } from "@/lib/utils";

import { formatMoney, type MethodChoice } from "./options";

const cardOn = "border-zinc-900 bg-zinc-50 ring-1 ring-zinc-900 dark:border-zinc-100 dark:bg-zinc-900 dark:ring-zinc-100";
const cardOff = "border-zinc-200 hover:border-zinc-400 dark:border-zinc-700 dark:hover:border-zinc-500";
const focusRing = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

const perShirt = (unit: number | null, available: boolean) => (unit === null ? null : `${available ? "" : "from "}${formatMoney(unit)}/shirt`);

function savingText(saving: number | null): { text: string; good: boolean } | null {
  if (saving === null) return null;
  if (saving > 0.004) return { text: `Save ${formatMoney(saving)}/shirt vs full color`, good: true };
  if (saving < -0.004) return { text: `${formatMoney(-saving)}/shirt more than full color`, good: false };
  return { text: "Same price as full color", good: false };
}

/**
 * Tee print methods as cards: full color (DTF / DTG) vs screen print with a
 * 1–4 color picker, and vinyl. Each shows its price per shirt at this
 * quantity, its minimum and (screen / vinyl) the saving against full color.
 */
export function PrintMethodPicker({ choices, current, qty, onChoose, onTopUp }: {
  choices: MethodChoice[];
  current: string | null;
  qty: number;
  onChoose: (colorspec: string) => void;
  /** Raise the quantity to a minimum (null: quantity can't be changed here). */
  onTopUp: ((min: number) => void) | null;
}) {
  const full = choices.filter((c) => c.info.kind === "dtf" || c.info.kind === "dtg");
  const screen = choices.filter((c) => c.info.kind === "screen").sort((a, b) => (a.info.colors ?? 0) - (b.info.colors ?? 0));
  const rest = choices.filter((c) => !full.includes(c) && !screen.includes(c));
  const screenOn = screen.some((c) => c.colorspec === current);
  const screenMin = screen.length ? Math.min(...screen.map((c) => c.min)) : 0;
  const screenOpen = screen.some((c) => c.available);
  const maxColors = Math.max(0, ...screen.map((c) => c.info.colors ?? 0));

  const minText = (min: number) => (min > 1 ? `Minimum ${min} shirts` : "No minimum");

  const card = (c: MethodChoice) => {
    const on = c.colorspec === current;
    const s = savingText(c.saving);
    return (
      <button key={c.colorspec} type="button" role="radio" aria-checked={on} disabled={!c.available}
        data-testid={`print-method-${c.info.kind}`}
        onClick={() => onChoose(c.colorspec)}
        className={cn("flex w-full items-start gap-3 rounded-xl border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60", focusRing, on ? cardOn : cardOff)}>
        <span className={cn("mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full border", on ? "border-zinc-900 dark:border-zinc-100" : "border-zinc-300 dark:border-zinc-600")}>
          {on && <span className="h-2 w-2 rounded-full bg-zinc-900 dark:bg-zinc-100" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">{c.info.name}</span>
          <span className="block text-xs text-muted-foreground">{c.info.blurb}</span>
          <span className="mt-1 block text-[11px] text-muted-foreground">{c.available ? minText(c.min) : `${minText(c.min)}. You have ${qty}.`}</span>
          {s && <span className={cn("mt-0.5 block text-[11px] font-semibold", s.good ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground")}>{s.text}</span>}
        </span>
        <span className="shrink-0 text-xs font-semibold tabular-nums">{perShirt(c.unit, c.available)}</span>
      </button>
    );
  };

  return (
    <div className="space-y-2">
      <div role="radiogroup" aria-label="Print method" className="grid gap-2">
        {full.map(card)}

        {screen.length > 0 && (
          <div className={cn("rounded-xl border p-3 transition-colors", screenOn ? cardOn : "border-zinc-200 dark:border-zinc-700")} data-testid="print-method-screen">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-semibold">Screen print, {maxColors > 1 ? `1–${maxColors} colors` : "1 color"}</div>
                <div className="text-xs text-muted-foreground">Solid spot colors. Lowest price at {screenMin}+ pieces.</div>
                <div className="mt-1 text-[11px] text-muted-foreground">{minText(screenMin)}. No setup fees.</div>
              </div>
            </div>
            {!screenOpen && (
              <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-zinc-100 px-3 py-2 text-xs dark:bg-zinc-800">
                <span>You have {qty} {qty === 1 ? "shirt" : "shirts"}. Screen print starts at {screenMin}.</span>
                {onTopUp && (
                  <button type="button" onClick={() => onTopUp(screenMin)} className={cn("rounded-full border border-zinc-300 bg-background px-3 py-1 font-semibold hover:bg-zinc-50 dark:border-zinc-600 dark:hover:bg-zinc-900", focusRing)}>
                    Make it {screenMin}
                  </button>
                )}
              </div>
            )}
            <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-4" aria-label="Number of ink colors">
              {screen.map((c) => {
                const on = c.colorspec === current;
                const s = savingText(c.saving);
                const n = c.info.colors ?? 1;
                return (
                  <button key={c.colorspec} type="button" role="radio" aria-checked={on} disabled={!c.available}
                    aria-label={`Screen print, ${n} ${n === 1 ? "color" : "colors"}${c.unit !== null ? `, ${perShirt(c.unit, c.available)}` : ""}${s ? `, ${s.text}` : ""}`}
                    data-testid={`screen-colors-${n}`}
                    onClick={() => onChoose(c.colorspec)}
                    className={cn("rounded-lg border px-2 py-1.5 text-center transition-colors disabled:cursor-not-allowed disabled:opacity-50", focusRing,
                      on ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900" : "border-zinc-200 bg-background hover:border-zinc-400 dark:border-zinc-700")}>
                    <span className="flex items-center justify-center gap-1 text-xs font-semibold">
                      {on && <Check className="h-3 w-3" aria-hidden />}{n} {n === 1 ? "color" : "colors"}
                    </span>
                    <span className="block text-[11px] tabular-nums opacity-80">{c.unit !== null ? formatMoney(c.unit) : "—"}</span>
                    {s?.good && <span className={cn("block text-[10px] font-semibold", on ? "" : "text-emerald-700 dark:text-emerald-400")}>−{formatMoney(c.saving ?? 0)}</span>}
                  </button>
                );
              })}
            </div>
            {screenOn && (() => {
              const s = savingText(screen.find((c) => c.colorspec === current)?.saving ?? null);
              return s ? <p className={cn("mt-1.5 text-xs font-semibold", s.good ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground")}>{s.text}</p> : null;
            })()}
          </div>
        )}

        {rest.map(card)}
      </div>

      <details className="group rounded-xl border border-zinc-200 px-3 py-2 text-xs dark:border-zinc-800">
        <summary className={cn("flex cursor-pointer list-none items-center gap-1.5 font-semibold", focusRing)}>
          <HelpCircle className="h-3.5 w-3.5" aria-hidden />How many colors is my design?
        </summary>
        <div className="mt-2 flex items-start gap-3">
          {/* A sample logo: three inks on a shirt. */}
          <svg viewBox="0 0 96 64" className="h-16 w-24 shrink-0" role="img" aria-label="Example: a logo with three ink colors on a gray shirt is 3 colors">
            <rect x="1" y="1" width="94" height="62" rx="8" fill="#a1a1aa" />
            <circle cx="30" cy="30" r="15" fill="#dc2626" />
            <rect x="42" y="18" width="30" height="10" rx="2" fill="#facc15" />
            <rect x="42" y="33" width="38" height="8" rx="2" fill="#111827" />
            <text x="48" y="58" textAnchor="middle" fontSize="8" fontWeight="700" fill="#fff" fontFamily="ui-sans-serif, system-ui">= 3 colors</text>
          </svg>
          <ul className="list-disc space-y-0.5 pl-4 text-muted-foreground">
            <li>Count each ink color in your design.</li>
            <li>The shirt color doesn&apos;t count.</li>
            <li>White ink on a dark shirt counts as a color.</li>
            <li>Photos, gradients or more than {maxColors || 4} colors? Choose full color.</li>
          </ul>
        </div>
      </details>
    </div>
  );
}
