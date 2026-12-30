"use client";

import type { CSSProperties, ReactNode } from "react";
import { useDroppable } from "@dnd-kit/core";
import { horizontalListSortingStrategy, rectSortingStrategy, SortableContext, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ChevronDown, Columns3, EyeOff, GripVertical, LayoutGrid, Minus, Plus, Rows3, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MAX_COLUMNS, mediumColumns, type Section } from "@/lib/admin/dashboard/layout";
import { cn } from "@/lib/utils";
import { SlideRow } from "./slide-row";

// A section (ported from Echo): its header (title, collapse, hide; in
// Customize also rename, row or grid, cards per row, delete and a drag handle)
// and its cards, in one row that slides sideways or in a grid.

export function SectionView({ section, edit, children, onChange, onColumns, onRemove, onAdd }: {
  section: Section; edit: boolean; children: ReactNode;
  onChange: (patch: Partial<Section>) => void; onColumns: (columns: number | undefined) => void; onRemove: () => void; onAdd: () => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: section.id, data: { kind: "section" }, disabled: !edit,
  });
  const { setNodeRef: setDropRef, isOver } = useDroppable({ id: `drop:${section.id}`, data: { kind: "drop", section: section.id }, disabled: !edit });
  const visible = edit ? section.cards : section.cards.filter((c) => !c.hidden);
  if (!edit && (section.hidden || !visible.length)) return null;
  const ids = section.cards.map((c) => c.id);
  const cols = section.columns;
  // Above 6 per row the tiles get too narrow for their labels, so the full count
  // only applies on very wide screens (2xl).
  const vars = cols ? { "--cols": cols, "--cols-xl": Math.min(6, cols), "--cols-md": mediumColumns(cols), "--cols-sm": Math.min(2, cols) } : {};

  return (
    <section
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition, ...vars } as CSSProperties}
      aria-label={section.title}
      className={cn("space-y-2.5", isDragging && "relative z-30 opacity-70", edit && "rounded-xl border border-dashed p-3", edit && section.hidden && "opacity-50")}
    >
      <header className="flex min-h-8 flex-wrap items-center gap-1.5">
        {edit && (
          <button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners} aria-label={`Move section ${section.title}`}
            className="grid h-7 w-7 cursor-grab touch-none place-items-center rounded-md hover:bg-accent active:cursor-grabbing"><GripVertical className="h-4 w-4" /></button>
        )}
        {edit ? (
          <Input value={section.title} onChange={(e) => onChange({ title: e.target.value.slice(0, 60) })} aria-label="Section name" className="h-8 max-w-56 text-sm font-semibold" />
        ) : (
          <button type="button" onClick={() => onChange({ collapsed: !section.collapsed })} aria-expanded={!section.collapsed}
            className="flex items-center gap-1 text-sm font-semibold tracking-tight text-muted-foreground hover:text-foreground">
            {section.title}<ChevronDown className={cn("h-4 w-4 transition-transform", section.collapsed && "-rotate-90")} />
          </button>
        )}
        <span className="flex-1" />
        {edit ? (
          <>
            <div className="flex rounded-lg border p-0.5" role="radiogroup" aria-label="Layout">
              <button type="button" role="radio" aria-checked={section.style === "row"} onClick={() => onChange({ style: "row" })} title="One row that slides" aria-label="Row"
                className={cn("grid h-7 w-7 place-items-center rounded-md", section.style === "row" ? "bg-accent text-foreground" : "text-muted-foreground")}><Columns3 className="h-3.5 w-3.5" /></button>
              <button type="button" role="radio" aria-checked={section.style === "grid"} onClick={() => onChange({ style: "grid" })} title="Grid" aria-label="Grid"
                className={cn("grid h-7 w-7 place-items-center rounded-md", section.style === "grid" ? "bg-accent text-foreground" : "text-muted-foreground")}><LayoutGrid className="h-3.5 w-3.5" /></button>
            </div>
            <Columns value={section.columns} onChange={onColumns} />
            <Button variant="ghost" size="sm" onClick={() => onChange({ hidden: !section.hidden })}>{section.hidden ? "Show" : "Hide"}</Button>
            <Button variant="ghost" size="icon-sm" onClick={onRemove} aria-label={`Delete section ${section.title}`} title="Delete section" className="text-red-600 dark:text-red-400"><Trash2 className="h-4 w-4" /></Button>
          </>
        ) : (
          <Button variant="ghost" size="icon-sm" onClick={() => onChange({ hidden: true })} aria-label={`Hide ${section.title}`} title="Hide section"
            className="text-muted-foreground opacity-60 hover:opacity-100"><EyeOff className="h-4 w-4" /></Button>
        )}
      </header>

      {!section.collapsed && (
        <div ref={setDropRef} className={cn(edit && isOver && "rounded-xl bg-primary/5 ring-2 ring-primary/30")}>
          <SortableContext items={ids} strategy={section.style === "row" ? horizontalListSortingStrategy : rectSortingStrategy}>
            {section.style === "row" ? (
              <SlideRow label={section.title}>{children}{edit && <AddTile onAdd={onAdd} row />}</SlideRow>
            ) : (
              <div
                className={cn(
                  "grid gap-3",
                  cols
                    ? "grid-cols-1 sm:[grid-template-columns:repeat(var(--cols-sm),minmax(0,1fr))] md:[grid-template-columns:repeat(var(--cols-md),minmax(0,1fr))] xl:[grid-template-columns:repeat(var(--cols-xl),minmax(0,1fr))] 2xl:[grid-template-columns:repeat(var(--cols),minmax(0,1fr))]"
                    : "grid-cols-2 sm:grid-cols-6 lg:grid-cols-12",
                )}
              >
                {children}
                {edit && <AddTile onAdd={onAdd} fixedColumns={Boolean(cols)} />}
              </div>
            )}
          </SortableContext>
        </div>
      )}
      {edit && !section.collapsed && !section.cards.length && <p className="text-xs text-muted-foreground"><Rows3 className="mr-1 inline h-3.5 w-3.5" />Drag cards here, or add one.</p>}
    </section>
  );
}

// Cards per row on wide screens: Auto (each card's own size) or 1 to MAX_COLUMNS.
function Columns({ value, onChange }: { value?: number; onChange: (v: number | undefined) => void }) {
  const down = () => onChange(!value ? MAX_COLUMNS : value > 1 ? value - 1 : undefined);
  const up = () => onChange(!value ? 1 : value < MAX_COLUMNS ? value + 1 : undefined);
  return (
    <div className="flex items-center rounded-lg border p-0.5" role="group" aria-label="Cards per row" title="Cards per row on wide screens">
      <button type="button" onClick={down} aria-label="Fewer cards per row" className="grid h-7 w-7 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"><Minus className="h-3.5 w-3.5" /></button>
      <span className="min-w-[4.5rem] text-center text-xs tabular-nums" aria-live="polite">{value ? `${value} per row` : "Auto"}</span>
      <button type="button" onClick={up} aria-label="More cards per row" className="grid h-7 w-7 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"><Plus className="h-3.5 w-3.5" /></button>
    </div>
  );
}

function AddTile({ onAdd, row, fixedColumns }: { onAdd: () => void; row?: boolean; fixedColumns?: boolean }) {
  return (
    <button type="button" onClick={onAdd}
      className={cn("flex min-h-24 flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed text-sm text-muted-foreground hover:border-primary/50 hover:text-foreground",
        row ? "w-40 shrink-0 snap-start" : fixedColumns ? "" : "col-span-1 sm:col-span-2")}>
      <Plus className="h-5 w-5" /> Add card
    </button>
  );
}
