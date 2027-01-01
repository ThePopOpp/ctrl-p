"use client";

// The guided tour's coach marks: a dimmed backdrop with a hole over the real
// control, a ring around it, and a step card beside it (a sheet on phones).
// Step logic, placement and storage are in lib/wall-studio/tour.
//
// It renders inside the editor's Radix dialog (pointer events outside it are
// blocked). The root carries `data-ws-popover`, so the dialog leaves Escape to
// us: Esc skips the tour, the arrow keys move through it.

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, X } from "lucide-react";

import { btn } from "@/components/wall-studio/editor/ui";
import { cn } from "@/lib/utils";
import { placeCard, spotlightRect, stepLabel, tourKeyAction, unionRect, type Rect, type Size, type TourStep } from "@/lib/wall-studio/tour";

const CARD_W = 340;

const typingIn = (t: Element | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && (t as HTMLInputElement).type !== "checkbox");

function visible(el: HTMLElement, vp: Size): Rect | null {
  if (el.closest("[inert]") || el.closest('[aria-hidden="true"]')) return null;
  const r = el.getBoundingClientRect();
  if (r.width < 1 || r.height < 1) return null;
  if (r.right <= 0 || r.bottom <= 0 || r.left >= vp.w || r.top >= vp.h) return null;
  const cs = getComputedStyle(el);
  if (cs.visibility === "hidden" || cs.opacity === "0") return null;
  return { x: r.left, y: r.top, w: r.width, h: r.height };
}

/** The first selector with anything visible, as one box. */
function findTarget(root: ParentNode, step: TourStep, vp: Size): Rect | null {
  for (const sel of step.targets) {
    let els: HTMLElement[] = [];
    try {
      els = [...root.querySelectorAll<HTMLElement>(sel)];
    } catch {
      continue;
    }
    const rect = unionRect(els.map((el) => visible(el, vp)).filter((r): r is Rect => r !== null));
    if (rect) return rect;
  }
  return null;
}

const same = (a: Rect | null, b: Rect | null) =>
  a === b || (!!a && !!b && Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5 && Math.abs(a.w - b.w) < 0.5 && Math.abs(a.h - b.h) < 0.5);

/** Rounded-rect hole for an even-odd path. */
function holePath(r: Rect, rad = 10): string {
  const k = Math.min(rad, r.w / 2, r.h / 2);
  const { x, y, w, h } = r;
  return `M${x + k} ${y}H${x + w - k}A${k} ${k} 0 0 1 ${x + w} ${y + k}V${y + h - k}A${k} ${k} 0 0 1 ${x + w - k} ${y + h}H${x + k}A${k} ${k} 0 0 1 ${x} ${y + h - k}V${y + k}A${k} ${k} 0 0 1 ${x + k} ${y}Z`;
}

export function WallTour({
  steps,
  index,
  root,
  onNext,
  onBack,
  onClose,
}: {
  steps: TourStep[];
  index: number;
  /** The editor's dialog element: targets are looked up inside it, and keys are only taken while focus is in it. */
  root: HTMLElement | null;
  onNext: () => void;
  onBack: () => void;
  /** "finish" after the last step; "skip" for Skip tour, Esc or the close button. */
  onClose: (how: "finish" | "skip", optOut: boolean) => void;
}) {
  const id = useId();
  const step = steps[Math.min(index, steps.length - 1)];
  const last = index >= steps.length - 1;
  const [optOut, setOptOut] = useState(false);
  const [vp, setVp] = useState<Size>({ w: 0, h: 0 });
  const [target, setTarget] = useState<Rect | null>(null);
  const [cardSize, setCardSize] = useState<Size>({ w: CARD_W, h: 220 });
  const cardRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);

  // Follow the target every frame: panels slide, the canvas zooms, the window resizes.
  useEffect(() => {
    if (!step) return;
    let raf = 0;
    let prev: Rect | null = null;
    let prevVp = { w: 0, h: 0 };
    const tick = () => {
      const v = { w: window.innerWidth, h: window.innerHeight };
      if (v.w !== prevVp.w || v.h !== prevVp.h) {
        prevVp = v;
        setVp(v);
      }
      const r = findTarget(root ?? document, step, v);
      if (!same(r, prev)) {
        prev = r;
        setTarget(r);
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [root, step]);

  useLayoutEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const measure = () => setCardSize((s) => (s.w === el.offsetWidth && s.h === el.offsetHeight ? s : { w: el.offsetWidth, h: el.offsetHeight }));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Focus the card's main button on each step; give focus back when the tour ends.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    return () => {
      if (before && before.isConnected && typeof before.focus === "function") before.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    nextRef.current?.focus({ preventScroll: true });
  }, [index]);

  // Esc skips; arrows move (only while focus is in the card or nowhere in particular, so focused sliders keep their keys).
  const latest = useRef({ onNext, onBack, onClose, optOut, index, last });
  latest.current = { onNext, onBack, onClose, optOut, index, last };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const act = tourKeyAction(e.key);
      if (!act || e.altKey || e.ctrlKey || e.metaKey) return;
      const active = document.activeElement;
      // Another dialog on top (cart, shortcuts): leave its keys alone.
      if (root && active && active !== document.body && !root.contains(active)) return;
      if (act !== "skip") {
        const inCard = !!active && !!cardRef.current?.contains(active);
        const idle = !active || active === document.body || active === root;
        if ((!inCard && !idle) || typingIn(active)) return;
      }
      e.preventDefault();
      e.stopPropagation();
      const l = latest.current;
      if (act === "skip") l.onClose("skip", l.optOut);
      else if (act === "back") l.onBack();
      else if (l.last) l.onClose("finish", l.optOut);
      else l.onNext();
    };
    // Capture on window: before the dialog's own Escape handling and the editor's shortcuts.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [root]);

  if (!step) return null;

  const hole = target && vp.w ? spotlightRect(target, vp) : null;
  const place = vp.w ? placeCard(hole, cardSize, vp) : { mode: "center" as const };
  const phone = vp.w > 0 && vp.w < 640;

  const cardStyle: React.CSSProperties =
    place.mode === "float"
      ? { left: place.x, top: place.y, width: Math.min(CARD_W, vp.w - 24) }
      : place.mode === "center"
        ? { left: "50%", top: "50%", width: vp.w ? Math.min(CARD_W, vp.w - 24) : CARD_W, transform: "translate(-50%, -50%)" }
        : phone
          ? place.edge === "bottom"
            ? { left: 0, right: 0, bottom: 0 }
            : { left: 0, right: 0, top: 0 }
          : place.edge === "bottom"
            ? { left: "50%", bottom: 16, width: Math.min(CARD_W + 40, vp.w - 24), transform: "translateX(-50%)" }
            : { left: "50%", top: 16, width: Math.min(CARD_W + 40, vp.w - 24), transform: "translateX(-50%)" };
  const sheetEdge = place.mode === "sheet" && phone ? place.edge : null;

  return (
    <div data-ws-popover="" data-tour-root="" className="pointer-events-none fixed inset-0 z-[65]">
      {/* Dim everything but the target; clicks on the dimmed part are caught, the hole lets them through. */}
      <svg className="absolute inset-0 h-full w-full" aria-hidden width={vp.w || undefined} height={vp.h || undefined}>
        <path
          d={`M0 0H${vp.w}V${vp.h}H0Z${hole ? holePath(hole) : ""}`}
          fillRule="evenodd"
          className="fill-zinc-950/55 transition-[d] duration-200 dark:fill-black/65"
          style={{ pointerEvents: "auto" }}
        />
      </svg>
      {hole && (
        <div
          aria-hidden
          data-tour-spotlight=""
          className="absolute rounded-[10px] ring-2 ring-white transition-all duration-200 ease-out motion-reduce:transition-none"
          style={{ left: hole.x, top: hole.y, width: hole.w, height: hole.h, boxShadow: "0 0 0 5px color-mix(in srgb, var(--ws-accent) 70%, transparent)" }}
        />
      )}

      <div
        ref={cardRef}
        role="dialog"
        aria-modal="false"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-body`}
        data-tour-card=""
        data-tour-step={step.id}
        className={cn(
          "pointer-events-auto absolute border border-zinc-200 bg-white p-4 text-zinc-900 shadow-2xl outline-none transition-[left,top] duration-200 ease-out motion-reduce:transition-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100",
          sheetEdge === "bottom" ? "rounded-t-2xl border-b-0 pb-[max(1rem,env(safe-area-inset-bottom))]" : sheetEdge === "top" ? "rounded-b-2xl border-t-0 pt-[max(1rem,env(safe-area-inset-top))]" : "rounded-xl",
        )}
        style={cardStyle}
      >
        <p className="sr-only" aria-live="polite">
          Step {stepLabel(index, steps.length)}: {step.title}
        </p>
        <div className="mb-1.5 flex items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400" data-tour-counter="">
            {stepLabel(index, steps.length)}
          </span>
          <span className="flex gap-1" aria-hidden>
            {steps.map((s, i) => (
              <span key={s.id} className={cn("h-1.5 rounded-full transition-all", i === index ? "w-4 bg-[color:var(--ws-accent)]" : "w-1.5 bg-zinc-300 dark:bg-zinc-600")} />
            ))}
          </span>
          <button
            type="button"
            onClick={() => onClose("skip", optOut)}
            aria-label="Close the tour"
            title="Close (Esc)"
            className="-mr-1.5 ml-auto grid h-7 w-7 place-items-center rounded-md text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[color:var(--ws-accent)] dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>
        <h2 id={`${id}-title`} className="text-[15px] font-semibold leading-snug">
          {step.title}
        </h2>
        <p id={`${id}-body`} className="mt-1 text-[13px] leading-relaxed text-zinc-600 dark:text-zinc-300">
          {step.body}
        </p>

        <label className="mt-3 flex w-fit cursor-pointer items-center gap-2 text-[12px] text-zinc-600 dark:text-zinc-400">
          <input
            type="checkbox"
            checked={optOut}
            onChange={(e) => setOptOut(e.target.checked)}
            data-tour-optout=""
            className="h-3.5 w-3.5 rounded border-zinc-300 dark:border-zinc-600"
            style={{ accentColor: "var(--ws-accent)" }}
          />
          Don&apos;t show this again
        </label>

        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            onClick={() => onClose("skip", optOut)}
            className="mr-auto rounded-md px-1 py-1 text-[12.5px] font-medium text-zinc-500 underline-offset-2 hover:text-zinc-900 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-[color:var(--ws-accent)] dark:text-zinc-400 dark:hover:text-zinc-100"
          >
            Skip tour
          </button>
          <button type="button" onClick={onBack} disabled={index === 0} className={cn(btn, "px-2.5 py-1.5")}>
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
            Back
          </button>
          <button
            ref={nextRef}
            type="button"
            onClick={() => (last ? onClose("finish", optOut) : onNext())}
            className="inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-[12.5px] font-semibold text-white transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900 dark:focus-visible:outline-white"
            style={{ backgroundColor: "var(--ws-accent)" }}
          >
            {last ? (
              <>
                <Check className="h-3.5 w-3.5" aria-hidden />
                Done
              </>
            ) : (
              <>
                Next
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
