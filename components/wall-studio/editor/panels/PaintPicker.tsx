"use client";

import { useEffect, useRef, useState } from "react";
import { Pipette, RotateCcw } from "lucide-react";

import { btn, Hint, inputCls, Section } from "@/components/wall-studio/editor/ui";
import type { Design, Editor } from "@/components/wall-studio/editor/use-wall-editor";
import { cn } from "@/lib/utils";
import { lightness, normalizeHex, paintLabel, PAINT_PRESETS } from "@/lib/wall-studio/color-match";

// Paint colour for a color-match design: preset swatches, any colour from the
// system picker or a hex code, and (Chrome / Edge) an eyedropper to match a
// colour already in the room photo. Slats and wall are painted the same colour.

type EyeDropperCtor = new () => { open: () => Promise<{ sRGBHex: string }> };

export function PaintPicker({ ed, design }: { ed: Editor; design: Design }) {
  const wall = ed.wall;
  const current = design.paint ?? normalizeHex(design.accent) ?? "#62806a";
  const [hex, setHex] = useState(current.toUpperCase());
  const [bad, setBad] = useState(false);
  const live = useRef(false);
  const [dropper, setDropper] = useState<EyeDropperCtor | null>(null);

  useEffect(() => {
    setHex(current.toUpperCase());
    setBad(false);
  }, [current]);
  useEffect(() => {
    const E = (window as unknown as { EyeDropper?: EyeDropperCtor }).EyeDropper;
    if (E) setDropper(() => E);
  }, []);

  const set = (paint: string | null) => ed.act({ type: "setPaint", id: wall.id, paint });

  // The system colour picker fires on every move: one undo step per pick.
  const onLive = (value: string) => {
    if (!live.current) {
      ed.beginGesture();
      live.current = true;
    }
    ed.actLive({ type: "setPaint", id: wall.id, paint: value });
  };
  const endLive = () => {
    if (live.current) {
      ed.endGesture();
      live.current = false;
    }
  };

  async function pickFromPhoto() {
    if (!dropper) return;
    try {
      const { sRGBHex } = await new dropper().open();
      const h = normalizeHex(sRGBHex);
      if (h) {
        set(h);
        ed.notify(`Matched ${h.toUpperCase()}.`, "success");
      }
    } catch {
      /* cancelled */
    }
  }

  const applyHex = () => {
    const h = normalizeHex(hex);
    if (!h) return setBad(true);
    setBad(false);
    set(h);
  };

  return (
    <Section
      title="Paint color"
      action={
        design.paint ? (
          <button type="button" className="inline-flex items-center gap-1 text-[11.5px] font-medium text-zinc-700 dark:text-zinc-300" onClick={() => set(null)}>
            <RotateCcw className="h-3 w-3" aria-hidden /> Design color
          </button>
        ) : undefined
      }
    >
      <div className="mb-2.5 flex items-center gap-2.5">
        <span aria-hidden className="h-9 w-9 shrink-0 rounded-lg border border-black/10 shadow-inner" style={{ background: current }} />
        <div className="min-w-0">
          <p className="truncate text-[13px] font-semibold text-zinc-900 dark:text-zinc-100">{paintLabel(current)}</p>
          <p className="text-[11px] text-zinc-500">Slats and wall painted to match</p>
        </div>
      </div>

      <div className="mb-3 grid grid-cols-6 gap-1.5" role="group" aria-label="Paint colors">
        {PAINT_PRESETS.map((p) => {
          const on = p.hex === current;
          return (
            <button
              key={p.hex}
              type="button"
              title={p.name}
              aria-label={p.name}
              aria-pressed={on}
              onClick={() => set(p.hex)}
              className={cn(
                "relative aspect-square w-full rounded-md border border-black/10 transition-transform hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[color:var(--ws-accent)]",
                on && "ring-2 ring-[color:var(--ws-accent)] ring-offset-1 dark:ring-offset-zinc-900",
              )}
              style={{ background: p.hex }}
            >
              {on && <span aria-hidden className={cn("absolute inset-0 m-auto h-1.5 w-1.5 rounded-full", lightness(p.hex) > 0.6 ? "bg-zinc-900" : "bg-white")} />}
            </button>
          );
        })}
      </div>

      <div className="flex items-center gap-2">
        <label className="relative h-9 w-11 shrink-0 cursor-pointer overflow-hidden rounded-md border border-zinc-300 dark:border-zinc-600" title="Any color">
          <span className="sr-only">Pick any color</span>
          <input
            type="color"
            value={current}
            onChange={(e) => onLive(e.target.value)}
            onBlur={endLive}
            className="absolute -inset-2 h-[calc(100%+16px)] w-[calc(100%+16px)] cursor-pointer border-0 p-0"
          />
        </label>
        <input
          value={hex}
          onChange={(e) => {
            setHex(e.target.value);
            setBad(false);
          }}
          onBlur={applyHex}
          onKeyDown={(e) => {
            if (e.key === "Enter") applyHex();
          }}
          aria-label="Hex color code"
          aria-invalid={bad || undefined}
          spellCheck={false}
          maxLength={7}
          placeholder="#62806A"
          className={cn(inputCls, "font-mono uppercase", bad && "border-red-500")}
        />
        {dropper && (
          <button type="button" onClick={() => void pickFromPhoto()} className={cn(btn, "shrink-0 px-2.5")} title="Match a color in your photo">
            <Pipette className="h-3.5 w-3.5" aria-hidden />
            <span className="sr-only">Match a color in your photo</span>
          </button>
        )}
      </div>
      {bad && <p className="mt-1 text-[11px] text-red-600">Use a hex code like #62806A.</p>}
      <Hint className="mt-2">
        {dropper ? "Tip: use the eyedropper to match a color already in your room. " : ""}Screens vary, so we confirm the exact paint match before we make your slats.
      </Hint>
    </Section>
  );
}
