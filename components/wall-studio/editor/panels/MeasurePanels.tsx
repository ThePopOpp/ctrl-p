"use client";

import { useState } from "react";
import { Loader2, Pencil, Ruler, Scissors, Sparkles, SquareDashed, Trash2 } from "lucide-react";

import { btn, btnPrimary, Hint, inputCls, NumberField, Section, Toggle } from "@/components/wall-studio/editor/ui";
import type { Editor } from "@/components/wall-studio/editor/use-wall-editor";
import { cn } from "@/lib/utils";
import { formatFeet, lineLengthFt, REFERENCE_PRESETS, toInches, type LengthUnit } from "@/lib/wall-studio/calibration";
import { money } from "@/lib/wall-studio/pricing";
import { quoteWall, wallDims } from "@/lib/wall-studio/walls";

export function MeasurePanel({ ed }: { ed: Editor }) {
  const w = ed.wall;
  const dims = wallDims(w);
  const d = ed.designOf(w);
  const q = quoteWall(w, d?.product ?? null, ed.rules);
  const refs = ed.doc.refs.filter((r) => r.wallId === w.id);
  const [customValue, setCustomValue] = useState("");
  const [unit, setUnit] = useState<LengthUnit>("in");
  const preset = REFERENCE_PRESETS.find((p) => p.id === ed.refSpec.preset) ?? REFERENCE_PRESETS[0];

  function pickPreset(id: string) {
    const p = REFERENCE_PRESETS.find((x) => x.id === id)!;
    if (p.inches) ed.setRefSpec({ preset: p.id, inches: p.inches });
    else {
      const v = toInches(parseFloat(customValue), unit);
      ed.setRefSpec({ preset: p.id, inches: Number.isFinite(v) && v > 0 ? v : null });
    }
  }
  function setCustom(value: string, u: LengthUnit) {
    setCustomValue(value);
    setUnit(u);
    const v = toInches(parseFloat(value), u);
    ed.setRefSpec({ preset: "custom", inches: Number.isFinite(v) && v > 0 ? v : null });
  }

  const drawing = ed.mode === "calibrate";
  const taping = ed.mode === "tape";

  return (
    <>
      <Section title={`${w.name} size`}>
        <div className="mb-2 grid grid-cols-2 gap-2">
          <NumberField label="Width" suffix="ft" value={dims.w} onCommit={(v) => ed.act({ type: "setDims", id: w.id, dims: { w: v } })} />
          <NumberField label="Height" suffix="ft" value={dims.h} onCommit={(v) => ed.act({ type: "setDims", id: w.id, dims: { h: v } })} />
        </div>
        <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-[12.5px] leading-relaxed text-zinc-700 dark:border-zinc-800 dark:bg-zinc-800/40 dark:text-zinc-300">
          <strong className="text-[14px] tabular-nums text-zinc-900 dark:text-zinc-100">
            {formatFeet(dims.w)} × {formatFeet(dims.h)}
          </strong>{" "}
          · <span className="tabular-nums">{q.sqft} sq ft</span>
          {q.sqft < ed.rules.minSqft && <span className="text-zinc-500"> (billed at {ed.rules.minSqft} min)</span>}
          {d?.product && (
            <>
              <br />
              Materials <strong className="tabular-nums">{money(q.materials)}</strong>
            </>
          )}
        </div>
        <Hint className="mt-2">Type the size if you know it, or measure it from the photo below. Moving the corners rescales it.</Hint>
      </Section>

      <Section title="Measure from the photo">
        <p className="mb-2 text-[12px] text-zinc-600 dark:text-zinc-300">1. What will you draw over?</p>
        <div className="mb-2 flex flex-col gap-1" role="radiogroup" aria-label="Reference object">
          {REFERENCE_PRESETS.map((p) => {
            const on = ed.refSpec.preset === p.id;
            return (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => pickPreset(p.id)}
                className={cn(
                  "flex items-center justify-between gap-2 rounded-md border-[1.5px] px-2.5 py-1.5 text-left text-[12.5px] transition-colors",
                  on ? "border-[color:var(--ws-accent)] bg-zinc-50 font-semibold text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100" : "border-zinc-200 text-zinc-700 hover:border-zinc-400 dark:border-zinc-700 dark:text-zinc-300",
                )}
              >
                <span>{p.label}</span>
                {p.inches && <span className="text-[11px] tabular-nums text-zinc-500">{formatFeet(p.inches / 12)}</span>}
              </button>
            );
          })}
        </div>
        {preset.id === "custom" && (
          <div className="mb-2 flex gap-2">
            <input
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              value={customValue}
              placeholder="Length"
              aria-label="Measured length"
              onChange={(e) => setCustom(e.target.value, unit)}
              className={inputCls}
            />
            <select value={unit} onChange={(e) => setCustom(customValue, e.target.value as LengthUnit)} aria-label="Unit" className={cn(inputCls, "w-20")}>
              <option value="in">in</option>
              <option value="ft">ft</option>
              <option value="cm">cm</option>
            </select>
          </div>
        )}
        <Hint className="mb-2">{preset.hint}</Hint>
        <p className="mb-2 text-[12px] text-zinc-600 dark:text-zinc-300">2. Draw a line over it, on this wall.</p>
        <button
          type="button"
          className={cn(drawing ? btnPrimary : btn, "w-full")}
          aria-pressed={drawing}
          onClick={() => ed.setMode(drawing ? "edit" : "calibrate")}
          disabled={!ed.refSpec.inches}
        >
          <Pencil className="h-4 w-4" aria-hidden />
          {drawing ? "Drawing… (click Done when finished)" : "Draw reference line"}
        </button>
        {refs.length > 0 && (
          <ul className="mt-2 flex flex-col gap-1">
            {refs.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2 rounded-md bg-cyan-50 px-2.5 py-1.5 text-[12px] text-cyan-900 dark:bg-cyan-950/40 dark:text-cyan-200">
                <span>
                  {REFERENCE_PRESETS.find((p) => p.id === r.preset)?.label ?? "Reference"} · {formatFeet(r.inches / 12)}
                </span>
                <button type="button" aria-label="Remove this reference" onClick={() => ed.act({ type: "removeRef", refId: r.id })} className="text-cyan-800 hover:text-red-600 dark:text-cyan-300">
                  <Trash2 className="h-3.5 w-3.5" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
        <Hint className="mt-2">
          One line sets the scale and keeps the wall&apos;s proportions. Add a second one the other way (a door&apos;s height and its width) to measure width and height separately.
        </Hint>
      </Section>

      <Section
        title="Measuring tape"
        action={
          ed.doc.lines.length > 0 ? (
            <button type="button" className="text-[11.5px] font-medium text-zinc-700 underline underline-offset-2 dark:text-zinc-300" onClick={() => ed.act({ type: "clearLines" })}>
              Clear all
            </button>
          ) : undefined
        }
      >
        <button type="button" className={cn(taping ? btnPrimary : btn, "w-full")} aria-pressed={taping} onClick={() => ed.setMode(taping ? "edit" : "tape")}>
          <Ruler className="h-4 w-4" aria-hidden />
          {taping ? "Measuring… (click Done when finished)" : "Measure something on the wall"}
        </button>
        {ed.doc.lines.length > 0 && (
          <ul className="mt-2 flex flex-col gap-1">
            {ed.doc.lines.map((l, i) => {
              const lw = ed.doc.walls.find((x) => x.id === l.wallId);
              const ft = lw ? lineLengthFt(lw.corners, wallDims(lw), l.a, l.b) : 0;
              return (
                <li key={l.id} className="flex items-center justify-between gap-2 rounded-md bg-yellow-50 px-2.5 py-1.5 text-[12px] text-yellow-900 dark:bg-yellow-950/30 dark:text-yellow-200">
                  <span>
                    Line {i + 1} on {lw?.name}: <strong className="tabular-nums">{formatFeet(ft)}</strong> <span className="tabular-nums text-yellow-700/80 dark:text-yellow-300/70">({Math.round(ft * 12 * 10) / 10} in)</span>
                  </span>
                  <button type="button" aria-label={`Remove line ${i + 1}`} onClick={() => ed.act({ type: "removeLine", lineId: l.id })} className="hover:text-red-600">
                    <Trash2 className="h-3.5 w-3.5" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <Hint className="mt-2">Lines are measured on the wall that&apos;s selected when you draw them, in perspective. Hold Shift for a straight line.</Hint>
      </Section>

      <Section title="Precision">
        <Toggle label="Snap corners" hint="To the photo's edges and other walls (or hold Alt)" checked={ed.snapOn} onChange={ed.setSnapOn} />
      </Section>
    </>
  );
}

export function CutoutsPanel({ ed, onFindOpenings, aiOff, busy }: { ed: Editor; onFindOpenings: () => void; aiOff?: boolean; busy?: boolean }) {
  const w = ed.wall;
  const poly = ed.mode === "cut-poly";
  const rect = ed.mode === "cut-rect";
  return (
    <>
      <Section title={`Cutouts on ${w.name}`}>
        <Hint className="mb-3">
          Keep windows, doors, outlets or furniture clear of the design. Cutouts are printed full and trimmed on site, so they never change the price.
        </Hint>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" aria-pressed={rect} className={rect ? btnPrimary : btn} onClick={() => ed.setMode(rect ? "edit" : "cut-rect")}>
            <SquareDashed className="h-4 w-4" aria-hidden />
            Rectangle
          </button>
          <button type="button" aria-pressed={poly} className={poly ? btnPrimary : btn} onClick={() => ed.setMode(poly ? "edit" : "cut-poly")}>
            <Scissors className="h-4 w-4" aria-hidden />
            Outline shape
          </button>
        </div>
        <Hint className="mt-2">
          {rect
            ? "Drag over a window or door: the rectangle follows the wall's perspective."
            : poly
              ? "Click around the shape. Click the first point, double-click or press Enter to finish; Backspace undoes a point."
              : "Rectangle is quickest for windows and doors; Outline handles any shape."}
        </Hint>
        <button type="button" className={cn(btn, "mt-3 w-full")} onClick={onFindOpenings} disabled={aiOff || busy}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Sparkles className="h-4 w-4 text-violet-600" aria-hidden />}
          {busy ? "Looking for windows & doors…" : "Find windows & doors with AI"}
        </button>
        {aiOff && <Hint className="mt-1.5">The AI helpers aren&apos;t switched on right now; draw cutouts by hand.</Hint>}
      </Section>
      <Section
        title="This wall's cutouts"
        action={
          w.cutouts.length > 0 ? (
            <button type="button" className="text-[11.5px] font-medium text-zinc-700 underline underline-offset-2 dark:text-zinc-300" onClick={() => ed.act({ type: "setCutouts", id: w.id, cutouts: [] })}>
              Remove all
            </button>
          ) : undefined
        }
      >
        {w.cutouts.length === 0 ? (
          <Hint>None yet.</Hint>
        ) : (
          <ul className="flex flex-col gap-1">
            {w.cutouts.map((c, i) => (
              <li key={i} className="flex items-center justify-between rounded-md bg-zinc-50 px-2.5 py-1.5 text-[12px] text-zinc-700 dark:bg-zinc-800/50 dark:text-zinc-300">
                <span>
                  Cutout {i + 1} · {c.pts.length} points
                </span>
                <button type="button" aria-label={`Remove cutout ${i + 1}`} onClick={() => ed.act({ type: "removeCutout", id: w.id, index: i })} className="hover:text-red-600">
                  <Trash2 className="h-3.5 w-3.5" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
        <Hint className="mt-2">Drag a cutout on the wall to move it.</Hint>
      </Section>
    </>
  );
}
