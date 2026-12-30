"use client";

import { useRef, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import { Eye, EyeOff, GripVertical, MoveDiagonal2, Scaling, Trash2 } from "lucide-react";
import { HEIGHT_UNIT_REM, MAX_HEIGHT, SIZES, mediumColumns, sizeForFraction, type Card, type Size } from "@/lib/admin/dashboard/layout";
import { cn } from "@/lib/utils";

// A card's place on the dashboard (ported from Echo): its width (by size, or
// by span when the section sets a column count) and height, and in Customize
// a bar to drag it, resize it, hide it or remove it, plus a corner grip to
// drag its size. Outside Customize a small hide button shows on hover.

const ROW: Record<Size, string> = {
  xs: "w-[10.5rem] sm:w-[11.5rem]",
  sm: "w-[14rem] sm:w-[15.5rem]",
  md: "w-[85vw] max-w-[21rem] sm:w-[21rem]",
  lg: "w-[88vw] max-w-[30rem] sm:w-[30rem]",
  xl: "w-full",
};
const GRID: Record<Size, string> = {
  xs: "col-span-1 sm:col-span-2",
  sm: "col-span-2 sm:col-span-3",
  md: "col-span-2 sm:col-span-3 lg:col-span-4",
  lg: "col-span-2 sm:col-span-6",
  xl: "col-span-2 sm:col-span-6 lg:col-span-12",
};
// With a column count: the grid has --cols-sm / --cols-md / --cols tracks at
// sm / md / xl, and the card spans --span-sm / --span-md / --span of them.
const COLS_GRID = "sm:[grid-column:span_var(--span-sm)/span_var(--span-sm)] md:[grid-column:span_var(--span-md)/span_var(--span-md)] xl:[grid-column:span_var(--span)/span_var(--span)]";
const COLS_ROW = "xl:w-[calc((100%-(var(--cols)-1)*0.75rem)/var(--cols)*var(--span)+(var(--span)-1)*0.75rem)] xl:max-w-none";
const LABEL: Record<Size, string> = { xs: "Small", sm: "Medium", md: "Large", lg: "Wide", xl: "Full width" };
const GAP_PX = 12;

const heightStyle = (h?: number): CSSProperties | undefined =>
  h ? { height: `calc(${h} * ${HEIGHT_UNIT_REM}rem + ${h - 1} * 0.75rem)` } : undefined;

export type Resize = { size?: Size; span?: number; h?: number | null };

export function CardShell({ card, title, pinned, sectionId, style, columns, edit, children, onResize, onHide, onRemove }: {
  card: Card; title: string; pinned?: boolean; sectionId: string; style: "row" | "grid"; columns?: number; edit: boolean; children: ReactNode;
  onResize: (change: Resize) => void; onHide: (hidden: boolean) => void; onRemove: () => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: card.id, data: { kind: "card", section: sectionId }, disabled: !edit,
  });
  const shellRef = useRef<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const sizeIndex = SIZES.indexOf(card.size);
  const span = columns ? Math.min(card.span ?? 1, columns) : 0;
  const width = !columns
    ? style === "row" ? cn("shrink-0 snap-start", ROW[card.size]) : GRID[card.size]
    : style === "row" ? cn("shrink-0 snap-start", span > 1 ? ROW.lg : ROW.sm, COLS_ROW) : COLS_GRID;
  const vars = columns
    ? { "--span": span, "--span-md": Math.min(span, mediumColumns(columns)), "--span-sm": Math.min(span, Math.min(2, columns)) }
    : {};

  // Drag the corner: sideways changes width (span or size), up and down the height.
  const startResize = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const shell = shellRef.current;
    const body = bodyRef.current;
    const container = shell?.parentElement;
    if (!shell || !body || !container) return;
    event.preventDefault();
    event.stopPropagation();
    const grip = event.currentTarget;
    grip.setPointerCapture(event.pointerId);
    const startX = event.clientX;
    const startY = event.clientY;
    const startWidth = shell.getBoundingClientRect().width;
    const startHeight = body.getBoundingClientRect().height;
    const containerWidth = container.clientWidth;
    const computedTracks = style === "grid" ? getComputedStyle(container).gridTemplateColumns.split(" ").filter(Boolean).length : 0;
    const tracks = columns ? Math.max(1, style === "grid" ? Math.min(columns, computedTracks || columns) : columns) : 0;
    const unit = tracks ? (containerWidth + GAP_PX) / tracks : 0;
    const rootPx = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const unitH = HEIGHT_UNIT_REM * rootPx;
    let last: Resize = { span: card.span, size: card.size, h: card.h ?? null };

    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      const next: Resize = {};
      if (tracks) {
        const nextSpan = Math.min(tracks, Math.max(1, Math.round((startWidth + dx + GAP_PX) / unit)));
        if (nextSpan !== (last.span ?? 1)) next.span = nextSpan;
      } else {
        const nextSize = sizeForFraction((startWidth + dx) / Math.max(1, containerWidth), style);
        if (nextSize !== last.size) next.size = nextSize;
      }
      if (Math.abs(dy) > 6 || last.h) {
        const nextH = Math.min(MAX_HEIGHT, Math.max(1, Math.round((startHeight + dy + GAP_PX) / (unitH + GAP_PX))));
        if (nextH !== last.h) next.h = nextH;
      }
      if (Object.keys(next).length) {
        last = { ...last, ...next };
        onResize(next);
      }
    };
    const up = (ev: PointerEvent) => {
      grip.releasePointerCapture(ev.pointerId);
      grip.removeEventListener("pointermove", move);
      grip.removeEventListener("pointerup", up);
      grip.removeEventListener("pointercancel", up);
    };
    grip.addEventListener("pointermove", move);
    grip.addEventListener("pointerup", up);
    grip.addEventListener("pointercancel", up);
  };

  const nudge = (event: KeyboardEvent<HTMLButtonElement>) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    const vstep = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (!step && !vstep) return;
    event.preventDefault();
    if (step) {
      if (columns) onResize({ span: Math.min(columns, Math.max(1, span + step)) });
      else onResize({ size: SIZES[Math.min(SIZES.length - 1, Math.max(0, sizeIndex + step))] });
    }
    if (vstep) {
      const h = (card.h ?? 0) + vstep;
      onResize({ h: h < 1 ? null : Math.min(MAX_HEIGHT, h) });
    }
  };

  return (
    <div
      ref={(node) => { setNodeRef(node); shellRef.current = node; }}
      style={{ transform: CSS.Translate.toString(transform), transition, ...vars } as CSSProperties}
      className={cn("group/card relative flex min-w-0 flex-col", width, isDragging && "z-20 opacity-60", edit && card.hidden && "opacity-45")}
    >
      {edit && (
        <div className="mb-1.5 flex shrink-0 items-center gap-1 rounded-lg border bg-background/95 px-1.5 py-1 text-xs shadow-sm">
          <button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners} aria-label={`Move ${title}`}
            className="grid h-7 w-7 cursor-grab touch-none place-items-center rounded-md hover:bg-accent active:cursor-grabbing">
            <GripVertical className="h-4 w-4" />
          </button>
          <span className="min-w-0 flex-1 truncate font-medium">{title}{card.hidden ? " · hidden" : ""}</span>
          <PopoverPrimitive.Root>
            <PopoverPrimitive.Trigger asChild>
              <button type="button" aria-label={`Size of ${title}`} title="Size" className="grid h-7 w-7 place-items-center rounded-md hover:bg-accent">
                <Scaling className="h-3.5 w-3.5" />
              </button>
            </PopoverPrimitive.Trigger>
            {/* No portal: it stays inside the admin shell's light/dark scope. */}
            <PopoverPrimitive.Content align="end" sideOffset={4} className="z-50 w-64 space-y-4 rounded-md border bg-popover p-4 text-popover-foreground shadow-md outline-none">
              {columns ? (
                <RangeField label="Width" value={span} min={1} max={columns} text={`${span} of ${columns} ${columns === 1 ? "column" : "columns"}`}
                  ends={["1", String(columns)]} onChange={(v) => onResize({ span: v })} />
              ) : (
                <RangeField label="Size" value={sizeIndex} min={0} max={SIZES.length - 1} text={LABEL[card.size]}
                  ends={["Small", "Full width"]} onChange={(v) => onResize({ size: SIZES[v] })} />
              )}
              <RangeField label="Height" value={card.h ?? 0} min={0} max={MAX_HEIGHT} text={card.h ? `${card.h} ${card.h === 1 ? "row" : "rows"}` : "Fit content"}
                ends={["Fit", `${MAX_HEIGHT} rows`]} onChange={(v) => onResize({ h: v || null })} />
            </PopoverPrimitive.Content>
          </PopoverPrimitive.Root>
          <button type="button" onClick={() => onHide(!card.hidden)} aria-label={card.hidden ? `Show ${title}` : `Hide ${title}`} title={card.hidden ? "Show" : "Hide"}
            className="grid h-7 w-7 place-items-center rounded-md hover:bg-accent">
            {card.hidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
          </button>
          <button type="button" onClick={onRemove} aria-label={`Remove ${title}`} title="Remove" className="grid h-7 w-7 place-items-center rounded-md text-red-600 hover:bg-red-500/10 dark:text-red-400">
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      <div ref={bodyRef} style={heightStyle(card.h)} className={cn("min-h-0 flex-1 [&>*]:h-full", card.h && "overflow-hidden", edit && "pointer-events-none select-none")}>
        {children}
      </div>
      {edit && (
        <button type="button" onPointerDown={startResize} onKeyDown={nudge} aria-label={`Resize ${title} (drag, or arrow keys)`} title="Drag to resize"
          className="absolute -bottom-1.5 -right-1.5 z-10 grid h-6 w-6 cursor-nwse-resize touch-none place-items-center rounded-full border bg-background text-muted-foreground shadow-sm hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <MoveDiagonal2 className="h-3 w-3" />
        </button>
      )}
      {!edit && !pinned && (
        <button type="button" onClick={() => onHide(true)} aria-label={`Hide ${title}`} title="Hide"
          className="absolute -right-2 -top-2 z-10 hidden h-6 w-6 place-items-center rounded-full border bg-background text-muted-foreground opacity-0 shadow-sm transition-opacity hover:text-foreground focus-visible:opacity-100 group-hover/card:opacity-100 md:grid">
          <EyeOff className="h-3 w-3" />
        </button>
      )}
    </div>
  );
}

function RangeField({ label, value, min, max, text, ends, onChange }: {
  label: string; value: number; min: number; max: number; text: string; ends: [string, string]; onChange: (value: number) => void;
}) {
  return (
    <div className="space-y-1.5">
      <p className="flex justify-between text-sm font-medium">{label} <span className="font-normal text-muted-foreground">{text}</span></p>
      <input type="range" value={value} min={min} max={max} step={1} onChange={(e) => onChange(Number(e.target.value))} aria-label={label}
        className="w-full accent-[hsl(var(--primary))]" />
      <div className="flex justify-between text-[10px] text-muted-foreground"><span>{ends[0]}</span><span>{ends[1]}</span></div>
    </div>
  );
}
