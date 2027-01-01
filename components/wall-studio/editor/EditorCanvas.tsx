"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Aperture, Check, Loader2, Maximize, Minus, Move, MoveVertical, Plus, Square, X } from "lucide-react";

import { containSize } from "@/components/wall-studio/editor/image-utils";
import { MAX_ZOOM, MIN_ZOOM, type Editor } from "@/components/wall-studio/editor/use-wall-editor";
import { LightingOverlay, WallSurface } from "@/components/wall-studio/editor/WallSurface";
import { formatFeet, lineLengthFt } from "@/lib/wall-studio/calibration";
import { SURFACE_H, SURFACE_W } from "@/lib/wall-studio/constants";
import { polyCentroid } from "@/lib/wall-studio/cutouts";
import {
  clamp01,
  patternLayout,
  pointInQuad,
  quadOutline,
  rectOnWall,
  snapPoint,
  surfaceDeltaToOffset,
  translatePoints,
  wallPoint,
  wallUV,
} from "@/lib/wall-studio/editor-geometry";
import { adj, projection, projectPoint } from "@/lib/wall-studio/homography";
import { money } from "@/lib/wall-studio/pricing";
import { roomLayer } from "@/lib/wall-studio/rooms";
import type { Corner, Cutout } from "@/lib/wall-studio/types";
import {
  bandPatch,
  coverBand,
  coveredCorners,
  coveredDims,
  coverFeet,
  coverLabel,
  isPartialCover,
  moveCoverEdge,
  quoteWall,
  uid,
  wallDims,
  MAX_WALLS,
  MIN_COVER,
  type Wall,
} from "@/lib/wall-studio/walls";

const CORNER_LABELS = ["Top-left", "Top-right", "Bottom-left", "Bottom-right"];
const STAGE_SIZES = "100vw";
const CHIPS_H = 52;
const STATUS_H = 48;

type Drag = { cancel: () => void };

const MODE_HINT: Record<Editor["mode"], string> = {
  edit: "Drag the corners to fit the wall · drag the design to move it · drag the ↕ handles to set where it starts and stops",
  calibrate: "Draw a line over something of known length on this wall",
  tape: "Draw a line on the wall to measure it",
  "cut-poly": "Click around the window or object · click the first point (or Enter) to finish",
  "cut-rect": "Drag a rectangle over the window or door",
};

/** Where along the wall (0 = left, 1 = right) the height handles sit: the top edge's right of centre, the bottom edge's left. */
const COVER_HANDLE_U = { top: 0.72, bottom: 0.28 } as const;
type CoverEdge = keyof typeof COVER_HANDLE_U;

export function EditorCanvas({ ed }: { ed: Editor }) {
  const vpRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [vp, setVp] = useState({ w: 0, h: 0 });
  const [draftLine, setDraftLine] = useState<{ a: Corner; b: Corner } | null>(null);
  const [draftPoly, setDraftPoly] = useState<Corner[]>([]);
  const [hoverPt, setHoverPt] = useState<Corner | null>(null);
  const [draftRect, setDraftRect] = useState<{ a: Corner; b: Corner } | null>(null);
  const [tip, setTip] = useState<{ x: number; y: number; text: string } | null>(null);
  const [spaceDown, setSpaceDown] = useState(false);
  // The cutout under the pointer (shows its remove button).
  const [hoverCut, setHoverCut] = useState<number | null>(null);
  const drag = useRef<Drag | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());

  const { doc, wall, view, mode, room, cameraOn } = ed;

  // ── Layout: the photo, contain-fitted between the wall chips and the status bar ──
  useEffect(() => {
    const el = vpRef.current;
    if (!el) return;
    const measure = () => setVp({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const compact = vp.w < 640;
  const pad = compact ? 8 : 32;
  const availH = Math.max(0, vp.h - CHIPS_H - STATUS_H - pad);
  const fit = containSize(ed.backdropAspect, Math.max(0, vp.w - pad * 2), availH);
  const W = Math.round(fit.w);
  const H = Math.round(fit.h);
  const left = (vp.w - W) / 2;
  const top = CHIPS_H + (availH - H) / 2 + pad / 2;
  const { setStageSize } = ed;
  useEffect(() => setStageSize({ w: W, h: H }), [W, H, setStageSize]);
  const s = view.scale;

  // ── Helpers ──
  const toFrac = useCallback((cx: number, cy: number): Corner => {
    const r = stageRef.current?.getBoundingClientRect();
    if (!r || !r.width || !r.height) return { x: 0, y: 0 };
    return { x: (cx - r.left) / r.width, y: (cy - r.top) / r.height };
  }, []);
  const clampPt = (p: Corner): Corner => ({ x: clamp01(p.x), y: clamp01(p.y) });
  const stageRect = () => stageRef.current?.getBoundingClientRect();

  function startDrag(e: React.PointerEvent, move: (ev: PointerEvent) => void, up?: (ev: PointerEvent | null) => void) {
    e.preventDefault();
    drag.current?.cancel();
    const id = e.pointerId;
    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId === id) move(ev);
    };
    const cleanup = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      drag.current = null;
    };
    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      cleanup();
      up?.(ev);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    drag.current = {
      cancel: () => {
        cleanup();
        up?.(null);
      },
    };
  }

  // ── Pan / pinch / wheel ──
  function startPan(e: React.PointerEvent) {
    const start = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
    startDrag(e, (ev) => ed.setView((v) => ({ ...v, x: start.vx + ev.clientX - start.x, y: start.vy + ev.clientY - start.y })));
  }

  function startPinch() {
    drag.current?.cancel();
    const pts = [...pointers.current.values()];
    if (pts.length < 2) return;
    const vpR = vpRef.current!.getBoundingClientRect();
    const d0 = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
    const m0 = { x: (pts[0].x + pts[1].x) / 2 - vpR.left - left, y: (pts[0].y + pts[1].y) / 2 - vpR.top - top };
    const v0 = { ...view };
    const q = { x: (m0.x - v0.x) / v0.scale, y: (m0.y - v0.y) / v0.scale };
    const onMove = (ev: PointerEvent) => {
      if (!pointers.current.has(ev.pointerId)) return;
      pointers.current.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      const p = [...pointers.current.values()];
      if (p.length < 2) return;
      const d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
      const m = { x: (p[0].x + p[1].x) / 2 - vpR.left - left, y: (p[0].y + p[1].y) / 2 - vpR.top - top };
      const ns = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, (v0.scale * d) / d0));
      ed.setView({ scale: ns, x: m.x - ns * q.x, y: m.y - ns * q.y });
    };
    const onUp = (ev: PointerEvent) => {
      pointers.current.delete(ev.pointerId);
      if (pointers.current.size < 2) {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onUp);
      }
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  }

  useEffect(() => {
    const el = vpRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const anchor = { x: e.clientX - r.left - left, y: e.clientY - r.top - top };
      if (e.ctrlKey || e.metaKey) ed.zoomTo(view.scale * Math.exp(-e.deltaY * 0.0025 * (e.deltaMode === 1 ? 16 : 1)), anchor);
      else if (view.scale > 1.01) ed.setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
      else if (Math.abs(e.deltaY) > 0) ed.zoomTo(view.scale * Math.exp(-e.deltaY * 0.0015), anchor);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [ed, view.scale, left, top]);

  // Space to pan; Enter / Backspace / Escape while outlining a cutout.
  const finishPoly = useCallback(() => {
    if (draftPoly.length >= 3) {
      ed.act({ type: "addCutout", id: wall.id, cutout: { pts: draftPoly } });
      ed.notify("Cutout added. It's printed full and trimmed on site, so the price doesn't change.", "success");
    }
    setDraftPoly([]);
    setHoverPt(null);
  }, [draftPoly, ed, wall.id]);

  useEffect(() => {
    const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
    const down = (e: KeyboardEvent) => {
      if (typing(e.target)) return;
      if (e.code === "Space" && !e.repeat) {
        setSpaceDown(true);
        if (!(e.target instanceof HTMLButtonElement)) e.preventDefault();
      }
      if (mode === "cut-poly" && draftPoly.length) {
        if (e.key === "Enter") {
          e.preventDefault();
          finishPoly();
        } else if (e.key === "Backspace" || e.key === "Delete") {
          e.preventDefault();
          setDraftPoly((p) => p.slice(0, -1));
        } else if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          setDraftPoly([]);
        }
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space") setSpaceDown(false);
    };
    window.addEventListener("keydown", down, true);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down, true);
      window.removeEventListener("keyup", up);
    };
  }, [mode, draftPoly.length, finishPoly]);

  // Leaving a drawing mode drops its draft.
  useEffect(() => {
    setDraftPoly([]);
    setDraftLine(null);
    setDraftRect(null);
  }, [mode, wall.id]);

  // ── Gestures ──
  function priceTip(w: Wall, at: Corner) {
    const d = ed.designOf(w);
    const q = quoteWall(w, d?.product ?? null, ed.rules);
    const dims = coveredDims(w);
    setTip({
      x: at.x * W,
      y: at.y * H,
      text: `${formatFeet(dims.w)} × ${formatFeet(dims.h)} · ${q.sqft} sq ft${d?.product ? ` · ${money(q.materials)}` : ""}`,
    });
  }

  function startCornerDrag(e: React.PointerEvent, index: number) {
    const w = wall;
    const targets = doc.walls.filter((x) => x.id !== w.id).flatMap((x) => x.corners);
    ed.beginGesture();
    startDrag(
      e,
      (ev) => {
        let p = clampPt(toFrac(ev.clientX, ev.clientY));
        const r = stageRect();
        if (ed.snapOn && !ev.altKey && r) p = snapPoint(p, { targets, tolX: 10 / r.width, tolY: 10 / r.height });
        const corner = { x: p.x, y: p.y };
        ed.actLive({ type: "setCorner", id: w.id, index, corner });
        priceTip({ ...w, corners: w.corners.map((c, i) => (i === index ? corner : c)) }, corner);
      },
      () => {
        ed.endGesture();
        setTip(null);
      },
    );
  }

  /**
   * Drag a height handle: the top one sets where the design stops, the bottom one where
   * it starts (drag it up to run the design down from the ceiling). Snaps to the floor,
   * the presets and the ceiling; Alt or snapping off = free.
   */
  function startCoverDrag(e: React.PointerEvent, edge: CoverEdge) {
    const w = wall;
    const band0 = coverBand(w.adjust);
    ed.beginGesture();
    startDrag(
      e,
      (ev) => {
        const { v } = wallUV(w.corners, toFrac(ev.clientX, ev.clientY));
        if (!Number.isFinite(v)) return;
        const band = moveCoverEdge(band0, edge, 1 - v, ed.snapOn && !ev.altKey ? 0.03 : 0);
        const patch = bandPatch(band);
        ed.actLive({ type: "setAdjust", id: w.id, patch });
        priceTip({ ...w, adjust: { ...w.adjust, ...patch } }, wallPoint(w.corners, COVER_HANDLE_U[edge], 1 - band[edge]));
      },
      () => {
        ed.endGesture();
        setTip(null);
      },
    );
  }

  /** Keyboard for a height handle (role="slider"): arrows step 5% (Shift 1%), Page keys 20%, Home / End = lowest / highest. */
  function onCoverKey(e: React.KeyboardEvent, edge: CoverEdge) {
    const band = coverBand(wall.adjust);
    const step = e.shiftKey ? 0.01 : 0.05;
    const cur = band[edge];
    const lo = edge === "top" ? band.bottom + MIN_COVER : 0;
    const hi = edge === "top" ? 1 : band.top - MIN_COVER;
    const next =
      e.key === "ArrowUp" || e.key === "ArrowRight" ? cur + step
      : e.key === "ArrowDown" || e.key === "ArrowLeft" ? cur - step
      : e.key === "PageUp" ? cur + 0.2
      : e.key === "PageDown" ? cur - 0.2
      : e.key === "Home" ? lo
      : e.key === "End" ? hi
      : null;
    if (next === null) return;
    e.preventDefault();
    const moved = moveCoverEdge(band, edge, Math.round(next * 100) / 100);
    if (Math.abs(moved[edge] - cur) < 1e-6) return;
    const patch = bandPatch(moved);
    ed.act({ type: "setAdjust", id: wall.id, patch });
    priceTip({ ...wall, adjust: { ...wall.adjust, ...patch } }, wallPoint(wall.corners, COVER_HANDLE_U[edge], 1 - moved[edge]));
  }

  function startWallMove(e: React.PointerEvent) {
    const w = wall;
    const p0 = toFrac(e.clientX, e.clientY);
    const moved = { dx: 0, dy: 0 };
    ed.beginGesture();
    startDrag(
      e,
      (ev) => {
        const p = toFrac(ev.clientX, ev.clientY);
        const dx = p.x - p0.x;
        const dy = p.y - p0.y;
        ed.actLive({ type: "moveWall", id: w.id, dx: dx - moved.dx, dy: dy - moved.dy });
        moved.dx = dx;
        moved.dy = dy;
      },
      () => ed.endGesture(),
    );
  }

  function startDesignDrag(e: React.PointerEvent, p0: Corner) {
    const w = wall;
    // Same surface the design is drawn on (the covered part, for part-height designs).
    const Hm = projection(SURFACE_W, SURFACE_H, coveredCorners(w).map((c) => ({ x: c.x * W, y: c.y * H })));
    const inv = adj(Hm);
    const s0 = projectPoint(inv, p0.x * W, p0.y * H);
    const dims = coveredDims(w);
    const L = patternLayout(dims.h > 0 ? dims.w / dims.h : 1, SURFACE_W, SURFACE_H);
    const o0 = { x: w.adjust.offsetX, y: w.adjust.offsetY };
    ed.beginGesture();
    startDrag(
      e,
      (ev) => {
        const p = toFrac(ev.clientX, ev.clientY);
        const s1 = projectPoint(inv, p.x * W, p.y * H);
        if (!Number.isFinite(s1.x) || !Number.isFinite(s1.y)) return;
        const d = surfaceDeltaToOffset(s1.x - s0.x, s1.y - s0.y, w.adjust.rotation, L.scaleY);
        ed.actLive({ type: "setAdjust", id: w.id, patch: { offsetX: Math.round(o0.x + d.x), offsetY: Math.round(o0.y + d.y) } });
      },
      () => ed.endGesture(),
    );
  }

  function startCutoutDrag(e: React.PointerEvent, index: number) {
    const w = wall;
    const start: Cutout[] = w.cutouts;
    const p0 = toFrac(e.clientX, e.clientY);
    ed.beginGesture();
    startDrag(
      e,
      (ev) => {
        const p = toFrac(ev.clientX, ev.clientY);
        const moved = start.map((c, i) => (i === index ? { pts: translatePoints(c.pts, p.x - p0.x, p.y - p0.y) } : c));
        ed.actLive({ type: "setCutouts", id: w.id, cutouts: moved });
      },
      () => ed.endGesture(),
    );
  }

  function constrain(a: Corner, b: Corner, shift: boolean): Corner {
    if (!shift) return b;
    const r = stageRect();
    const dx = (b.x - a.x) * (r?.width ?? 1);
    const dy = (b.y - a.y) * (r?.height ?? 1);
    return Math.abs(dx) > Math.abs(dy) ? { x: b.x, y: a.y } : { x: a.x, y: b.y };
  }

  function startLineDraw(e: React.PointerEvent, a: Corner) {
    const kind = mode;
    if (kind === "calibrate" && !(ed.refSpec.inches && ed.refSpec.inches > 0)) {
      ed.notify("Type the length of what you're measuring first (in the Measure panel).", "error");
      return;
    }
    let b = a;
    setDraftLine({ a, b });
    startDrag(
      e,
      (ev) => {
        b = clampPt(constrain(a, toFrac(ev.clientX, ev.clientY), ev.shiftKey));
        setDraftLine({ a, b });
      },
      (ev) => {
        setDraftLine(null);
        if (!ev) return;
        const r = stageRect();
        const px = Math.hypot((b.x - a.x) * (r?.width ?? 0), (b.y - a.y) * (r?.height ?? 0));
        if (px < 8) return;
        if (kind === "tape") {
          ed.act({ type: "addLine", line: { id: uid("l"), wallId: wall.id, a, b } });
        } else {
          ed.act([
            { type: "addRef", ref: { id: uid("r"), wallId: wall.id, a, b, inches: ed.refSpec.inches!, preset: ed.refSpec.preset } },
            { type: "calibrate", id: wall.id },
          ]);
          ed.notify("Wall size updated from your reference line.", "success");
        }
      },
    );
  }

  function startLineEndDrag(e: React.PointerEvent, lineId: string, kind: "line" | "ref", end: "a" | "b") {
    const line = kind === "line" ? doc.lines.find((l) => l.id === lineId) : doc.refs.find((r) => r.id === lineId);
    if (!line) return;
    ed.beginGesture();
    startDrag(
      e,
      (ev) => {
        const other = end === "a" ? line.b : line.a;
        const p = clampPt(constrain(other, toFrac(ev.clientX, ev.clientY), ev.shiftKey));
        const next = { ...line, [end]: p };
        if (kind === "line") ed.actLive({ type: "updateLine", line: next });
        else ed.actLive([{ type: "updateRef", ref: next as (typeof doc.refs)[number] }, { type: "calibrate", id: line.wallId }]);
      },
      () => ed.endGesture(),
    );
  }

  function startRectDraw(e: React.PointerEvent, a: Corner) {
    let b = a;
    setDraftRect({ a, b });
    startDrag(
      e,
      (ev) => {
        b = clampPt(toFrac(ev.clientX, ev.clientY));
        setDraftRect({ a, b });
      },
      (ev) => {
        setDraftRect(null);
        if (!ev) return;
        const pts = rectOnWall(wall.corners, a, b);
        const r = stageRect();
        const wpx = Math.abs(b.x - a.x) * (r?.width ?? 0);
        const hpx = Math.abs(b.y - a.y) * (r?.height ?? 0);
        if (wpx < 6 || hpx < 6) return;
        ed.act({ type: "addCutout", id: wall.id, cutout: { pts } });
        ed.notify("Cutout added. It doesn't change the price.", "success");
      },
    );
  }

  function startCompareDrag(e: React.PointerEvent) {
    startDrag(e, (ev) => ed.setCompare((c) => ({ ...c, pos: clamp01(toFrac(ev.clientX, ev.clientY).x) })));
  }

  function onPointerDown(e: React.PointerEvent) {
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size >= 2) {
      startPinch();
      return;
    }
    if (e.button !== 0 && e.button !== 1) return;
    const t = e.target as HTMLElement;
    if (t.closest("[data-ui]")) return;
    if (e.button === 1 || spaceDown) {
      startPan(e);
      return;
    }
    const handle = t.closest<HTMLElement>("[data-corner]");
    if (handle && mode === "edit") return startCornerDrag(e, Number(handle.dataset.corner));
    const lineEnd = t.closest<HTMLElement>("[data-line-end]");
    if (lineEnd) return startLineEndDrag(e, lineEnd.dataset.lineId!, lineEnd.dataset.kind as "line" | "ref", lineEnd.dataset.lineEnd as "a" | "b");
    const coverHandle = t.closest<HTMLElement>("[data-cover]");
    if (coverHandle && mode === "edit") return startCoverDrag(e, coverHandle.dataset.cover === "bottom" ? "bottom" : "top");
    if (t.closest("[data-wall-move]")) return startWallMove(e);
    const cut = t.closest<HTMLElement>("[data-cutout]");
    if (cut && (mode === "edit" || mode === "cut-rect")) return startCutoutDrag(e, Number(cut.dataset.cutout));
    if (t.closest("[data-compare]")) return startCompareDrag(e);

    const p = toFrac(e.clientX, e.clientY);
    const inside = p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;
    if (!inside) {
      if (view.scale > 1.01) startPan(e);
      return;
    }
    if (mode === "calibrate" || mode === "tape") return startLineDraw(e, p);
    if (mode === "cut-rect") return startRectDraw(e, p);
    if (mode === "cut-poly") {
      e.preventDefault();
      const r = stageRect();
      if (draftPoly.length >= 3 && r) {
        const f = draftPoly[0];
        if (Math.hypot((p.x - f.x) * r.width, (p.y - f.y) * r.height) < 14) return finishPoly();
      }
      setDraftPoly((prev) => [...prev, clampPt(p)]);
      return;
    }
    // edit
    const hit = [...doc.walls].reverse().find((w) => pointInQuad(p, w.corners));
    if (hit && hit.id !== wall.id) {
      ed.act({ type: "select", id: hit.id });
      return;
    }
    if (hit && ed.designOf(hit)) return startDesignDrag(e, p);
    if (view.scale > 1.01) startPan(e);
  }

  function onPointerMove(e: React.PointerEvent) {
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (mode === "cut-poly" && draftPoly.length) setHoverPt(clampPt(toFrac(e.clientX, e.clientY)));
  }
  function onPointerEnd(e: React.PointerEvent) {
    pointers.current.delete(e.pointerId);
  }

  // Keyboard nudging of a focused corner handle.
  function onHandleKey(e: React.KeyboardEvent, index: number) {
    const step = e.shiftKey ? 0.01 : 0.002;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!d) return;
    e.preventDefault();
    const c = wall.corners[index];
    ed.act({ type: "setCorner", id: wall.id, index, corner: clampPt({ x: c.x + d[0], y: c.y + d[1] }) });
  }

  // ── Render helpers ──
  const sw = (n: number) => n / s; // constant on-screen stroke width
  const inv = `scale(${1 / s})`;
  const ptsAttr = (pts: Corner[]) => pts.map((p) => `${p.x * W},${p.y * H}`).join(" ");
  const accent = "var(--ws-accent)";
  const showHandles = mode === "edit" && !!W;
  const cursor =
    spaceDown ? "grab" : mode === "edit" ? "default" : "crosshair";

  const lines = useMemo(
    () =>
      doc.lines
        .map((l) => {
          const w = doc.walls.find((x) => x.id === l.wallId);
          return w ? { ...l, ft: lineLengthFt(w.corners, wallDims(w), l.a, l.b) } : null;
        })
        .filter((l): l is NonNullable<typeof l> => l !== null),
    [doc.lines, doc.walls],
  );
  const draftLen = useMemo(() => {
    if (!draftLine || mode !== "tape") return null;
    return lineLengthFt(wall.corners, wallDims(wall), draftLine.a, draftLine.b);
  }, [draftLine, mode, wall]);

  const activeDims = wallDims(wall);
  const centroid = polyCentroid(quadOutline(wall.corners).map((c) => ({ x: c.x * W, y: c.y * H })));
  const loading = !cameraOn && !room && !ed.imageSrc;

  return (
    <div
      ref={vpRef}
      className="relative h-full w-full touch-none select-none overflow-hidden bg-zinc-100 dark:bg-zinc-900"
      style={{
        cursor,
        backgroundImage: "radial-gradient(circle, rgba(113,113,122,.18) 1px, transparent 1px)",
        backgroundSize: "18px 18px",
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onDoubleClick={() => mode === "cut-poly" && finishPoly()}
    >
      {/* Wall chips (like the designer's Front/Back switcher) */}
      <div data-ui className="absolute inset-x-0 top-2 z-20 flex justify-center px-2">
        <div
          role="tablist"
          aria-label="Walls"
          className="flex max-w-full items-center gap-1 overflow-x-auto rounded-lg border border-zinc-200 bg-white/95 p-1 shadow-sm dark:border-zinc-700 dark:bg-zinc-900/95"
        >
          {doc.walls.map((w) => {
            const d = ed.designOf(w);
            const on = w.id === wall.id;
            return (
              <button
                key={w.id}
                role="tab"
                aria-selected={on}
                type="button"
                onClick={() => ed.act({ type: "select", id: w.id })}
                title={`${w.name}${d ? ` · ${d.name}` : ""}`}
                className={`flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-[12px] font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[color:var(--ws-accent)] ${
                  on ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900" : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
                }`}
              >
                <span
                  aria-hidden
                  className="h-4 w-4 rounded-sm border border-black/10"
                  style={{ backgroundImage: d ? `url("${d.src}")` : undefined, backgroundSize: "cover", backgroundColor: d ? undefined : "#d4d4d8" }}
                />
                {w.name}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => {
              ed.act({ type: "addWall" });
              ed.setMode("edit");
              ed.notify("New wall added. Drag its corners onto another wall or surface.");
            }}
            disabled={doc.walls.length >= MAX_WALLS}
            title={doc.walls.length >= MAX_WALLS ? `Up to ${MAX_WALLS} walls` : "Add another wall or surface"}
            aria-label="Add a wall"
            className="flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[12px] font-medium text-zinc-600 hover:bg-zinc-100 disabled:opacity-40 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden />
            <span className={compact ? "sr-only" : ""}>Add wall</span>
          </button>
        </div>
      </div>

      {/* Zoomable stage */}
      <div
        className="absolute"
        style={{ left, top, width: W, height: H, transform: `translate(${view.x}px, ${view.y}px) scale(${s})`, transformOrigin: "0 0" }}
      >
        <div ref={stageRef} className="relative h-full w-full overflow-hidden rounded-[6px] bg-zinc-300 shadow-[0_8px_30px_rgba(0,0,0,.18)] dark:bg-zinc-700">
          {/* Backdrop */}
          {!cameraOn && (room || ed.imageSrc) && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={ed.backdropKey}
              ref={ed.imgRef}
              {...(room ? { ...roomLayer(room, "bottom"), sizes: STAGE_SIZES } : { src: ed.imageSrc ?? undefined })}
              alt={room ? `Sample room: ${room.alt}` : "Your wall photo"}
              crossOrigin="anonymous"
              draggable={false}
              onLoad={(e) => {
                const im = e.currentTarget;
                if (im.naturalWidth && im.naturalHeight) ed.setLoadedAspect(im.naturalWidth / im.naturalHeight);
              }}
              className="absolute inset-0 h-full w-full select-none object-fill"
            />
          )}
          <video
            ref={ed.videoRef}
            autoPlay
            playsInline
            muted
            aria-label="Live camera"
            className="absolute inset-0 h-full w-full object-fill"
            style={{ display: cameraOn ? "block" : "none" }}
          />
          {loading && (
            <div className="absolute inset-0 grid place-items-center text-zinc-600">
              <Loader2 className="h-6 w-6 animate-spin" aria-label="Loading photo" />
            </div>
          )}

          {/* Designs on the walls */}
          {W > 0 &&
            doc.walls.map((w) => {
              const d = ed.designOf(w);
              return d ? <WallSurface key={w.id} wall={w} design={d} W={W} H={H} muralAspect={ed.imageAspects[d.src]} /> : null;
            })}
          {W > 0 &&
            !cameraOn &&
            doc.walls.map((w) => {
              const url = w.adjust.lighting > 0 && ed.designOf(w) ? ed.shadeUrl(w.id) : null;
              return url ? <LightingOverlay key={`l-${w.id}-${ed.shadeVersion}`} wall={w} url={url} W={W} H={H} /> : null;
            })}

          {/* Before / after: the bare photo over the left part */}
          {ed.compare.on && !cameraOn && (room || ed.imageSrc) && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              {...(room ? { ...roomLayer(room, "bottom"), sizes: STAGE_SIZES } : { src: ed.imageSrc ?? undefined })}
              alt=""
              aria-hidden
              draggable={false}
              className="pointer-events-none absolute inset-0 h-full w-full object-fill"
              style={{ clipPath: `inset(0 ${(1 - ed.compare.pos) * 100}% 0 0)` }}
            />
          )}

          {/* Sample room: shadows and furniture over the design */}
          {room && !cameraOn && (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                ref={ed.shadowRef}
                {...roomLayer(room, "shadow")}
                sizes={STAGE_SIZES}
                alt=""
                crossOrigin="anonymous"
                draggable={false}
                className={`pointer-events-none absolute inset-0 h-full w-full ${room.shadow === "multiply" ? "mix-blend-multiply" : ""}`}
              />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                ref={ed.topRef}
                {...roomLayer(room, "top")}
                sizes={STAGE_SIZES}
                alt=""
                crossOrigin="anonymous"
                draggable={false}
                className="pointer-events-none absolute inset-0 h-full w-full"
              />
            </>
          )}

          {/* Outlines, cutouts, measurements */}
          {W > 0 && !ed.compare.on && (
            <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" aria-hidden>
              {doc.walls.map((w) => {
                const on = w.id === wall.id;
                return (
                  <g key={w.id}>
                    {on && <polygon points={ptsAttr(quadOutline(w.corners))} fill="none" stroke={accent} strokeWidth={sw(3.5)} strokeOpacity={0.55} />}
                    <polygon
                      points={ptsAttr(quadOutline(w.corners))}
                      fill={ed.designOf(w) ? "none" : "rgba(255,255,255,.12)"}
                      stroke="#fff"
                      strokeWidth={sw(on ? 1.75 : 1.25)}
                      strokeDasharray={`${sw(7)} ${sw(5)}`}
                      strokeOpacity={on ? 1 : 0.7}
                    />
                    {isPartialCover(w) && ed.designOf(w) && (() => {
                      // Where a part-height design (cladding, wainscot, a band from the ceiling) starts and stops.
                      const band = coverBand(w.adjust);
                      const [a, b, c, d] = coveredCorners(w);
                      const edge = (p: Corner, q: Corner) => (
                        <line x1={p.x * W} y1={p.y * H} x2={q.x * W} y2={q.y * H} stroke="#fff" strokeWidth={sw(on ? 1.75 : 1.25)} strokeOpacity={on ? 0.95 : 0.6} />
                      );
                      return (
                        <>
                          {band.top < 1 && edge(a, b)}
                          {band.bottom > 0 && edge(c, d)}
                        </>
                      );
                    })()}
                    {w.cutouts.map((c, i) => (
                      <polygon
                        key={i}
                        data-cutout={on ? i : undefined}
                        onPointerEnter={on ? () => setHoverCut(i) : undefined}
                        onPointerLeave={on ? () => setHoverCut((h) => (h === i ? null : h)) : undefined}
                        onPointerDown={on ? () => setHoverCut(i) : undefined}
                        points={ptsAttr(c.pts)}
                        fill="rgba(255,255,255,.08)"
                        stroke="#fff"
                        strokeWidth={sw(2)}
                        strokeDasharray={`${sw(6)} ${sw(4)}`}
                        style={{ pointerEvents: on && (mode === "edit" || mode === "cut-rect") ? "auto" : "none", cursor: "move" }}
                      />
                    ))}
                  </g>
                );
              })}

              {doc.refs.map((r) => (
                <g key={r.id} opacity={r.wallId === wall.id ? 1 : 0.5}>
                  <line x1={r.a.x * W} y1={r.a.y * H} x2={r.b.x * W} y2={r.b.y * H} stroke="#000" strokeOpacity={0.35} strokeWidth={sw(5)} />
                  <line x1={r.a.x * W} y1={r.a.y * H} x2={r.b.x * W} y2={r.b.y * H} stroke="#22d3ee" strokeWidth={sw(2.5)} strokeDasharray={`${sw(8)} ${sw(4)}`} />
                  {(["a", "b"] as const).map((end) => (
                    <circle
                      key={end}
                      data-line-end={end}
                      data-line-id={r.id}
                      data-kind="ref"
                      cx={r[end].x * W}
                      cy={r[end].y * H}
                      r={sw(compact ? 9 : 6)}
                      fill="#22d3ee"
                      stroke="#fff"
                      strokeWidth={sw(2)}
                      style={{ pointerEvents: mode === "calibrate" ? "auto" : "none", cursor: "grab" }}
                    />
                  ))}
                </g>
              ))}

              {lines.map((l) => (
                <g key={l.id}>
                  <line x1={l.a.x * W} y1={l.a.y * H} x2={l.b.x * W} y2={l.b.y * H} stroke="#000" strokeOpacity={0.35} strokeWidth={sw(5)} />
                  <line x1={l.a.x * W} y1={l.a.y * H} x2={l.b.x * W} y2={l.b.y * H} stroke="#facc15" strokeWidth={sw(2.5)} />
                  {(["a", "b"] as const).map((end) => (
                    <circle
                      key={end}
                      data-line-end={end}
                      data-line-id={l.id}
                      data-kind="line"
                      cx={l[end].x * W}
                      cy={l[end].y * H}
                      r={sw(compact ? 9 : 6)}
                      fill="#facc15"
                      stroke="#fff"
                      strokeWidth={sw(2)}
                      style={{ pointerEvents: mode === "tape" ? "auto" : "none", cursor: "grab" }}
                    />
                  ))}
                </g>
              ))}

              {draftLine && (
                <line
                  x1={draftLine.a.x * W}
                  y1={draftLine.a.y * H}
                  x2={draftLine.b.x * W}
                  y2={draftLine.b.y * H}
                  stroke={mode === "tape" ? "#facc15" : "#22d3ee"}
                  strokeWidth={sw(3)}
                  strokeDasharray={mode === "calibrate" ? `${sw(8)} ${sw(4)}` : undefined}
                />
              )}
              {draftRect && (
                <polygon points={ptsAttr(rectOnWall(wall.corners, draftRect.a, draftRect.b))} fill="rgba(255,255,255,.15)" stroke={accent} strokeWidth={sw(2.5)} />
              )}
              {draftPoly.length > 0 && (
                <>
                  <polyline points={ptsAttr(hoverPt ? [...draftPoly, hoverPt] : draftPoly)} fill="none" stroke={accent} strokeWidth={sw(2.5)} />
                  {draftPoly.map((p, i) => (
                    <circle key={i} cx={p.x * W} cy={p.y * H} r={sw(i === 0 ? 7 : 5)} fill={i === 0 ? accent : "#fff"} stroke={i === 0 ? "#fff" : accent} strokeWidth={sw(2.5)} />
                  ))}
                </>
              )}
            </svg>
          )}

          {/* Measurement labels */}
          {!ed.compare.on &&
            lines.map((l) => (
              <span
                key={l.id}
                className="pointer-events-none absolute z-[6] whitespace-nowrap rounded bg-zinc-900/85 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-yellow-300"
                style={{ left: ((l.a.x + l.b.x) / 2) * W, top: ((l.a.y + l.b.y) / 2) * H, transform: `${inv} translate(-50%, -140%)`, transformOrigin: "0 0" }}
              >
                {formatFeet(l.ft)}
              </span>
            ))}
          {!ed.compare.on &&
            doc.refs.map((r) => (
              <span
                key={r.id}
                className="pointer-events-none absolute z-[6] whitespace-nowrap rounded bg-zinc-900/85 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-cyan-300"
                style={{ left: ((r.a.x + r.b.x) / 2) * W, top: ((r.a.y + r.b.y) / 2) * H, transform: `${inv} translate(-50%, -140%)`, transformOrigin: "0 0" }}
              >
                {formatFeet(r.inches / 12)} ref
              </span>
            ))}
          {draftLine && draftLen != null && (
            <span
              className="pointer-events-none absolute z-[6] whitespace-nowrap rounded bg-zinc-900/90 px-1.5 py-0.5 text-[12px] font-semibold tabular-nums text-yellow-300"
              style={{ left: draftLine.b.x * W, top: draftLine.b.y * H, transform: `${inv} translate(10px, -130%)`, transformOrigin: "0 0" }}
            >
              {formatFeet(draftLen)}
            </span>
          )}

          {/* Wall labels */}
          {!ed.compare.on &&
            doc.walls.map((w) => {
              const on = w.id === wall.id;
              const tl = w.corners[0];
              const tr = w.corners[1];
              const x = ((tl.x + tr.x) / 2) * W;
              const y = ((tl.y + tr.y) / 2) * H;
              const d = wallDims(w);
              const cov = ed.designOf(w) ? coverLabel(w) : null;
              return (
                <button
                  key={w.id}
                  data-ui
                  type="button"
                  tabIndex={-1}
                  onClick={() => ed.act({ type: "select", id: w.id })}
                  className={`absolute z-[7] whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums shadow ${
                    on ? "bg-zinc-900 text-white" : "bg-white/90 text-zinc-800"
                  }`}
                  style={{ left: x, top: y, transform: `${inv} translate(-50%, 35%)`, transformOrigin: "0 0" }}
                >
                  {w.name} · {formatFeet(d.w)} × {formatFeet(d.h)}
                  {cov && <span className="font-medium opacity-75"> · design {cov}</span>}
                </button>
              );
            })}

          {/* Cutout numbers (active wall); hover a cutout to get its remove button */}
          {!ed.compare.on &&
            (mode === "edit" || mode === "cut-rect" || mode === "cut-poly") &&
            draftPoly.length === 0 &&
            wall.cutouts.map((c, i) => {
              const ct = polyCentroid(c.pts.map((p) => ({ x: p.x * W, y: p.y * H })));
              const shown = hoverCut === i;
              return (
                <div
                  key={i}
                  // Pointer events fall through to the cutout (so it can be dragged by its number), except on the remove button.
                  className="pointer-events-none absolute z-[8]"
                  style={{ left: ct.x, top: ct.y, transform: `${inv} translate(-50%, -50%)`, transformOrigin: "0 0" }}
                >
                  <span
                    aria-hidden
                    className="pointer-events-none grid h-6 min-w-6 place-items-center rounded-full bg-zinc-900 px-1.5 text-[11.5px] font-bold tabular-nums text-white shadow ring-2 ring-white/80"
                  >
                    {i + 1}
                  </span>
                  <button
                    data-ui
                    type="button"
                    onPointerEnter={() => setHoverCut(i)}
                    onPointerLeave={() => setHoverCut((h) => (h === i ? null : h))}
                    aria-label={`Remove cutout ${i + 1}`}
                    title={`Remove cutout ${i + 1}`}
                    onClick={() => {
                      ed.act({ type: "removeCutout", id: wall.id, index: i });
                      setHoverCut(null);
                    }}
                    className={`absolute -right-2 -top-2 grid h-[18px] w-[18px] place-items-center rounded-full bg-white text-zinc-900 shadow ring-1 ring-black/15 transition-opacity hover:bg-red-600 hover:text-white focus-visible:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white ${
                      shown ? "pointer-events-auto opacity-100" : "opacity-0"
                    }`}
                  >
                    <X className="h-3 w-3" aria-hidden strokeWidth={3} />
                  </button>
                </div>
              );
            })}

          {/* Corner handles + move handle (active wall) */}
          {showHandles && !ed.compare.on && (
            <>
              {wall.corners.map((c, i) => (
                <button
                  key={i}
                  type="button"
                  data-corner={i}
                  aria-label={`${CORNER_LABELS[i]} corner of ${wall.name}. Use arrow keys to nudge.`}
                  onKeyDown={(e) => onHandleKey(e, i)}
                  className="absolute z-[9] rounded-full border-[3px] bg-white shadow-md outline-none transition-[box-shadow] focus-visible:ring-4 focus-visible:ring-[color:var(--ws-accent)]/50"
                  style={{
                    left: c.x * W,
                    top: c.y * H,
                    width: compact ? 30 : 24,
                    height: compact ? 30 : 24,
                    borderColor: accent,
                    transform: `${inv} translate(-50%, -50%)`,
                    transformOrigin: "0 0",
                    cursor: "grab",
                    touchAction: "none",
                  }}
                />
              ))}
              {ed.designOf(wall) &&
                (["top", "bottom"] as const).map((edge) => {
                  // Height handles on the covered band's top edge (right of centre) and bottom edge (left of
                  // centre), clear of the move handle, the label and each other.
                  const band = coverBand(wall.adjust);
                  const at = wallPoint(wall.corners, COVER_HANDLE_U[edge], 1 - band[edge]);
                  const ft = coverFeet(wall)[edge];
                  const atEnd = edge === "top" ? band.top >= 1 : band.bottom <= 0;
                  const text = atEnd ? (edge === "top" ? (band.bottom <= 0 ? "Full" : "Ceiling") : "Floor") : formatFeet(ft);
                  return (
                    <button
                      key={edge}
                      type="button"
                      data-cover={edge}
                      role="slider"
                      aria-label={edge === "top" ? `Where the design stops on ${wall.name} (top edge)` : `Where the design starts on ${wall.name} (bottom edge)`}
                      aria-orientation="vertical"
                      aria-valuemin={edge === "top" ? Math.round((band.bottom + MIN_COVER) * 100) : 0}
                      aria-valuemax={edge === "top" ? 100 : Math.round((band.top - MIN_COVER) * 100)}
                      aria-valuenow={Math.round(band[edge] * 100)}
                      aria-valuetext={
                        edge === "top"
                          ? band.top >= 1 ? "Up to the ceiling" : `Stops ${formatFeet(ft)} above the floor`
                          : band.bottom <= 0 ? "Starts at the floor" : `Starts ${formatFeet(ft)} above the floor`
                      }
                      title={
                        edge === "top"
                          ? "Drag to set where the design stops (hold Alt to skip snapping)"
                          : "Drag up to start the design above the floor, e.g. down from the ceiling (hold Alt to skip snapping)"
                      }
                      onKeyDown={(e) => onCoverKey(e, edge)}
                      onBlur={() => setTip(null)}
                      className="absolute z-[9] flex items-center gap-1 rounded-full border-2 bg-white px-1.5 py-0.5 text-[10.5px] font-bold tabular-nums text-zinc-900 shadow-md outline-none focus-visible:ring-4 focus-visible:ring-[color:var(--ws-accent)]/50"
                      style={{
                        left: at.x * W,
                        top: at.y * H,
                        borderColor: accent,
                        transform: `${inv} translate(-50%, -50%)`,
                        transformOrigin: "0 0",
                        cursor: "ns-resize",
                        touchAction: "none",
                        minHeight: compact ? 30 : undefined,
                      }}
                    >
                      <MoveVertical className="h-3.5 w-3.5" aria-hidden />
                      {text}
                    </button>
                  );
                })}
              <button
                type="button"
                data-wall-move
                aria-label={`Move ${wall.name}`}
                title="Drag to move the whole wall"
                className="absolute z-[9] grid h-7 w-7 place-items-center rounded-full bg-zinc-900/80 text-white shadow-md outline-none focus-visible:ring-4 focus-visible:ring-white/60"
                style={{ left: centroid.x, top: centroid.y, transform: `${inv} translate(-50%, -50%)`, transformOrigin: "0 0", cursor: "move", touchAction: "none" }}
              >
                <Move className="h-4 w-4" aria-hidden />
              </button>
            </>
          )}

          {/* Compare divider */}
          {ed.compare.on && !cameraOn && (
            <div
              data-compare
              className="absolute inset-y-0 z-[10] w-0.5 bg-white shadow-[0_0_0_1px_rgba(0,0,0,.25)]"
              style={{ left: ed.compare.pos * W, cursor: "ew-resize" }}
            >
              <button
                type="button"
                data-compare
                role="slider"
                aria-label="Before and after divider"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(ed.compare.pos * 100)}
                onKeyDown={(e) => {
                  const d = e.key === "ArrowLeft" ? -0.05 : e.key === "ArrowRight" ? 0.05 : 0;
                  if (!d) return;
                  e.preventDefault();
                  ed.setCompare((c) => ({ ...c, pos: clamp01(c.pos + d) }));
                }}
                className="absolute top-1/2 grid h-9 w-9 place-items-center rounded-full border-2 border-white bg-zinc-900 text-[10px] font-bold text-white shadow-lg outline-none focus-visible:ring-4 focus-visible:ring-white/60"
                style={{ transform: `translate(-50%, -50%) ${inv}`, cursor: "ew-resize", touchAction: "none" }}
              >
                ⇆
              </button>
              <span className="pointer-events-none absolute top-3 rounded bg-zinc-900/80 px-2 py-0.5 text-[11px] font-semibold text-white" style={{ right: 8, transform: inv, transformOrigin: "100% 0" }}>
                Before
              </span>
              <span className="pointer-events-none absolute left-2 top-3 rounded bg-zinc-900/80 px-2 py-0.5 text-[11px] font-semibold text-white" style={{ transform: inv, transformOrigin: "0 0" }}>
                After
              </span>
            </div>
          )}

          {/* Drag tooltip */}
          {tip && (
            <div
              className="pointer-events-none absolute z-[20] whitespace-nowrap rounded-md bg-zinc-900 px-2 py-1 text-[12px] font-medium tabular-nums text-white shadow"
              style={{ left: tip.x, top: tip.y, transform: `${inv} translate(-50%, -190%)`, transformOrigin: "0 0" }}
            >
              {tip.text}
            </div>
          )}
        </div>
      </div>

      {/* Live camera controls */}
      {cameraOn && (
        <div data-ui className="absolute inset-x-0 z-20 flex justify-center gap-3" style={{ bottom: STATUS_H + 8 }}>
          <button
            type="button"
            onClick={ed.capturePhoto}
            className="flex items-center gap-2 rounded-full px-5 py-3 text-[14px] font-semibold text-white shadow-lg"
            style={{ backgroundColor: accent }}
          >
            <Aperture className="h-5 w-5" aria-hidden />
            Capture
          </button>
          <button
            type="button"
            onClick={ed.stopCamera}
            className="flex items-center gap-2 rounded-full bg-white px-4 py-3 text-[14px] font-semibold text-zinc-900 shadow-lg dark:bg-zinc-800 dark:text-zinc-100"
          >
            <Square className="h-4 w-4" aria-hidden />
            Stop camera
          </button>
        </div>
      )}

      {/* Status bar: what the canvas is doing, with Done */}
      <div data-ui className="absolute inset-x-0 bottom-0 z-20 flex items-center gap-2 px-2 pb-2" style={{ height: STATUS_H }}>
        <div
          aria-live="polite"
          className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-zinc-200 bg-white/95 px-3 py-1.5 text-[12px] text-zinc-600 shadow-sm dark:border-zinc-700 dark:bg-zinc-900/95 dark:text-zinc-300"
        >
          <span className="min-w-0 flex-1 truncate">
            {mode === "tape" && draftLen != null ? `${formatFeet(draftLen)} — release to keep this measurement` : MODE_HINT[mode]}
            {mode === "edit" && !compact && (
              <span className="text-zinc-400">
                {" "}
                · {wall.name}: {formatFeet(activeDims.w)} × {formatFeet(activeDims.h)}
              </span>
            )}
          </span>
          {mode === "cut-poly" && draftPoly.length >= 3 && (
            <button type="button" onClick={finishPoly} className="flex shrink-0 items-center gap-1 rounded-md bg-zinc-900 px-2 py-1 text-[12px] font-semibold text-white dark:bg-zinc-100 dark:text-zinc-900">
              <Check className="h-3.5 w-3.5" aria-hidden />
              Finish cutout
            </button>
          )}
          {mode !== "edit" && (
            <button
              type="button"
              onClick={() => ed.setMode("edit")}
              className="shrink-0 rounded-md border border-zinc-300 px-2 py-1 text-[12px] font-semibold text-zinc-800 hover:bg-zinc-100 dark:border-zinc-600 dark:text-zinc-100 dark:hover:bg-zinc-800"
            >
              Done
            </button>
          )}
        </div>

        {/* Zoom */}
        <div className="flex shrink-0 items-center rounded-lg border border-zinc-200 bg-white/95 shadow-sm dark:border-zinc-700 dark:bg-zinc-900/95">
          <button type="button" onClick={() => ed.zoomBy(1 / 1.25)} aria-label="Zoom out" title="Zoom out (−)" className="grid h-8 w-8 place-items-center text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800">
            <Minus className="h-4 w-4" aria-hidden />
          </button>
          <button type="button" onClick={ed.fitView} title="Fit to screen (0)" className="min-w-[46px] px-1 text-[11px] font-semibold tabular-nums text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800" aria-label={`Zoom ${Math.round(s * 100)}%. Fit to screen`}>
            {Math.round(s * 100)}%
          </button>
          <button type="button" onClick={() => ed.zoomBy(1.25)} aria-label="Zoom in" title="Zoom in (+)" className="grid h-8 w-8 place-items-center text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800">
            <Plus className="h-4 w-4" aria-hidden />
          </button>
          {!compact && (
            <button type="button" onClick={ed.fitView} aria-label="Fit to screen" title="Fit to screen (0)" className="grid h-8 w-8 place-items-center border-l border-zinc-200 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800">
              <Maximize className="h-3.5 w-3.5" aria-hidden />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
