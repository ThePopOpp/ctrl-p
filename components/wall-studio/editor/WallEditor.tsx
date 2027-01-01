"use client";

// The full-screen Wall Studio editor, laid out like the online designer
// (public/designer.html): a dark top bar, a tool rail on the left, the canvas,
// and the Designs panel on the right, always in view. Every other tool's
// settings (Adjust, Measure, Cutouts…) slide out between the rail and the
// canvas, so designs and their settings can be used side by side. On phones
// the rail becomes a bottom tool bar and the panel a sheet above it.

import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useReducer, useRef, useState } from "react";
import {
  Bookmark,
  Camera,
  ChevronDown,
  Columns2,
  Download,
  HelpCircle,
  Image as ImageIcon,
  Keyboard,
  Loader2,
  MoreHorizontal,
  PanelLeftClose,
  Palette,
  Redo2,
  RotateCcw,
  Ruler,
  Save,
  Scissors,
  ShoppingCart,
  SlidersHorizontal,
  Sparkles,
  Undo2,
  X,
} from "lucide-react";

import { CartSheet, SummaryFooter } from "@/components/wall-studio/editor/CartSheet";
import { WallTour } from "@/components/wall-studio/editor/tour";
import { EditorCanvas } from "@/components/wall-studio/editor/EditorCanvas";
import { AiPanel, SavedPanel } from "@/components/wall-studio/editor/panels/AiSavedPanels";
import { AdjustPanel, DesignsPanel } from "@/components/wall-studio/editor/panels/DesignPanels";
import { CutoutsPanel, MeasurePanel } from "@/components/wall-studio/editor/panels/MeasurePanels";
import { PhotosPanel, ScenesPanel } from "@/components/wall-studio/editor/panels/ScenePanels";
import { useWallAi } from "@/components/wall-studio/editor/use-wall-ai";
import { useWallEditor, type Editor, type ToolId } from "@/components/wall-studio/editor/use-wall-editor";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { money } from "@/lib/wall-studio/pricing";
import { useWallStudio } from "@/lib/wall-studio/store";
import { saveTourOutcome, shouldAutoStart, TOUR_CLOSED, tourOutcome, tourReducer, tourSteps } from "@/lib/wall-studio/tour";

const TOOLS: Array<{ id: ToolId; label: string; icon: typeof Palette; tip: string }> = [
  { id: "scenes", label: "Scenes", icon: ImageIcon, tip: "Sample rooms, or your own wall" },
  { id: "photos", label: "My photos", icon: Camera, tip: "Upload, take a photo, recent photos" },
  { id: "designs", label: "Designs", icon: Palette, tip: "Pick a design for the selected wall" },
  { id: "adjust", label: "Adjust", icon: SlidersHorizontal, tip: "Walls, scale, rotation, position, lighting" },
  { id: "measure", label: "Measure", icon: Ruler, tip: "Wall size, calibrate, measuring tape" },
  { id: "cutouts", label: "Cutouts", icon: Scissors, tip: "Keep windows and doors clear" },
  { id: "ai", label: "AI", icon: Sparkles, tip: "Find the wall, suggestions, custom patterns" },
  { id: "saved", label: "Saved", icon: Bookmark, tip: "Save, share and open looks" },
];

const PANEL_TITLES: Record<ToolId, string> = {
  scenes: "Scenes",
  photos: "My photos",
  designs: "Designs",
  adjust: "Adjust",
  measure: "Measure",
  cutouts: "Cutouts",
  ai: "AI helpers",
  saved: "Saved looks",
};

const SHORTCUTS: Array<[string, string]> = [
  ["Ctrl/⌘ + Z", "Undo"],
  ["Ctrl/⌘ + Shift + Z  ·  Ctrl + Y", "Redo"],
  ["Ctrl/⌘ + S", "Save the look"],
  ["1 – 8", "Switch tool"],
  ["+  /  −  /  0", "Zoom in / out / fit"],
  ["Space + drag", "Pan the view"],
  ["Ctrl + scroll  ·  pinch", "Zoom"],
  ["C", "Before / after compare"],
  ["M", "Measuring tape"],
  ["[  /  ]", "Previous / next wall"],
  ["Arrow keys", "Nudge a focused corner (Shift = more)"],
  ["Alt while dragging", "Turn corner snapping off"],
  ["Shift while drawing", "Straight line"],
  ["Enter / Backspace", "Finish / undo a cutout point"],
  ["Esc", "Stop drawing, or close"],
  ["?", "This list"],
];

const storage = () => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

const typingIn = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

export function WallEditor() {
  const store = useWallStudio();
  const { open, closeVisualizer, products, productsById, rules, factors, selected, pendingLookId, clearPendingLook, designRequest } = store;
  const ed = useWallEditor({ products, productsById, rules, factors, initialProduct: selected });
  const ai = useWallAi(ed, open);

  const [cartOpen, setCartOpen] = useState(false);
  const [keysOpen, setKeysOpen] = useState(false);
  const [mobilePanel, setMobilePanel] = useState(false);
  const [ready, setReady] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  // Guided tour: starts by itself for new visitors (lib/wall-studio/tour), and from the Tour button.
  const [tour, dispatchTour] = useReducer(tourReducer, TOUR_CLOSED);
  const [tourRoot, setTourRoot] = useState<HTMLElement | null>(null);
  const tourSkipped = useRef(false);
  const toolBeforeTour = useRef<ToolId | null>(null);

  // ── Opening: a shared look, else the autosaved draft, else a fresh room ──
  const started = useRef(false);
  useEffect(() => {
    if (!open) {
      ed.stopCamera();
      ed.setMode("edit");
      return;
    }
    if (pendingLookId) {
      ed.markFresh();
      void ed.loadLook(pendingLookId);
      clearPendingLook();
    } else if (!started.current) {
      if (!ed.restoreDraft()) ed.markFresh();
    }
    started.current = true;
    setReady(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs on open / new look only
  }, [open, pendingLookId]);

  // First visit: start the tour once the editor has laid out (not again this visit after a skip).
  useEffect(() => {
    if (!open || !ready || tourSkipped.current || !shouldAutoStart(storage())) return;
    const t = window.setTimeout(startTour, 700);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per open
  }, [open, ready]);
  useEffect(() => {
    if (!open) dispatchTour({ type: "close" });
  }, [open]);

  // A design picked from the catalog goes on the selected wall.
  const handledNonce = useRef(0);
  useEffect(() => {
    if (!open || !ready || !designRequest || designRequest.nonce === handledNonce.current) return;
    handledNonce.current = designRequest.nonce;
    if (ed.wall.designId !== designRequest.product.id) ed.act({ type: "setDesign", id: ed.wall.id, designId: designRequest.product.id });
    ed.setTool("designs");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the request
  }, [open, ready, designRequest?.nonce]);

  // Leaving Measure / Cutouts stops any drawing.
  useEffect(() => {
    const keep =
      (ed.tool === "measure" && (ed.mode === "calibrate" || ed.mode === "tape")) ||
      (ed.tool === "cutouts" && (ed.mode === "cut-poly" || ed.mode === "cut-rect"));
    if (!keep && ed.mode !== "edit") ed.setMode("edit");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the tool changes
  }, [ed.tool]);

  // On a phone, drawing needs the whole canvas: fold the panel away.
  useEffect(() => {
    if (ed.mode !== "edit") setMobilePanel(false);
  }, [ed.mode]);

  // ── Keyboard shortcuts ──
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (typingIn(e.target)) return;
      const root = rootRef.current;
      const active = document.activeElement;
      // Another dialog (cart, install quote, booking, shortcuts) is on top.
      if (!root || (active && active !== document.body && !root.contains(active))) return;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key;
      if (mod && !e.altKey) {
        if (k.toLowerCase() === "z") {
          e.preventDefault();
          if (e.shiftKey) ed.redo();
          else ed.undo();
        } else if (k.toLowerCase() === "y") {
          e.preventDefault();
          ed.redo();
        } else if (k.toLowerCase() === "s") {
          e.preventDefault();
          void ed.saveLook();
        }
        return;
      }
      if (e.altKey) return;
      if (/^[1-8]$/.test(k)) {
        ed.setTool(TOOLS[Number(k) - 1].id);
        setMobilePanel(true);
      } else if (k === "+" || k === "=") ed.zoomBy(1.25);
      else if (k === "-" || k === "_") ed.zoomBy(1 / 1.25);
      else if (k === "0") ed.fitView();
      else if (k === "c" || k === "C") ed.setCompare((c) => ({ ...c, on: !c.on }));
      else if (k === "m" || k === "M") {
        ed.setTool("measure");
        ed.setMode(ed.mode === "tape" ? "edit" : "tape");
      } else if (k === "[" || k === "]") {
        const walls = ed.doc.walls;
        const i = walls.findIndex((w) => w.id === ed.doc.activeId);
        const next = walls[(i + (k === "]" ? 1 : walls.length - 1)) % walls.length];
        if (next) ed.act({ type: "select", id: next.id });
      } else if (k === "?") setKeysOpen(true);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, ed]);

  // Desktop: Designs lives in the right column, so it never needs the flyout.
  const flyoutOpen = ed.tool !== "designs";
  // While it slides shut, keep showing the panel it had.
  const [lastFlyout, setLastFlyout] = useState<ToolId>("adjust");
  if (flyoutOpen && lastFlyout !== ed.tool) setLastFlyout(ed.tool);
  const flyoutTool = flyoutOpen ? ed.tool : lastFlyout;

  /** After a design is picked (desktop), slide out its Adjust settings beside the canvas. */
  function openAdjust() {
    if (ed.tool === "designs" && window.matchMedia("(min-width: 768px)").matches) ed.setTool("adjust");
  }

  const design = ed.designOf(ed.wall);
  const accent = design?.accent ?? selected?.accent_hex ?? "#2f6b4f";
  const pricedCount = ed.quote.walls.filter((w) => w.product).length;

  const steps = tourSteps({ hasDesign: !!design, colorMatch: !!design?.colorMatch });
  const tourIndex = Math.min(tour.index, steps.length - 1);
  const tourStep = tour.open ? steps[tourIndex] : null;

  function startTour() {
    // A clean canvas to point at: edit mode, no compare, no phone panel over it.
    if (!tour.open) toolBeforeTour.current = ed.tool;
    ed.setMode("edit");
    ed.setCompare((c) => ({ ...c, on: false }));
    setMobilePanel(false);
    setTourRoot(rootRef.current);
    dispatchTour({ type: "start" });
  }

  function closeTour(how: "finish" | "skip", optOut: boolean) {
    const outcome = tourOutcome(how, optOut);
    saveTourOutcome(storage(), outcome);
    if (!outcome) tourSkipped.current = true;
    dispatchTour({ type: "close" });
    if (toolBeforeTour.current) ed.setTool(toolBeforeTour.current);
    toolBeforeTour.current = null;
  }

  // Wide screens: open the panel a step talks about (the Adjust flyout…).
  const tourStepId = tourStep?.id;
  useEffect(() => {
    if (!tourStep?.tool || !window.matchMedia("(min-width: 768px)").matches) return;
    if (ed.tool !== tourStep.tool) ed.setTool(tourStep.tool);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on entering a step
  }, [tourStepId]);

  function pickTool(id: ToolId) {
    if (id === ed.tool) setMobilePanel((v) => !v);
    else {
      ed.setTool(id);
      setMobilePanel(true);
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && closeVisualizer()}>
      <Dialog.Portal>
        <Dialog.Content
          ref={rootRef}
          aria-describedby={undefined}
          onOpenAutoFocus={(e) => e.preventDefault()}
          onEscapeKeyDown={(e) => {
            // A filter list or the tour is open: Escape closes only that (it handles the key itself).
            if (rootRef.current?.querySelector("[data-ws-popover]")) {
              e.preventDefault();
            } else if (ed.mode !== "edit") {
              e.preventDefault();
              ed.setMode("edit");
            } else if (ed.compare.on) {
              e.preventDefault();
              ed.setCompare((c) => ({ ...c, on: false }));
            }
          }}
          style={{ "--ws-accent": accent } as React.CSSProperties}
          className="fixed inset-0 z-50 flex flex-col bg-zinc-100 text-zinc-900 outline-none dark:bg-zinc-950 dark:text-zinc-100"
        >
          <TopBar ed={ed} onClose={closeVisualizer} onCart={() => setCartOpen(true)} onKeys={() => setKeysOpen(true)} onTour={startTour} pricedCount={pricedCount} />

          <div className="flex min-h-0 flex-1">
            {/* Tool rail (desktop) */}
            <nav aria-label="Tools" className="relative z-30 hidden w-[76px] shrink-0 flex-col items-stretch gap-0.5 overflow-y-auto border-r border-zinc-200 bg-white py-2 dark:border-zinc-800 dark:bg-zinc-900 md:flex">
              {TOOLS.map((t, i) => {
                const on = ed.tool === t.id;
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    type="button"
                    data-tour={`tool-${t.id}`}
                    aria-pressed={on}
                    title={`${t.label} (${i + 1}) · ${t.tip}`}
                    onClick={() => ed.setTool(t.id)}
                    className={cn(
                      "mx-1.5 flex flex-col items-center gap-1 rounded-lg px-1 py-2 text-[10.5px] font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[color:var(--ws-accent)]",
                      on ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900" : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100",
                    )}
                  >
                    <Icon className={cn("h-[18px] w-[18px]", t.id === "ai" && !on && "text-violet-600 dark:text-violet-400")} aria-hidden />
                    {t.label}
                  </button>
                );
              })}
            </nav>

            {/* Settings flyout (desktop): the active tool's panel slides out beside the rail.
                Wide screens make room for it; narrower ones lay it over the canvas. */}
            <div className={cn("relative hidden shrink-0 transition-[width] duration-200 ease-out md:block", flyoutOpen ? "w-[300px] max-lg:w-0" : "w-0")}>
              <aside
                data-tour="flyout"
                aria-label={PANEL_TITLES[flyoutTool]}
                aria-hidden={!flyoutOpen}
                inert={!flyoutOpen}
                className={cn(
                  "absolute inset-y-0 left-0 z-20 flex w-[300px] flex-col border-r border-zinc-200 bg-white transition-transform duration-200 ease-out dark:border-zinc-800 dark:bg-zinc-900",
                  flyoutOpen ? "translate-x-0 max-lg:shadow-2xl" : "-translate-x-full",
                )}
              >
                <header className="flex h-11 shrink-0 items-center border-b border-zinc-100 pl-4 pr-1.5 dark:border-zinc-800">
                  <h2 className="text-[13px] font-semibold">{PANEL_TITLES[flyoutTool]}</h2>
                  <span className="ml-auto truncate pl-2 text-[11.5px] text-zinc-500">{ed.wall.name}</span>
                  <button
                    type="button"
                    onClick={() => ed.setTool("designs")}
                    aria-label={`Close ${PANEL_TITLES[flyoutTool]}`}
                    title="Close"
                    className="ml-1 grid h-8 w-8 shrink-0 place-items-center rounded-md text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                  >
                    <PanelLeftClose className="h-4 w-4" aria-hidden />
                  </button>
                </header>
                <div className="min-h-0 flex-1 overflow-y-auto">
                  <ToolPanel ed={ed} ai={ai} tool={flyoutTool} />
                </div>
              </aside>
            </div>

            {/* Canvas */}
            <main data-tour="canvas" className="relative min-h-0 min-w-0 flex-1" aria-label="Wall preview">
              <EditorCanvas ed={ed} />
            </main>

            {/* Designs (desktop): always in view */}
            <aside data-tour="designs" aria-label="Designs" className="hidden w-[340px] shrink-0 flex-col border-l border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900 md:flex">
              <header className="flex h-11 shrink-0 items-center border-b border-zinc-100 px-4 dark:border-zinc-800">
                <h2 className="text-[13px] font-semibold">Designs</h2>
                <span className="ml-auto truncate pl-2 text-[11.5px] text-zinc-500">{ed.wall.name}</span>
              </header>
              <div className="min-h-0 flex-1 overflow-y-auto">
                <DesignsPanel ed={ed} onPicked={openAdjust} />
              </div>
              <SummaryFooter ed={ed} onCart={() => setCartOpen(true)} />
            </aside>
          </div>

          {/* Phone: panel sheet, price strip and tool bar */}
          <div className="md:hidden">
            {mobilePanel && (
              <section aria-label={PANEL_TITLES[ed.tool]} className="flex max-h-[42dvh] flex-col border-t border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
                <header className="flex h-10 shrink-0 items-center border-b border-zinc-100 pl-4 pr-1 dark:border-zinc-800">
                  <h2 className="text-[13px] font-semibold">{PANEL_TITLES[ed.tool]}</h2>
                  <span className="ml-2 truncate text-[11.5px] text-zinc-500">· {ed.wall.name}</span>
                  <button type="button" onClick={() => setMobilePanel(false)} aria-label="Hide panel" className="ml-auto grid h-9 w-9 place-items-center text-zinc-500">
                    <ChevronDown className="h-5 w-5" aria-hidden />
                  </button>
                </header>
                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                  <ToolPanel ed={ed} ai={ai} />
                </div>
              </section>
            )}
            <div data-tour="cart" className="flex items-center gap-2 border-t border-zinc-200 bg-white px-3 py-2 dark:border-zinc-800 dark:bg-zinc-900">
              <div className="min-w-0 text-[12px] leading-tight">
                <span className="font-semibold tabular-nums">{ed.quote.sqft} ft²</span>
                <span className="text-zinc-500"> · </span>
                <span className="font-semibold tabular-nums">{money(ed.quote.materials)}</span>
                {pricedCount > 0 && <span className="block text-[11px] text-zinc-500">+ install est. {money(ed.quote.install)}</span>}
              </div>
              <button
                type="button"
                onClick={() => setCartOpen(true)}
                disabled={!pricedCount}
                className="ml-auto inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-[12.5px] font-semibold text-white disabled:opacity-45"
                style={{ backgroundColor: "var(--ws-accent)" }}
              >
                <ShoppingCart className="h-4 w-4" aria-hidden />
                Add to cart
              </button>
            </div>
            <nav aria-label="Tools" className="flex overflow-x-auto border-t border-zinc-200 bg-white pb-[env(safe-area-inset-bottom)] dark:border-zinc-800 dark:bg-zinc-900">
              {TOOLS.map((t) => {
                const on = ed.tool === t.id;
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    type="button"
                    data-tour={`tool-${t.id}`}
                    aria-pressed={on}
                    aria-expanded={on ? mobilePanel : undefined}
                    onClick={() => pickTool(t.id)}
                    className={cn(
                      "flex min-w-[64px] flex-1 flex-col items-center gap-0.5 px-1 py-2 text-[10.5px] font-medium",
                      on ? "text-zinc-900 dark:text-white" : "text-zinc-500 dark:text-zinc-400",
                    )}
                  >
                    <span className={cn("grid h-7 w-10 place-items-center rounded-full", on && "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900")}>
                      <Icon className="h-[17px] w-[17px]" aria-hidden />
                    </span>
                    {t.label}
                  </button>
                );
              })}
            </nav>
          </div>

          {ed.toast && (
            <div
              key={ed.toast.id}
              role={ed.toast.tone === "error" ? "alert" : "status"}
              className={cn(
                "pointer-events-auto fixed bottom-[148px] left-1/2 z-[60] flex max-w-[min(92vw,440px)] -translate-x-1/2 items-start gap-3 rounded-lg px-4 py-2.5 text-[13px] shadow-xl md:bottom-6",
                ed.toast.tone === "error" ? "bg-red-600 text-white" : ed.toast.tone === "success" ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900" : "bg-zinc-800 text-white",
              )}
            >
              <span>{ed.toast.text}</span>
              <button type="button" onClick={ed.dismissToast} aria-label="Dismiss" className="-mr-1 opacity-70 hover:opacity-100">
                <X className="h-4 w-4" aria-hidden />
              </button>
            </div>
          )}

          {tourStep && (
            <WallTour
              steps={steps}
              index={tourIndex}
              root={tourRoot}
              onNext={() => dispatchTour({ type: "next", count: steps.length })}
              onBack={() => dispatchTour({ type: "back" })}
              onClose={closeTour}
            />
          )}

          <CartSheet ed={ed} open={cartOpen} onOpenChange={setCartOpen} accent={accent} />
          <ShortcutsDialog open={keysOpen} onOpenChange={setKeysOpen} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function ToolPanel({ ed, ai, tool = ed.tool }: { ed: Editor; ai: ReturnType<typeof useWallAi>; tool?: ToolId }) {
  switch (tool) {
    case "scenes":
      return <ScenesPanel ed={ed} />;
    case "photos":
      return <PhotosPanel ed={ed} />;
    case "designs":
      return <DesignsPanel ed={ed} />;
    case "adjust":
      return <AdjustPanel ed={ed} />;
    case "measure":
      return <MeasurePanel ed={ed} />;
    case "cutouts":
      return <CutoutsPanel ed={ed} onFindOpenings={() => void ai.findWall({ openingsOnly: true })} aiOff={ai.status === "off"} busy={ai.busy === "openings"} />;
    case "ai":
      return <AiPanel ed={ed} ai={ai} />;
    case "saved":
      return <SavedPanel ed={ed} />;
  }
}

const barBtn =
  "inline-flex h-9 items-center justify-center gap-1.5 rounded-md px-2.5 text-[12.5px] font-medium text-zinc-300 transition-colors hover:bg-white/10 hover:text-white disabled:pointer-events-none disabled:opacity-35 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white/70";

function TopBar({
  ed,
  onClose,
  onCart,
  onKeys,
  onTour,
  pricedCount,
}: {
  ed: Editor;
  onClose: () => void;
  onCart: () => void;
  onKeys: () => void;
  onTour: () => void;
  pricedCount: number;
}) {
  const design = ed.designOf(ed.wall);
  const saving = ed.saveState === "saving";
  const total = ed.quote.materials;
  return (
    <header className="flex h-12 shrink-0 items-center gap-1 bg-[#18181b] px-2 text-white sm:px-3">
      <Dialog.Close className={cn(barBtn, "w-9 px-0")} aria-label="Close Wall Studio">
        <X className="h-5 w-5" aria-hidden />
      </Dialog.Close>
      <div className="mr-1 min-w-0 pl-1">
        <Dialog.Title className="truncate text-[13.5px] font-semibold leading-tight">Wall Studio</Dialog.Title>
        <p className="hidden truncate text-[11px] leading-tight text-zinc-400 sm:block">{design ? design.name : "No design"}</p>
      </div>

      <div className="mx-1 h-6 w-px bg-white/15" aria-hidden />
      <button type="button" className={cn(barBtn, "w-9 px-0")} onClick={ed.undo} disabled={!ed.canUndo} aria-label="Undo" title="Undo (Ctrl+Z)">
        <Undo2 className="h-4 w-4" aria-hidden />
      </button>
      <button type="button" className={cn(barBtn, "w-9 px-0")} onClick={ed.redo} disabled={!ed.canRedo} aria-label="Redo" title="Redo (Ctrl+Shift+Z)">
        <Redo2 className="h-4 w-4" aria-hidden />
      </button>

      {/* Desktop actions */}
      <div className="hidden items-center gap-1 lg:flex">
        <button type="button" className={barBtn} onClick={() => ed.act({ type: "resetWall", id: ed.wall.id })} title="Put this wall's corners and design settings back">
          <RotateCcw className="h-4 w-4" aria-hidden />
          Reset wall
        </button>
        <button
          type="button"
          data-tour="compare"
          className={cn(barBtn, ed.compare.on && "bg-white/15 text-white")}
          aria-pressed={ed.compare.on}
          onClick={() => ed.setCompare((c) => ({ ...c, on: !c.on }))}
          title="Before / after (C)"
        >
          <Columns2 className="h-4 w-4" aria-hidden />
          Compare
        </button>
        <button type="button" className={barBtn} onClick={() => void ed.download()} title="Download a picture">
          <Download className="h-4 w-4" aria-hidden />
          Download
        </button>
        <button type="button" className={cn(barBtn, "w-9 px-0")} onClick={onKeys} aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)">
          <Keyboard className="h-4 w-4" aria-hidden />
        </button>
      </div>

      <div className="ml-auto flex items-center gap-1.5">
        <button type="button" data-tour-restart="" className={cn(barBtn, "w-9 px-0 xl:w-auto xl:px-2.5")} onClick={onTour} aria-label="Take the tour" title="Take the tour">
          <HelpCircle className="h-4 w-4" aria-hidden />
          <span className="hidden xl:inline" aria-hidden>
            Tour
          </span>
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger data-tour="more" className={cn(barBtn, "w-9 px-0 lg:hidden")} aria-label="More actions">
            <MoreHorizontal className="h-5 w-5" aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="z-[70] w-52">
            <DropdownMenuItem onSelect={() => ed.act({ type: "resetWall", id: ed.wall.id })}>
              <RotateCcw className="mr-2 h-4 w-4" aria-hidden /> Reset wall
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => ed.setCompare((c) => ({ ...c, on: !c.on }))}>
              <Columns2 className="mr-2 h-4 w-4" aria-hidden /> {ed.compare.on ? "Hide compare" : "Before / after"}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => void ed.download()}>
              <Download className="mr-2 h-4 w-4" aria-hidden /> Download picture
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onKeys}>
              <Keyboard className="mr-2 h-4 w-4" aria-hidden /> Shortcuts &amp; tips
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <button
          type="button"
          onClick={() => void ed.saveLook()}
          disabled={saving}
          className={cn(barBtn, "border border-white/20")}
          title="Save and get a share link (Ctrl+S)"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Save className="h-4 w-4" aria-hidden />}
          <span className="hidden sm:inline">{saving ? "Saving…" : ed.saveState === "saved" ? "Saved" : "Save"}</span>
          <span className="sr-only sm:hidden">Save look</span>
        </button>
        <button
          type="button"
          onClick={onCart}
          disabled={!pricedCount}
          className="hidden h-9 items-center gap-2 rounded-md bg-white px-3 text-[12.5px] font-semibold text-zinc-900 transition-colors hover:bg-zinc-200 disabled:opacity-45 md:inline-flex"
        >
          <ShoppingCart className="h-4 w-4" aria-hidden />
          Add to cart
          {pricedCount > 0 && <span className="rounded bg-zinc-900 px-1.5 py-0.5 text-[11px] tabular-nums text-white">{money(total)}</span>}
        </button>
      </div>
    </header>
  );
}

function ShortcutsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed left-1/2 top-1/2 z-50 max-h-[85vh] w-[min(92vw,440px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl outline-none dark:bg-zinc-900"
        >
          <div className="mb-3 flex items-center justify-between">
            <Dialog.Title className="text-[16px] font-semibold text-zinc-900 dark:text-zinc-100">Shortcuts &amp; tips</Dialog.Title>
            <Dialog.Close className="grid h-8 w-8 place-items-center rounded-md text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800" aria-label="Close">
              <X className="h-4 w-4" />
            </Dialog.Close>
          </div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[12.5px]">
            {SHORTCUTS.map(([k, v]) => (
              <div key={k} className="contents">
                <dt>
                  <kbd className="whitespace-nowrap rounded border border-zinc-300 bg-zinc-50 px-1.5 py-0.5 font-mono text-[11px] text-zinc-700 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200">{k}</kbd>
                </dt>
                <dd className="text-zinc-700 dark:text-zinc-300">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-[12px] leading-relaxed text-zinc-500">
            On a phone: pinch to zoom, drag with two fingers to pan, and tap a tool below the picture to open its panel.
          </p>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
