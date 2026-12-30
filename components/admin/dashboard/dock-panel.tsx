"use client";

import { useCallback, useEffect, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { Maximize2, Minimize2, X } from "lucide-react";
import { cn } from "@/lib/utils";

// A side panel from the right (Echo's ResponsivePanel, simplified). Rendered
// in place rather than in a portal so it keeps the admin shell's light/dark
// theme and sits inside the dashboard's drag-and-drop area. Docked panels
// leave the page usable beside them (no backdrop), so cards can be dragged
// from the panel onto the page. Drag the left edge to resize; the width is
// remembered in this browser.

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  /** Marks the panel (data-panel) and keys its remembered width. */
  id: string;
  defaultWidth?: number;
  minWidth?: number;
  docked?: boolean;
  bodyClassName?: string;
};

const widthKey = (id: string) => `ctrlp.admin.panel-width.${id}`;

export function DockPanel({ open, onOpenChange, title, description, footer, children, id, defaultWidth = 440, minWidth = 340, docked, bodyClassName }: Props) {
  const [width, setWidth] = useState(defaultWidth);
  const [wide, setWide] = useState(false);

  useEffect(() => {
    try {
      const saved = Number(window.localStorage.getItem(widthKey(id)));
      if (Number.isFinite(saved) && saved > 0) setWidth(saved);
    } catch {
      /* a per-browser preference only */
    }
  }, [id]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") onOpenChange(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onOpenChange]);

  const limit = useCallback((w: number) => Math.min(Math.max(w, minWidth), Math.max(minWidth, window.innerWidth - 32)), [minWidth]);
  const remember = (w: number) => {
    try {
      window.localStorage.setItem(widthKey(id), String(Math.round(w)));
    } catch {
      /* ignore */
    }
  };

  const startDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const el = event.currentTarget;
    el.setPointerCapture(event.pointerId);
    setWide(false);
    let current = width;
    const move = (ev: PointerEvent) => {
      current = limit(window.innerWidth - ev.clientX);
      setWidth(current);
    };
    const up = (ev: PointerEvent) => {
      el.releasePointerCapture(ev.pointerId);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      remember(current);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
  };
  const nudge = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    setWide(false);
    const next = limit(width + (event.key === "ArrowLeft" ? 40 : -40));
    setWidth(next);
    remember(next);
  };

  if (!open) return null;
  const shown = wide ? "calc(100vw - 2rem)" : `${width}px`;

  return (
    <>
      {!docked && <div className="fixed inset-0 z-40 bg-black/30 backdrop-blur-[2px]" onClick={() => onOpenChange(false)} aria-hidden />}
      <aside
        data-panel={id}
        role="dialog"
        aria-modal={!docked}
        aria-label={typeof title === "string" ? title : undefined}
        style={{ width: shown }}
        className="fixed inset-y-0 right-0 z-50 flex max-w-full flex-col border-l bg-background text-sm text-foreground shadow-2xl max-sm:!w-full"
      >
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize panel (arrow keys)"
          tabIndex={0}
          onPointerDown={startDrag}
          onKeyDown={nudge}
          onDoubleClick={() => { setWide(false); setWidth(defaultWidth); remember(defaultWidth); }}
          className="group absolute inset-y-0 -left-1.5 z-10 hidden w-3 cursor-col-resize touch-none focus-visible:outline-none sm:block"
        >
          <span className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-transparent transition-colors group-hover:bg-primary/40 group-focus-visible:bg-primary/60" />
          <span className="absolute left-1/2 top-1/2 h-10 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-border group-hover:bg-primary/50" />
        </div>
        <div className="flex shrink-0 items-start gap-2 border-b px-5 py-4">
          <div className="min-w-0 flex-1 space-y-1">
            <h2 className="truncate text-base font-semibold">{title}</h2>
            {description && <p className="text-sm text-muted-foreground">{description}</p>}
          </div>
          <button type="button" onClick={() => setWide((w) => !w)} aria-label={wide ? "Make narrower" : "Make wider"} title={wide ? "Make narrower" : "Make wider"}
            className="hidden h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground sm:inline-flex">
            {wide ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
          <button type="button" onClick={() => onOpenChange(false)} aria-label="Close" className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className={cn("min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 py-4", bodyClassName)}>{children}</div>
        {footer && <div className="shrink-0 border-t px-5 py-3">{footer}</div>}
      </aside>
    </>
  );
}
