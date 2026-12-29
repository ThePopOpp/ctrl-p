"use client";

// Small building blocks shared by the product editor's tabs.

import { useId, useState, type ReactNode } from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Braces, GripVertical, Plus, Trash2, X } from "lucide-react";

import { SelectField } from "@/components/admin/pipeline/pipeline-ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

import { jsonError, type Structured } from "./model";

export function Section({ title, description, action, children, className }: { title: string; description?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-xl border bg-card", className)} aria-label={title}>
      <header className="flex flex-wrap items-start justify-between gap-2 border-b px-4 py-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">{title}</h2>
          {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
        </div>
        {action}
      </header>
      <div className="space-y-4 p-4">{children}</div>
    </section>
  );
}

/** A labelled control. `htmlFor` ties the label to an id'd control; otherwise the label wraps it. */
export function Field({ label, hint, htmlFor, children, className, error }: { label: string; hint?: ReactNode; htmlFor?: string; children: ReactNode; className?: string; error?: string | null }) {
  const body = (
    <>
      {children}
      {error ? <span className="mt-1 block text-[11px] text-destructive">{error}</span> : hint ? <span className="mt-1 block text-[11px] text-muted-foreground">{hint}</span> : null}
    </>
  );
  if (htmlFor) {
    return (
      <div className={className}>
        <label htmlFor={htmlFor} className="mb-1.5 block text-xs font-medium text-muted-foreground">{label}</label>
        {body}
      </div>
    );
  }
  return (
    <label className={cn("block", className)}>
      <span className="mb-1.5 block text-xs font-medium text-muted-foreground">{label}</span>
      {body}
    </label>
  );
}

export function TextInput({ label, value, onChange, hint, placeholder, className, type = "text", inputMode, prefix, suffix, maxLength, error }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: ReactNode;
  placeholder?: string;
  className?: string;
  type?: string;
  inputMode?: "decimal" | "numeric" | "text" | "url";
  prefix?: string;
  suffix?: string;
  maxLength?: number;
  error?: string | null;
}) {
  return (
    <Field label={label} hint={hint} className={className} error={error}>
      <span className="relative block">
        {prefix && <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">{prefix}</span>}
        <Input
          type={type}
          inputMode={inputMode}
          value={value}
          placeholder={placeholder}
          maxLength={maxLength}
          aria-invalid={error ? true : undefined}
          onChange={(event) => onChange(event.target.value)}
          className={cn(prefix && "pl-6", suffix && "pr-10")}
        />
        {suffix && <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">{suffix}</span>}
      </span>
    </Field>
  );
}

export function NumberInput(props: Omit<Parameters<typeof TextInput>[0], "type" | "inputMode">) {
  const n = props.value.trim() ? Number(props.value.replace(/[$,]/g, "")) : 0;
  return <TextInput {...props} inputMode="decimal" error={props.error ?? (Number.isFinite(n) ? null : "Enter a number")} />;
}

export function Select({ label, value, onChange, options, hint, className }: { label: string; value: string; onChange: (value: string) => void; options: { value: string; label: string }[]; hint?: ReactNode; className?: string }) {
  return (
    <Field label={label} hint={hint} className={className}>
      <SelectField value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </SelectField>
    </Field>
  );
}

/** An accessible on/off switch with a label and optional description. */
export function Toggle({ checked, onChange, label, description, disabled }: { checked: boolean; onChange: (value: boolean) => void; label: string; description?: ReactNode; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <label htmlFor={id} className="text-sm font-medium">{label}</label>
        {description && <p className="text-xs text-muted-foreground">{description}</p>}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-50",
          checked ? "border-primary bg-primary" : "border-input bg-muted",
        )}
      >
        <span className={cn("inline-block h-3.5 w-3.5 rounded-full bg-background shadow transition-transform", checked ? "translate-x-[18px]" : "translate-x-0.5")} />
      </button>
    </div>
  );
}

/** Tag-style list input: Enter or comma adds, Backspace on empty removes the last. */
export function ChipsInput({ label, value, onChange, placeholder, hint, suggestions }: { label: string; value: string[]; onChange: (value: string[]) => void; placeholder?: string; hint?: ReactNode; suggestions?: string[] }) {
  const [draft, setDraft] = useState("");
  const id = useId();
  const listId = `${id}-list`;
  const add = (text: string) => {
    const parts = text.split(",").map((t) => t.trim()).filter(Boolean);
    if (!parts.length) return;
    onChange([...new Set([...value, ...parts])]);
    setDraft("");
  };
  return (
    <Field label={label} hint={hint} htmlFor={id}>
      <div className="flex min-h-9 flex-wrap items-center gap-1.5 rounded-md border border-input bg-background px-2 py-1 shadow-sm focus-within:ring-1 focus-within:ring-ring">
        {value.map((chip) => (
          <span key={chip} className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-xs">
            {chip}
            <button type="button" aria-label={`Remove ${chip}`} className="rounded-full text-muted-foreground hover:text-foreground" onClick={() => onChange(value.filter((v) => v !== chip))}>
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
        <input
          id={id}
          list={suggestions?.length ? listId : undefined}
          value={draft}
          placeholder={value.length ? "" : placeholder}
          onChange={(event) => {
            if (event.target.value.endsWith(",")) add(event.target.value);
            else setDraft(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              add(draft);
            } else if (event.key === "Backspace" && !draft && value.length) {
              onChange(value.slice(0, -1));
            }
          }}
          onBlur={() => add(draft)}
          className="h-7 min-w-[8rem] flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        />
        {suggestions?.length ? (
          <datalist id={listId}>
            {suggestions.map((s) => <option key={s} value={s} />)}
          </datalist>
        ) : null}
      </div>
    </Field>
  );
}

/** Live character count with a target (search titles, descriptions). */
export function CharCount({ value, ideal, max }: { value: string; ideal: number; max: number }) {
  const n = value.length;
  const tone = n === 0 ? "text-muted-foreground" : n <= ideal ? "text-emerald-700 dark:text-emerald-300" : n <= max ? "text-amber-700 dark:text-amber-300" : "text-destructive";
  return <span className={cn("tabular-nums", tone)}>{n}/{ideal}</span>;
}

// ─── Sortable list ───────────────────────────────────────────────────────────

function SortableItem({ id, children, label }: { id: string; label: string; children: (handle: ReactNode) => ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });
  const handle = (
    <button
      type="button"
      ref={setActivatorNodeRef}
      {...attributes}
      {...listeners}
      aria-label={`Reorder ${label}`}
      className="mt-1.5 grid h-7 w-6 shrink-0 cursor-grab place-items-center rounded text-muted-foreground hover:bg-accent hover:text-foreground active:cursor-grabbing"
    >
      <GripVertical className="h-4 w-4" />
    </button>
  );
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={cn("relative", isDragging && "z-10 opacity-80")}>
      {children(handle)}
    </div>
  );
}

/** Drag (mouse, touch or keyboard: Space then arrows) to reorder. */
export function SortableList<T extends { id: string }>({ items, onChange, children, className, itemLabel = (_, i) => `item ${i + 1}` }: {
  items: T[];
  onChange: (items: T[]) => void;
  children: (item: T, index: number, handle: ReactNode) => ReactNode;
  className?: string;
  itemLabel?: (item: T, index: number) => string;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const onDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const from = items.findIndex((i) => i.id === active.id);
    const to = items.findIndex((i) => i.id === over.id);
    if (from < 0 || to < 0) return;
    onChange(arrayMove(items, from, to));
  };
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={items.map((i) => i.id)} strategy={verticalListSortingStrategy}>
        <div className={className}>
          {items.map((item, index) => (
            <SortableItem key={item.id} id={item.id} label={itemLabel(item, index)}>
              {(handle) => children(item, index, handle)}
            </SortableItem>
          ))}
        </div>
      </SortableContext>
    </DndContext>
  );
}

// ─── Row list editor ─────────────────────────────────────────────────────────

export type Column<T> = {
  key: keyof T & string;
  label: string;
  placeholder?: string;
  className?: string;
  kind?: "text" | "number" | "textarea" | "select";
  options?: { value: string; label: string }[];
  prefix?: string;
};

/** Repeatable rows with drag-to-reorder, add and remove. No raw JSON. */
export function RowListEditor<T extends { id: string }>({ rows, onChange, columns, blank, addLabel, empty, itemName }: {
  rows: T[];
  onChange: (rows: T[]) => void;
  columns: Column<T>[];
  blank: () => T;
  addLabel: string;
  empty?: string;
  itemName: string;
}) {
  const update = (id: string, key: keyof T, value: string) => onChange(rows.map((r) => (r.id === id ? { ...r, [key]: value } : r)));
  return (
    <div className="space-y-2">
      {rows.length === 0 && empty && <p className="rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">{empty}</p>}
      <SortableList
        items={rows}
        onChange={onChange}
        className="space-y-2"
        itemLabel={(row, i) => `${itemName} ${i + 1}${String((row as Record<string, unknown>)[columns[0].key] ?? "") ? `, ${String((row as Record<string, unknown>)[columns[0].key])}` : ""}`}
      >
        {(row, index, handle) => (
          <div className="flex items-start gap-1.5 rounded-lg border bg-background/60 p-2">
            {handle}
            <div className="grid min-w-0 flex-1 grid-cols-1 gap-2 sm:grid-cols-12">
              {columns.map((col) => {
                const value = String((row as Record<string, unknown>)[col.key] ?? "");
                const aria = `${itemName} ${index + 1} ${col.label}`;
                const common = { "aria-label": aria, placeholder: col.placeholder ?? col.label };
                return (
                  <div key={col.key} className={cn("min-w-0", col.className ?? "sm:col-span-3")}>
                    {index === 0 && <span className="mb-1 hidden text-[10px] font-medium uppercase tracking-wide text-muted-foreground sm:block">{col.label}</span>}
                    {col.kind === "textarea" ? (
                      <Textarea {...common} rows={2} value={value} onChange={(e) => update(row.id, col.key, e.target.value)} className="min-h-[60px] text-sm" />
                    ) : col.kind === "select" ? (
                      <SelectField aria-label={aria} value={value} onChange={(e) => update(row.id, col.key, e.target.value)}>
                        {(col.options ?? []).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </SelectField>
                    ) : (
                      <span className="relative block">
                        {col.prefix && <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">{col.prefix}</span>}
                        <Input {...common} inputMode={col.kind === "number" ? "decimal" : undefined} value={value} onChange={(e) => update(row.id, col.key, e.target.value)} className={cn(col.prefix && "pl-5")} />
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
            <Button type="button" variant="ghost" size="icon-sm" className={cn("shrink-0", index === 0 && "sm:mt-5")} aria-label={`Remove ${itemName} ${index + 1}`} onClick={() => onChange(rows.filter((r) => r.id !== row.id))}>
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        )}
      </SortableList>
      <Button type="button" variant="outline" size="sm" onClick={() => onChange([...rows, blank()])}>
        <Plus className="h-3.5 w-3.5" /> {addLabel}
      </Button>
    </div>
  );
}

/** A Structured<T> field: rows when recognized, otherwise a notice pointing to Advanced. */
export function StructuredRows<T extends { id: string }>({ field, onChange, onConvert, onOpenAdvanced, ...rest }: {
  field: Structured<T>;
  onChange: (field: Structured<T>) => void;
  onConvert?: () => void;
  onOpenAdvanced: () => void;
  columns: Column<T>[];
  blank: () => T;
  addLabel: string;
  empty?: string;
  itemName: string;
}) {
  if (field.mode === "raw") return <RawNotice onConvert={onConvert} onOpenAdvanced={onOpenAdvanced} />;
  return <RowListEditor rows={field.rows} onChange={(rows) => onChange({ ...field, rows })} {...rest} />;
}

export function RawNotice({ onConvert, onOpenAdvanced }: { onConvert?: () => void; onOpenAdvanced: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-xs">
      <Braces className="h-4 w-4 shrink-0 text-amber-600" />
      <span className="min-w-0 flex-1">This field is stored in a shape the editor doesn&apos;t recognize, so it&apos;s kept exactly as it is. Edit it as JSON in Advanced{onConvert ? ", or convert it to rows" : ""}.</span>
      <Button type="button" size="xs" variant="outline" onClick={onOpenAdvanced}>Open in Advanced</Button>
      {onConvert && <Button type="button" size="xs" variant="outline" onClick={onConvert}>Convert to rows</Button>}
    </div>
  );
}

/** A validated JSON textarea. */
export function JsonTextarea({ label, value, onChange, hint, rows = 6 }: { label: string; value: string; onChange: (value: string) => void; hint?: ReactNode; rows?: number }) {
  const id = useId();
  const error = jsonError(value);
  return (
    <Field label={label} htmlFor={id} hint={hint} error={error ? `Invalid JSON: ${error}` : null}>
      <Textarea
        id={id}
        rows={rows}
        spellCheck={false}
        value={value}
        aria-invalid={error ? true : undefined}
        onChange={(event) => onChange(event.target.value)}
        className={cn("font-mono text-xs", error && "border-destructive focus-visible:ring-destructive")}
      />
    </Field>
  );
}

/** A simple list of strings with reorder (tips, notes). */
export function StringList({ items, onChange, placeholder, addLabel, itemName }: { items: string[]; onChange: (items: string[]) => void; placeholder: string; addLabel: string; itemName: string }) {
  const [ids] = useState(() => new Map<number, string>());
  const rows = items.map((text, i) => {
    if (!ids.has(i)) ids.set(i, `s-${i}-${Math.random().toString(36).slice(2, 7)}`);
    return { id: ids.get(i) as string, text };
  });
  return (
    <RowListEditor
      rows={rows}
      onChange={(next) => onChange(next.map((r) => r.text))}
      columns={[{ key: "text", label: itemName, placeholder, className: "sm:col-span-12" }]}
      blank={() => ({ id: `s-new-${Math.random().toString(36).slice(2, 9)}`, text: "" })}
      addLabel={addLabel}
      itemName={itemName}
    />
  );
}
