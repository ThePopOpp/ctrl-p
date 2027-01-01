"use client";

import { useState, type ReactNode } from "react";
import { useDraggable } from "@dnd-kit/core";
import { Check, GripVertical, Plus, Search } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CARDS, CATEGORIES, CATEGORY_ICON } from "@/lib/admin/dashboard/cards";
import type { AdminFeature } from "@/lib/admin/dashboard/features";
import { allCards, NEW_SECTION, type Layout } from "@/lib/admin/dashboard/layout";
import { ADMIN_CARD_TYPES, SHORTCUT_TYPE, type AdminCardType } from "@/lib/admin/dashboard/templates";
import { cn } from "@/lib/utils";
import { DockPanel } from "./dock-panel";

// "Features" (from Echo): every card and every admin page the dashboard can
// show, in a docked side panel that leaves the dashboard usable beside it.
// Drag one onto any section (or between cards), or tap + to add it to the
// section picked at the bottom. One-of-a-kind cards say "Added" (or "Show").

export const PANEL_ID = "dashboard-features";

/** What's being dragged out of the panel. */
export type NewItem = { kind: "new"; type: AdminCardType; title: string; settings?: Record<string, unknown> };

export function FeaturesPanel({ open, onOpenChange, layout, shortcuts, canSee = () => true, target, onTarget, onAdd, onShow }: {
  open: boolean; onOpenChange: (open: boolean) => void; layout: Layout<AdminCardType>; shortcuts: AdminFeature[];
  /** Cards this viewer's role may add (the page behind them is open to it). */
  canSee?: (type: AdminCardType) => boolean;
  target: string; onTarget: (id: string) => void;
  onAdd: (type: AdminCardType, settings?: Record<string, unknown>) => void; onShow: (type: AdminCardType) => void;
}) {
  const [tab, setTab] = useState<"cards" | "features">("cards");
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("All");
  const cards = allCards(layout);
  const placed = new Map(cards.map((c) => [c.type, c] as const));
  const linked = new Set(cards.filter((c) => c.type === SHORTCUT_TYPE).map((c) => String(c.settings?.href ?? "")));
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const match = (value: string) => words.every((w) => value.toLowerCase().includes(w));

  const cardList = ADMIN_CARD_TYPES.filter((t) => t !== SHORTCUT_TYPE && canSee(t) && (cat === "All" || CARDS[t].category === cat) && match(`${CARDS[t].title} ${CARDS[t].what} ${CARDS[t].category}`));
  const groups = [...new Set(shortcuts.map((s) => s.group))];
  const shortcutList = shortcuts.filter((s) => (cat === "All" || s.group === cat) && match(`${s.title} ${s.what} ${s.group}`));
  const chips: readonly string[] = tab === "cards" ? CATEGORIES : groups;

  return (
    <DockPanel open={open} onOpenChange={onOpenChange} id={PANEL_ID} docked defaultWidth={420} minWidth={340}
      title="Features" description="Drag a card or an admin page onto your dashboard, or tap + to add it."
      footer={
        <label className="flex items-center gap-2">
          <span className="shrink-0 text-sm text-muted-foreground">Tap + adds to</span>
          <select value={target} onChange={(e) => onTarget(e.target.value)} aria-label="Section to add to"
            className="h-9 min-w-0 flex-1 rounded-md border border-input bg-background px-2 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring">
            {layout.sections.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
            <option value={NEW_SECTION}>A new section</option>
          </select>
        </label>
      }>
      <div className="grid grid-cols-2 rounded-lg border p-0.5" role="tablist" aria-label="Show">
        {(["cards", "features"] as const).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => { setTab(t); setCat("All"); }}
            className={cn("rounded-md py-1.5 text-sm font-medium", tab === t ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:text-foreground")}>
            {t === "cards" ? "Cards" : "Admin features"}
          </button>
        ))}
      </div>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tab === "cards" ? "Search cards" : "Search admin features"} aria-label="Search" className="pl-9" />
      </div>
      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
        {["All", ...chips].map((c) => {
          const Icon = tab === "cards" && c !== "All" ? CATEGORY_ICON[c as keyof typeof CATEGORY_ICON] : null;
          return (
            <button key={c} type="button" onClick={() => setCat(c)} aria-pressed={cat === c}
              className={cn("flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs", cat === c ? "border-foreground bg-foreground text-background" : "text-muted-foreground hover:text-foreground")}>
              {Icon && <Icon className="h-3.5 w-3.5" />}{c}
            </button>
          );
        })}
      </div>

      {tab === "cards" ? (
        <div className="grid gap-2">
          {cardList.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">No card matches.</p>}
          {cardList.map((t) => {
            const meta = CARDS[t];
            const on = placed.get(t);
            const added = !!on && !meta.repeat;
            return (
              <Row key={t} id={`new:${t}`} item={{ kind: "new", type: t, title: meta.title }} icon={meta.icon} title={meta.title} what={meta.what} badge={meta.category} locked={added}>
                {added ? (
                  on!.hidden ? <Button size="sm" variant="outline" onClick={() => onShow(t)}>Show</Button>
                    : <span className="inline-flex shrink-0 items-center gap-1 self-center text-xs text-muted-foreground"><Check className="h-3.5 w-3.5" /> Added</span>
                ) : (
                  <Button size="icon-sm" variant="outline" className="self-center" onClick={() => onAdd(t)} aria-label={`Add ${meta.title}`}><Plus className="h-4 w-4" /></Button>
                )}
              </Row>
            );
          })}
        </div>
      ) : (
        <div className="grid gap-2">
          {shortcutList.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">No feature matches.</p>}
          {shortcutList.map((s) => {
            const added = linked.has(s.href);
            const settings = { href: s.href };
            return (
              <Row key={s.href} id={`new:${SHORTCUT_TYPE}:${s.href}`} item={{ kind: "new", type: SHORTCUT_TYPE, title: s.title, settings }}
                icon={s.icon} title={s.title} what={s.what} badge={s.group} locked={added}>
                {added ? <span className="inline-flex shrink-0 items-center gap-1 self-center text-xs text-muted-foreground"><Check className="h-3.5 w-3.5" /> Added</span>
                  : <Button size="icon-sm" variant="outline" className="self-center" onClick={() => onAdd(SHORTCUT_TYPE, settings)} aria-label={`Add a shortcut to ${s.title}`}><Plus className="h-4 w-4" /></Button>}
              </Row>
            );
          })}
        </div>
      )}
    </DockPanel>
  );
}

// One draggable row. Already-added one-of-a-kind cards can't be dragged.
function Row({ id, item, icon: Icon, title, what, badge, locked, children }: {
  id: string; item: NewItem; icon: LucideIcon; title: string; what?: string; badge: string; locked: boolean; children: ReactNode;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id, data: item, disabled: locked });
  return (
    <div ref={setNodeRef} {...attributes} {...listeners} aria-roledescription="Draggable card"
      className={cn("flex touch-manipulation gap-3 rounded-lg border bg-card p-3 outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
        !locked && "cursor-grab hover:border-primary/50 active:cursor-grabbing", isDragging && "opacity-40")}>
      {!locked && <GripVertical className="-ml-1 h-4 w-4 shrink-0 self-center text-muted-foreground" />}
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-secondary"><Icon className="h-4 w-4" /></span>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-sm font-medium">{title}<Badge variant="outline" className="h-4 px-1 text-[10px] font-normal">{badge}</Badge></p>
        {what && <p className="line-clamp-2 text-xs text-muted-foreground">{what}</p>}
      </div>
      {/* Enter on the buttons shouldn't also start a keyboard drag. */}
      <span className="flex shrink-0 self-center" onKeyDown={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>{children}</span>
    </div>
  );
}
