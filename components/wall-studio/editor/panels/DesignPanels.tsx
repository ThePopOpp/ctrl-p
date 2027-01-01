"use client";

import { useMemo, useRef, useState } from "react";
import { Copy, Lightbulb, Plus, RotateCcw, Search, Sparkles, Trash2 } from "lucide-react";

import { MultiSelect } from "@/components/wall-studio/editor/multi-select";
import { PaintPicker } from "@/components/wall-studio/editor/panels/PaintPicker";
import { btn, Hint, inputCls, optBtn, RangeRow, Section } from "@/components/wall-studio/editor/ui";
import type { Editor } from "@/components/wall-studio/editor/use-wall-editor";
import { cn } from "@/lib/utils";
import { isColorMatchSlug } from "@/lib/wall-studio/color-match";
import { SURFACE_W } from "@/lib/wall-studio/constants";
import { tileWidthInches } from "@/lib/wall-studio/editor-geometry";
import { drawnTilePx, REAL_SIZE_SCALE } from "@/lib/wall-studio/tiles";
import { money } from "@/lib/wall-studio/pricing";
import { tileSrc } from "@/lib/wall-studio/tiles";
import { WS_CATEGORIES, WS_CATEGORY_LABEL, WS_STYLES, type WsCategory } from "@/lib/wall-studio/types";
import { formatFeet } from "@/lib/wall-studio/calibration";
import {
  bandPatch,
  COVER_PRESETS,
  coverAnchor,
  coverBand,
  coveredDims,
  coverFeet,
  DEFAULT_ADJUST,
  MAX_WALLS,
  moveCoverEdge,
  presetBand,
  wallDims,
  type CoverAnchor,
  type WallAdjust,
} from "@/lib/wall-studio/walls";

/** `onPicked` runs after a design is put on the wall (the desktop editor slides out Adjust). */
export function DesignsPanel({ ed, onPicked }: { ed: Editor; onPicked?: () => void }) {
  const [q, setQ] = useState("");
  // Multi-select filters: nothing chosen = everything.
  const [cats, setCats] = useState<WsCategory[]>([]);
  const [styles, setStyles] = useState<string[]>([]);
  // Only offer options that have designs behind them.
  const typeOptions = useMemo(
    () =>
      WS_CATEGORIES.map((c) => ({ value: c.value, label: c.label, hint: c.blurb, count: ed.products.filter((p) => p.category === c.value).length })).filter((o) => o.count > 0),
    [ed.products],
  );
  const styleOptions = useMemo(
    () =>
      WS_STYLES.map((s) => ({ value: s, label: s, count: ed.products.filter((p) => p.style === s && (cats.length === 0 || cats.includes(p.category))).length })).filter((o) => o.count > 0),
    [ed.products, cats],
  );
  // A style stays chosen only while the chosen types still have it.
  const activeStyles = useMemo(() => styles.filter((s) => styleOptions.some((o) => o.value === s)), [styles, styleOptions]);
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return ed.products.filter(
      (p) =>
        (cats.length === 0 || cats.includes(p.category)) &&
        (activeStyles.length === 0 || (p.style != null && activeStyles.includes(p.style))) &&
        (!needle || [p.name, p.style, p.description, WS_CATEGORY_LABEL[p.category]].some((t) => t?.toLowerCase().includes(needle))),
    );
  }, [ed.products, q, cats, activeStyles]);
  const current = ed.wall.designId;
  const design = ed.designOf(ed.wall);
  const paintRef = useRef<HTMLDivElement>(null);

  function apply(id: string) {
    ed.act({ type: "setDesign", id: ed.wall.id, designId: id });
    onPicked?.();
    // Color-match designs take any paint colour: bring the picker into view.
    if (isColorMatchSlug(ed.productsById[id]?.slug)) {
      requestAnimationFrame(() => paintRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
    }
  }

  return (
    <>
      {design?.colorMatch && (
        <div ref={paintRef} data-tour="paint" className="scroll-mt-2">
          <PaintPicker ed={ed} design={design} />
        </div>
      )}
      <Section
        title={`Designs for ${ed.wall.name}`}
        action={
          ed.doc.walls.length > 1 && current ? (
            <button
              type="button"
              className="text-[11.5px] font-medium text-zinc-700 underline underline-offset-2 dark:text-zinc-300"
              onClick={() => {
                const paint = ed.wall.paint;
                ed.act(
                  ed.doc.walls.flatMap((w) => [
                    { type: "setDesign" as const, id: w.id, designId: current },
                    ...(paint ? [{ type: "setPaint" as const, id: w.id, paint }] : []),
                  ]),
                );
                ed.notify("Design applied to every wall.", "success");
              }}
            >
              Use on all walls
            </button>
          ) : undefined
        }
      >
        <div className="relative mb-2">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search designs" aria-label="Search designs" className={cn(inputCls, "pl-8")} />
        </div>
        <MultiSelect className="mb-2" label="Type" placeholder="All types" options={typeOptions} value={cats} onChange={(v) => setCats(v as WsCategory[])} />
        {styleOptions.length > 1 && <MultiSelect className="mb-3" label="Style" placeholder="Any style" options={styleOptions} value={activeStyles} onChange={setStyles} />}
        {(cats.length > 0 || activeStyles.length > 0 || q) && (
          <p className="-mt-1 mb-2 text-[11px] text-zinc-500 dark:text-zinc-400">
            {list.length} design{list.length === 1 ? "" : "s"}
          </p>
        )}
        {list.length === 0 ? (
          <Hint>No designs match.</Hint>
        ) : (
          <ul className="grid grid-cols-2 gap-2">
            {list.map((p) => {
              const on = current === p.id;
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => apply(p.id)}
                    aria-pressed={on}
                    title={p.description ? `${p.name}: ${p.description}` : p.name}
                    className={cn(
                      "block w-full overflow-hidden rounded-lg border-[1.5px] bg-white text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[color:var(--ws-accent)] dark:bg-zinc-900",
                      on ? "border-[color:var(--ws-accent)] ring-2 ring-[color:var(--ws-accent)]/30" : "border-zinc-200 hover:border-zinc-400 dark:border-zinc-700 dark:hover:border-zinc-500",
                    )}
                  >
                    <span
                      aria-hidden
                      className="block h-20 w-full"
                      style={{ backgroundImage: `url("${on && design?.paint ? design.src : tileSrc(p)}")`, backgroundSize: p.repeat_pattern ? "70px" : "cover", backgroundPosition: "center" }}
                    />
                    <span className="block px-2 pb-1.5 pt-1">
                      <span className="block truncate text-[12px] font-semibold text-zinc-900 dark:text-zinc-100">{on && design?.paint ? design.name : p.name}</span>
                      <span className="block text-[10.5px] text-zinc-500">
                        {WS_CATEGORY_LABEL[p.category]} · {money(p.price_per_sqft)}/sq ft
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Section>
      {ed.customDesigns.length > 0 && (
        <Section title="Your AI patterns">
          <ul className="grid grid-cols-3 gap-2">
            {ed.customDesigns.map((d) => (
              <li key={d.id}>
                <button
                  type="button"
                  onClick={() => apply(d.id)}
                  aria-pressed={current === d.id}
                  title={d.name}
                  className={cn(
                    "relative block aspect-square w-full overflow-hidden rounded-lg border-[1.5px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[color:var(--ws-accent)]",
                    current === d.id ? "border-[color:var(--ws-accent)]" : "border-zinc-200 dark:border-zinc-700",
                  )}
                  style={{ backgroundImage: `url("${d.src}")`, backgroundSize: "cover" }}
                >
                  <span className="absolute left-1 top-1 rounded bg-violet-600 px-1 text-[9px] font-bold text-white">AI</span>
                  <span className="sr-only">{d.name}</span>
                </button>
              </li>
            ))}
          </ul>
          <Hint className="mt-2">AI patterns are a preview only (this session). Save the look and contact us to have one printed.</Hint>
        </Section>
      )}
    </>
  );
}

export function AdjustPanel({ ed }: { ed: Editor }) {
  const w = ed.wall;
  const a = w.adjust;
  const d = ed.designOf(w);
  const dims = wallDims(w);
  const [name, setName] = useState(w.name);
  const [nameFor, setNameFor] = useState(w.id);
  const band = coverBand(a);
  const bandAnchor = coverAnchor(band);
  // Floor up / ceiling down: follows the wall's band; remembered while the design covers the full height.
  const [anchor, setAnchor] = useState<Exclude<CoverAnchor, "band">>(bandAnchor === "ceiling" ? "ceiling" : "floor");
  if (nameFor !== w.id) {
    setNameFor(w.id);
    setName(w.name);
    setAnchor(bandAnchor === "ceiling" ? "ceiling" : "floor");
  }
  const full = band.bottom <= 0 && band.top >= 1;
  if (!full && bandAnchor !== "band" && bandAnchor !== anchor) setAnchor(bandAnchor);
  const shownAnchor: CoverAnchor = full ? anchor : bandAnchor;
  const ft = coverFeet(w);
  const bandH = coveredDims(w).h;

  function chooseAnchor(next: Exclude<CoverAnchor, "band">) {
    setAnchor(next);
    // Same height, anchored the other way.
    if (!full) ed.act({ type: "setAdjust", id: w.id, patch: bandPatch(presetBand(band.top - band.bottom, next)) });
  }
  const edgeSlider = (edge: "top" | "bottom") => ({
    onStart: ed.beginGesture,
    onLive: (v: number) => ed.actLive({ type: "setAdjust", id: w.id, patch: bandPatch(moveCoverEdge(coverBand(w.adjust), edge, v / 100)) }),
    onEnd: ed.endGesture,
  });

  const slider = (key: keyof WallAdjust) => ({
    onStart: ed.beginGesture,
    onLive: (v: number) => ed.actLive({ type: "setAdjust", id: w.id, patch: { [key]: v } }),
    onEnd: ed.endGesture,
  });
  const tilePx = drawnTilePx(a.scale, d?.tileInches, dims.w, SURFACE_W);
  const offsetRange = d?.repeat ? Math.max(120, Math.round(tilePx)) : 700;
  const scaleLabel = d?.tileInches
    ? `${Math.round((a.scale / REAL_SIZE_SCALE) * 100) === 100 ? "True size" : `${Math.round((a.scale / REAL_SIZE_SCALE) * 100)}% of true size`} · ${tileWidthInches(tilePx, dims.w, SURFACE_W)} in tile`
    : `tile ≈ ${tileWidthInches(a.scale, dims.w, SURFACE_W)} in wide`;

  return (
    <>
      <Section
        title="Walls"
        action={
          <button
            type="button"
            className="inline-flex items-center gap-1 text-[11.5px] font-medium text-zinc-700 disabled:opacity-40 dark:text-zinc-300"
            disabled={ed.doc.walls.length >= MAX_WALLS}
            onClick={() => ed.act({ type: "addWall" })}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden /> Add wall
          </button>
        }
      >
        <ul className="mb-2 flex flex-col gap-1">
          {ed.doc.walls.map((x) => {
            const xd = ed.designOf(x);
            const on = x.id === w.id;
            return (
              <li key={x.id}>
                <button
                  type="button"
                  onClick={() => ed.act({ type: "select", id: x.id })}
                  aria-pressed={on}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12.5px] transition-colors",
                    on ? "bg-zinc-100 font-semibold text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100" : "text-zinc-600 hover:bg-zinc-50 dark:text-zinc-300 dark:hover:bg-zinc-800/60",
                  )}
                >
                  <span aria-hidden className="h-6 w-6 shrink-0 rounded border border-black/10" style={{ backgroundImage: xd ? `url("${xd.src}")` : undefined, backgroundSize: "cover", backgroundColor: xd ? undefined : "#e4e4e7" }} />
                  <span className="min-w-0 flex-1 truncate">{x.name}</span>
                  <span className="shrink-0 text-[11px] tabular-nums text-zinc-500">{xd?.name ?? "No design"}</span>
                </button>
              </li>
            );
          })}
        </ul>
        <div className="flex items-end gap-2">
          <label className="min-w-0 flex-1">
            <span className="mb-1 block text-[11px] font-medium text-zinc-500">Name</span>
            <input
              value={name}
              maxLength={40}
              onChange={(e) => setName(e.target.value)}
              onBlur={() => name.trim() && name !== w.name && ed.act({ type: "renameWall", id: w.id, name })}
              onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
              className={inputCls}
            />
          </label>
          <button type="button" className={btn} title="Duplicate this wall" aria-label="Duplicate this wall" disabled={ed.doc.walls.length >= MAX_WALLS} onClick={() => ed.act({ type: "duplicateWall", id: w.id })}>
            <Copy className="h-4 w-4" aria-hidden />
          </button>
          <button type="button" className={btn} title="Delete this wall" aria-label="Delete this wall" disabled={ed.doc.walls.length <= 1} onClick={() => ed.act({ type: "removeWall", id: w.id })}>
            <Trash2 className="h-4 w-4" aria-hidden />
          </button>
        </div>
        <Hint className="mt-2">Each wall or surface gets its own design, size and cutouts. Corners snap to the photo&apos;s edges and to other walls (hold Alt to stop snapping).</Hint>
      </Section>

      {!d ? (
        <Section title="Design">
          <Hint>This wall has no design yet.</Hint>
          <button type="button" className={cn(btn, "mt-2")} onClick={() => ed.setTool("designs")}>
            Pick a design
          </button>
        </Section>
      ) : (
        <>
          <Section title="Height on the wall">
            <div className="mb-2 grid grid-cols-2 gap-1.5" role="group" aria-label="Which way the design runs">
              {(
                [
                  ["floor", "Floor up"],
                  ["ceiling", "Ceiling down"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  data-cover-anchor={id}
                  aria-pressed={shownAnchor === id}
                  className={cn(optBtn(shownAnchor === id), "justify-center")}
                  onClick={() => chooseAnchor(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="mb-2 grid grid-cols-4 gap-1.5" role="group" aria-label={`How much of the wall's height the design covers, ${shownAnchor === "ceiling" ? "down from the ceiling" : "up from the floor"}`}>
              {COVER_PRESETS.map((c) => {
                const on = Math.abs(band.top - band.bottom - c.value) < 0.01 && (c.value >= 1 || shownAnchor !== "band");
                return (
                  <button
                    key={c.label}
                    type="button"
                    aria-pressed={on}
                    className={cn(optBtn(on), "justify-center")}
                    onClick={() => ed.act({ type: "setAdjust", id: w.id, patch: bandPatch(presetBand(c.value, shownAnchor === "ceiling" ? "ceiling" : "floor")) })}
                  >
                    {c.label}
                  </button>
                );
              })}
            </div>
            <RangeRow
              label="Top edge"
              min={10}
              max={100}
              value={Math.round(band.top * 100)}
              display={band.top >= 1 ? `Ceiling · ${formatFeet(dims.h)}` : `${formatFeet(ft.top)} up`}
              {...edgeSlider("top")}
            />
            <RangeRow
              label="Bottom edge"
              min={0}
              max={90}
              value={Math.round(band.bottom * 100)}
              display={band.bottom <= 0 ? "Floor" : `${formatFeet(ft.bottom)} up`}
              {...edgeSlider("bottom")}
            />
            <Hint>
              {full
                ? `Covers the full height · ${formatFeet(dims.h)}. `
                : `Covers ${formatFeet(bandH)} of ${formatFeet(dims.h)}${shownAnchor === "band" ? ` (${formatFeet(ft.bottom)}–${formatFeet(ft.top)} above the floor)` : shownAnchor === "ceiling" ? ", down from the ceiling" : ", up from the floor"}. `}
              For cladding, slats, a wainscot or a band along the ceiling. You can also drag the ↕ handles on the wall&apos;s top and bottom edges. The price follows the covered height.
            </Hint>
          </Section>

          <Section
            title="Size & position"
            action={
              <button
                type="button"
                className="inline-flex items-center gap-1 text-[11.5px] font-medium text-zinc-700 dark:text-zinc-300"
                onClick={() => ed.act({ type: "setAdjust", id: w.id, patch: { ...DEFAULT_ADJUST, opacity: a.opacity, lighting: a.lighting, brightness: a.brightness, cover: a.cover, coverFrom: a.coverFrom } })}
              >
                <RotateCcw className="h-3 w-3" aria-hidden /> Reset
              </button>
            }
          >
            {d.repeat ? (
              <RangeRow label="Pattern scale" min={60} max={600} value={Math.round(a.scale)} display={scaleLabel} {...slider("scale")} />
            ) : (
              <RangeRow label="Zoom" min={1} max={3} step={0.05} value={a.zoom} display={`${Math.round(a.zoom * 100)}%`} {...slider("zoom")} />
            )}
            <RangeRow label="Rotation" min={-180} max={180} value={Math.round(a.rotation)} display={`${Math.round(a.rotation)}°`} {...slider("rotation")} />
            <div className="-mt-1 mb-3 flex gap-1.5">
              {[0, 45, 90, -90].map((deg) => (
                <button key={deg} type="button" className={optBtn(Math.round(a.rotation) === deg)} onClick={() => ed.act({ type: "setAdjust", id: w.id, patch: { rotation: deg } })}>
                  {deg}°
                </button>
              ))}
            </div>
            <RangeRow label="Move left / right" min={-offsetRange} max={offsetRange} value={Math.max(-offsetRange, Math.min(offsetRange, Math.round(a.offsetX)))} display={`${Math.round(a.offsetX)}`} {...slider("offsetX")} />
            <RangeRow label="Move up / down" min={-offsetRange} max={offsetRange} value={Math.max(-offsetRange, Math.min(offsetRange, Math.round(a.offsetY)))} display={`${Math.round(a.offsetY)}`} {...slider("offsetY")} />
            <div className="flex items-center justify-between gap-2">
              <Hint>Tip: drag the design on the wall to place it.</Hint>
              <button type="button" className={cn(optBtn(false), "shrink-0")} onClick={() => ed.act({ type: "setAdjust", id: w.id, patch: { offsetX: 0, offsetY: 0 } })}>
                Center
              </button>
            </div>
          </Section>

          <Section title="Blend & lighting">
            <RangeRow label="Blend strength" min={30} max={100} value={Math.round(a.opacity * 100)} display={`${Math.round(a.opacity * 100)}%`} onStart={ed.beginGesture} onLive={(v) => ed.actLive({ type: "setAdjust", id: w.id, patch: { opacity: v / 100 } })} onEnd={ed.endGesture} />
            <RangeRow label="Brightness" min={-50} max={50} value={Math.round(a.brightness * 100)} display={`${a.brightness > 0 ? "+" : ""}${Math.round(a.brightness * 100)}%`} onStart={ed.beginGesture} onLive={(v) => ed.actLive({ type: "setAdjust", id: w.id, patch: { brightness: v / 100 } })} onEnd={ed.endGesture} />
            <button type="button" className={cn(btn, "mb-3 w-full")} onClick={() => ed.matchLighting(w)} disabled={ed.cameraOn}>
              <Lightbulb className="h-4 w-4" aria-hidden />
              Match room lighting
            </button>
            <RangeRow
              label="Room lighting & shadows"
              min={0}
              max={100}
              value={Math.round(a.lighting * 100)}
              display={a.lighting ? `${Math.round(a.lighting * 100)}%` : "Off"}
              disabled={ed.cameraOn}
              onStart={ed.beginGesture}
              onLive={(v) => ed.actLive({ type: "setAdjust", id: w.id, patch: { lighting: v / 100 } })}
              onEnd={ed.endGesture}
            />
            <Hint>Carries the photo&apos;s shadows and light fall-off onto the design so it looks printed on the wall.</Hint>
          </Section>
        </>
      )}
      {d && !d.product && (
        <Section title="AI pattern">
          <Hint>
            <Sparkles className="mr-1 inline h-3.5 w-3.5 text-violet-600" aria-hidden />
            Custom AI patterns are a preview. Save the look and contact us for a quote to print it.
          </Hint>
        </Section>
      )}
    </>
  );
}
