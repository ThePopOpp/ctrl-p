"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  closestCenter, DndContext, DragOverlay, KeyboardSensor, PointerSensor, pointerWithin, TouchSensor, useSensor, useSensors,
  type CollisionDetection, type DragEndEvent, type DragOverEvent, type DragStartEvent,
} from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Blocks, Check, Eye, LayoutDashboard, Loader2, MoreHorizontal, Plus, RotateCcw, Settings2, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CARDS } from "@/lib/admin/dashboard/cards";
import { canSeeCard, shortcutFeaturesForRole } from "@/lib/admin/dashboard/features";
import {
  addSection, allCards, copy, findSection, mergeTemplate, moveCardAcross, newest, newId, NEW_SECTION, normalize, patchCard, patchSection, placeCard,
  removeCard, removeSection, reorderCard, reorderSection, resizeCardHeight, resizeCardSize, resizeCardSpan, setSectionColumns, showCardType,
  type Card, type Layout, type Section,
} from "@/lib/admin/dashboard/layout";
import { fetchRemoteLayout, INTRO_KEY, readLocalLayout, saveRemoteLayout, writeLocalLayout } from "@/lib/admin/dashboard/storage";
import { ADMIN_BLANK, ADMIN_CARD_TYPES, ADMIN_STANDARD, QUICK_PICKS, SHORTCUT_TYPE, type AdminCardType } from "@/lib/admin/dashboard/templates";
import { cn } from "@/lib/utils";
import { CardShell, type Resize } from "./card-shell";
import { ShortcutCard } from "./cards";
import { FeaturesPanel, PANEL_ID, type NewItem } from "./features-panel";
import { SectionView } from "./section-view";

// The dashboard engine, ported from Redial/Echo: sections of cards you can
// drag (in Customize), resize, hide, remove, and add from the Features panel
// by dragging onto the page or tapping +. Saved as you go: to this browser
// always, and to your account when the admin_dashboard_layouts table exists.

type AdminLayout = Layout<AdminCardType>;
type AdminCard = Card<AdminCardType>;

type Props = {
  userId: string;
  /** The viewer's role: shortcuts to pages it can't open are left out. */
  role?: string | null;
  renderCard: (card: AdminCard) => ReactNode;
  title: ReactNode;
  description: (edit: boolean) => ReactNode;
  /** Page buttons shown beside Features / Customize. */
  actions?: ReactNode;
  children?: ReactNode;
};

const PRIORITY: Record<string, number> = { card: 0, drop: 1, section: 2 };
const TYPES = ADMIN_CARD_TYPES;
const itemClass = "flex cursor-default select-none items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-none focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50";

const loadInitial = (userId: string): { layout: AdminLayout; fresh: boolean } => {
  const local = readLocalLayout(userId, TYPES);
  return local ? { layout: mergeTemplate(local, ADMIN_STANDARD, TYPES), fresh: false } : { layout: mergeTemplate(copy(ADMIN_STANDARD), ADMIN_STANDARD, TYPES), fresh: true };
};

export function Board(props: Props) {
  // Render after hydration, so the layout kept in this browser can be read.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return <div className="space-y-4">{[0, 1, 2].map((i) => <div key={i} className="h-36 animate-pulse rounded-lg bg-muted/60" />)}</div>;
  return <Inner key={props.userId} {...props} />;
}

function Inner({ userId, role, renderCard, title, description, actions, children }: Props) {
  const [initial] = useState(() => loadInitial(userId));
  const [layout, setLayout] = useState<AdminLayout>(initial.layout);
  const [edit, setEdit] = useState(false);
  const [panel, setPanel] = useState(false);
  const [editBefore, setEditBefore] = useState(false);
  const [target, setTarget] = useState<string>(() => initial.layout.sections.at(-1)?.id ?? NEW_SECTION);
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "local">("idle");
  const [active, setActive] = useState<{ id: string; title: string } | null>(null);
  const [intro, setIntro] = useState(false);
  const saved = useRef(JSON.stringify(initial.layout));
  const touched = useRef(false);

  useEffect(() => {
    try {
      setIntro(initial.fresh && window.localStorage.getItem(INTRO_KEY) !== "1");
    } catch {
      setIntro(initial.fresh);
    }
  }, [initial.fresh]);

  // The copy saved to your account wins if it's newer (another browser).
  useEffect(() => {
    let alive = true;
    fetchRemoteLayout().then(({ stored, layout: raw }) => {
      if (!alive) return;
      if (!stored) {
        if (!initial.fresh) setStatus("local");
        return;
      }
      const remote = normalize(raw, TYPES);
      if (!remote || touched.current) return;
      const local = initial.fresh ? null : initial.layout;
      const pick = newest(local, remote);
      if (pick && pick === remote) {
        const merged = mergeTemplate(remote, ADMIN_STANDARD, TYPES);
        saved.current = JSON.stringify(merged);
        setLayout(merged);
        setIntro(false);
        writeLocalLayout(userId, merged);
      }
    });
    return () => {
      alive = false;
    };
  }, [initial, userId]);

  // Save shortly after each change.
  useEffect(() => {
    const json = JSON.stringify(layout);
    if (json === saved.current) return;
    const timer = setTimeout(async () => {
      setStatus("saving");
      const stamped: AdminLayout = { ...layout, updatedAt: new Date().toISOString() };
      writeLocalLayout(userId, stamped);
      const result = await saveRemoteLayout(stamped);
      saved.current = json;
      setStatus(result.stored ? "saved" : "local");
    }, 800);
    return () => clearTimeout(timer);
  }, [layout, userId]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const update = useCallback((fn: (l: AdminLayout) => AdminLayout) => {
    touched.current = true;
    setLayout((l) => fn(l));
  }, []);

  const shortcuts = shortcutFeaturesForRole(role);
  // Shortcuts pinned before Messages and Reviews moved into Communications keep their old href.
  const LEGACY_HREFS: Record<string, string> = { "/admin/messages": "/admin/communications?tab=messages", "/admin/reviews": "/admin/communications?tab=reviews" };
  const shortcutFor = (card: AdminCard) => {
    const href = card.settings?.href;
    const current = typeof href === "string" ? LEGACY_HREFS[href] ?? href : href;
    return shortcuts.find((s) => s.href === current);
  };
  const titleOf = (card: AdminCard) => (card.type === SHORTCUT_TYPE ? shortcutFor(card)?.title ?? "Shortcut" : CARDS[card.type].title);

  const place = (type: AdminCardType, settings: Record<string, unknown> | undefined, where: string, before?: string) => {
    const meta = CARDS[type];
    const result = placeCard(layout, { type, size: meta.size, repeat: meta.repeat, shortcut: type === SHORTCUT_TYPE, settings }, where, { before });
    if (result.section !== where) setTarget(result.section);
    update(() => result.layout);
  };
  const addCard = (type: AdminCardType, where = target) => place(type, undefined, where);

  // The Features panel turns Customize on while it's open (so every section
  // shows where a card can land), and back off if it was off before.
  const openFeatures = (sectionId?: string) => {
    if (sectionId) setTarget(sectionId);
    if (!panel) setEditBefore(edit);
    setEdit(true);
    setPanel(true);
  };
  const closeFeatures = () => {
    setPanel(false);
    if (!editBefore) setEdit(false);
  };

  // Cards dragged from the panel land on the card or section under the
  // pointer; moving cards already on the page uses the nearest one.
  const collide: CollisionDetection = (args) => {
    if ((args.active.data.current as NewItem | undefined)?.kind !== "new" || !args.pointerCoordinates) return closestCenter(args);
    const kindOf = (id: string | number) => String(args.droppableContainers.find((c) => c.id === id)?.data.current?.kind ?? "");
    return pointerWithin(args).sort((a, b) => (PRIORITY[kindOf(a.id)] ?? 9) - (PRIORITY[kindOf(b.id)] ?? 9)).slice(0, 1);
  };

  const onStart = (e: DragStartEvent) => {
    const item = e.active.data.current as NewItem | undefined;
    const id = String(e.active.id);
    const card = allCards(layout).find((c) => c.id === id);
    const section = layout.sections.find((s) => s.id === id);
    setActive({ id, title: item?.kind === "new" ? item.title : card ? titleOf(card) : section?.title ?? "" });
  };
  const onOver = (e: DragOverEvent) => {
    const { active: a, over } = e;
    if (!over || a.data.current?.kind !== "card") return;
    const overKind = over.data.current?.kind;
    if (overKind === "section") return;
    const targetSpec = overKind === "drop" ? { sectionId: String(over.data.current?.section) } : { overCardId: String(over.id) };
    const from = findSection(layout, String(a.id));
    const to = targetSpec.sectionId ? layout.sections.find((s) => s.id === targetSpec.sectionId) : findSection(layout, String(over.id));
    if (!from || !to || from.id === to.id) return;
    update((l) => moveCardAcross(l, String(a.id), targetSpec));
  };
  const onEnd = (e: DragEndEvent) => {
    setActive(null);
    const { active: a, over } = e;
    const item = a.data.current as NewItem | undefined;
    if (item?.kind === "new") {
      if (!over || droppedOnPanel(e)) return;
      const kind = over.data.current?.kind;
      const section = kind === "section" ? String(over.id) : String(over.data.current?.section ?? "");
      if (!section) return;
      place(item.type, item.settings, section, kind === "card" ? String(over.id) : undefined);
      return;
    }
    if (!over || a.id === over.id) return;
    if (a.data.current?.kind === "section") {
      update((l) => reorderSection(l, String(a.id), String(over.id)));
      return;
    }
    update((l) => reorderCard(l, String(a.id), String(over.id)));
  };

  const resize = (id: string, change: Resize) =>
    update((l) => {
      let next = l;
      if (change.span !== undefined) next = resizeCardSpan(next, id, change.span);
      if (change.size !== undefined) next = resizeCardSize(next, id, change.size);
      if (change.h !== undefined) next = resizeCardHeight(next, id, change.h);
      return next;
    });

  const hiddenSections = layout.sections.filter((s) => s.hidden);
  const hiddenCards = allCards(layout).filter((c) => c.hidden);
  const newSection = () => {
    const id = newId("s");
    update((l) => addSection(l, id));
    setTarget(id);
  };
  const reset = (template: "standard" | "blank") => {
    if (!window.confirm(template === "standard" ? "Reset the dashboard to the Standard layout? Your changes to it will be replaced." : "Start from a blank dashboard? Your current cards will be removed.")) return;
    const next = mergeTemplate(copy(template === "blank" ? ADMIN_BLANK : ADMIN_STANDARD), ADMIN_STANDARD, TYPES);
    update(() => next);
    setTarget(next.sections.at(-1)?.id ?? NEW_SECTION);
    dismissIntro();
  };
  const dismissIntro = () => {
    setIntro(false);
    try {
      window.localStorage.setItem(INTRO_KEY, "1");
    } catch {
      /* ignore */
    }
  };

  const placed = allCards(layout).filter((c) => !c.hidden);
  const blankStart = layout.template === "blank" && placed.length < 3 && !edit;
  const mine = layout.sections.find((s) => s.id === "mine")?.id ?? NEW_SECTION;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          {title}
          <p className="mt-1 max-w-3xl text-sm leading-5 text-muted-foreground">{description(edit)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-auto text-xs text-muted-foreground md:mr-0" aria-live="polite">
            {status === "saving" ? <><Loader2 className="mr-1 inline h-3 w-3 animate-spin" />Saving</>
              : status === "saved" ? <><Check className="mr-1 inline h-3 w-3" />Saved</>
              : status === "local" ? <span title="Saved in this browser. Apply the admin_dashboard_layouts migration to keep it with your account.">Saved on this device</span> : null}
          </span>
          {actions}
          <Button variant={panel ? "default" : "outline"} onClick={() => (panel ? closeFeatures() : openFeatures())}><Blocks className="h-4 w-4" /> Features</Button>
          <Button variant={edit ? "default" : "outline"} onClick={() => { if (edit && panel) setPanel(false); setEdit((v) => !v); }}>
            {edit ? <><Check className="h-4 w-4" /> Done</> : <><Settings2 className="h-4 w-4" /> Customize</>}
          </Button>
          <DropdownMenu.Root modal={false}>
            <DropdownMenu.Trigger asChild>
              <Button variant="ghost" size="icon" aria-label="Layout options"><MoreHorizontal className="h-4 w-4" /></Button>
            </DropdownMenu.Trigger>
            {/* No portal: it stays inside the admin shell's light/dark scope. */}
            <DropdownMenu.Content align="end" sideOffset={4} className="z-50 w-64 rounded-md border bg-popover p-1 text-popover-foreground shadow-md">
              {(hiddenSections.length > 0 || hiddenCards.length > 0) && (
                <DropdownMenu.Group>
                  <DropdownMenu.Label className="px-2 py-1.5 text-xs font-semibold text-muted-foreground">Hidden</DropdownMenu.Label>
                  {hiddenSections.map((s) => (
                    <DropdownMenu.Item key={s.id} className={itemClass} onSelect={() => update((l) => patchSection(l, s.id, { hidden: false }))}><Eye className="h-4 w-4" /> {s.title} (section)</DropdownMenu.Item>
                  ))}
                  {hiddenCards.slice(0, 12).map((c) => (
                    <DropdownMenu.Item key={c.id} className={itemClass} onSelect={() => update((l) => patchCard(l, c.id, { hidden: false }))}><Eye className="h-4 w-4" /> {titleOf(c)}</DropdownMenu.Item>
                  ))}
                  <DropdownMenu.Separator className="-mx-1 my-1 h-px bg-border" />
                </DropdownMenu.Group>
              )}
              <DropdownMenu.Item className={itemClass} onSelect={newSection}><Plus className="h-4 w-4" /> Add a section</DropdownMenu.Item>
              <DropdownMenu.Separator className="-mx-1 my-1 h-px bg-border" />
              <DropdownMenu.Item className={itemClass} onSelect={() => reset("standard")}><LayoutDashboard className="h-4 w-4" /> Reset to Standard</DropdownMenu.Item>
              <DropdownMenu.Item className={itemClass} onSelect={() => reset("blank")}><RotateCcw className="h-4 w-4" /> Start from Blank</DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Root>
        </div>
      </div>

      {intro && !edit && layout.template === "standard" && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-gradient-to-br from-primary/10 to-background px-4 py-3 text-sm">
          <Sparkles className="h-4 w-4 shrink-0 text-primary" />
          <span className="min-w-0 flex-1">This dashboard is now yours to arrange: move, resize, hide or add cards and shortcuts to any admin page. Changes save as you go.</span>
          <Button size="sm" variant="outline" onClick={() => { dismissIntro(); setEdit(true); }}><Settings2 className="h-4 w-4" /> Customize</Button>
          <Button size="sm" variant="ghost" onClick={() => reset("blank")}>Start from Blank</Button>
          <Button size="icon-sm" variant="ghost" onClick={dismissIntro} aria-label="Dismiss"><X className="h-4 w-4" /></Button>
        </div>
      )}

      <DndContext sensors={sensors} collisionDetection={collide} onDragStart={onStart} onDragOver={onOver} onDragEnd={onEnd} onDragCancel={() => setActive(null)}>
        {blankStart && (
          <section className="rounded-lg border bg-gradient-to-br from-primary/5 to-background p-5">
            <p className="flex items-center gap-2 font-semibold"><Sparkles className="h-4 w-4 text-primary" /> Build your dashboard</p>
            <p className="mt-1 text-sm text-muted-foreground">Tap what you want to see, or open Features and drag cards and admin pages onto the page.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {QUICK_PICKS.filter((t) => !allCards(layout).some((c) => c.type === t)).map((t) => {
                const meta = CARDS[t];
                return <Button key={t} variant="outline" size="sm" onClick={() => addCard(t, mine)}><meta.icon className="h-4 w-4" /> {meta.title}</Button>;
              })}
              <Button size="sm" onClick={() => openFeatures(mine === NEW_SECTION ? undefined : mine)}><Plus className="h-4 w-4" /> More cards</Button>
            </div>
          </section>
        )}

        <SortableContext items={layout.sections.map((s) => s.id)} strategy={verticalListSortingStrategy}>
          <div className="space-y-5">
            {layout.sections.map((s) => (
              <SectionView key={s.id} section={s as Section} edit={edit}
                onChange={(patch) => update((l) => patchSection(l, s.id, patch as Partial<Section<AdminCardType>>))}
                onColumns={(columns) => update((l) => setSectionColumns(l, s.id, columns))}
                onAdd={() => openFeatures(s.id)}
                onRemove={() => {
                  if (s.cards.length && !window.confirm(`Delete the section "${s.title}" and its ${s.cards.length} cards?`)) return;
                  update((l) => removeSection(l, s.id));
                }}>
                {s.cards.filter((c) => (c.type === SHORTCUT_TYPE || canSeeCard(role, c.type)) && (edit || (!c.hidden && (c.type !== SHORTCUT_TYPE || !!shortcutFor(c))))).map((c) => (
                  <CardShell key={c.id} card={c} title={titleOf(c)} sectionId={s.id} style={s.style} columns={s.columns} edit={edit}
                    onResize={(change) => resize(c.id, change)}
                    onHide={(hidden) => update((l) => patchCard(l, c.id, { hidden }))}
                    onRemove={() => update((l) => removeCard(l, c.id))}>
                    {c.type === SHORTCUT_TYPE ? <ShortcutCard shortcut={shortcutFor(c)} /> : renderCard(c)}
                  </CardShell>
                ))}
              </SectionView>
            ))}
          </div>
        </SortableContext>
        <DragOverlay zIndex={80}>
          {active ? <div className="w-max rounded-lg border bg-background px-3 py-2 text-sm font-medium text-foreground shadow-lg">{active.title}</div> : null}
        </DragOverlay>

        <FeaturesPanel open={panel} onOpenChange={(o) => (o ? openFeatures() : closeFeatures())} layout={layout} shortcuts={shortcuts} canSee={(type) => canSeeCard(role, type)}
          target={target} onTarget={setTarget} onAdd={(t, settings) => place(t, settings, target)} onShow={(t) => update((l) => showCardType(l, t))} />
      </DndContext>

      {edit && (
        <Button variant="outline" className={cn("w-full border-dashed")} onClick={newSection}><Plus className="h-4 w-4" /> Add a section</Button>
      )}
      {children}
    </div>
  );
}

// Dropping back onto the panel (it sits over the right of the page) adds nothing.
function droppedOnPanel(e: DragEndEvent) {
  const start = e.activatorEvent as PointerEvent | TouchEvent | KeyboardEvent | null;
  if (!start) return false;
  const point = "touches" in start ? start.touches[0] ?? start.changedTouches[0] : "clientX" in start ? start : null;
  if (!point) return false;
  const x = point.clientX + e.delta.x;
  const y = point.clientY + e.delta.y;
  return document.elementsFromPoint(x, y).some((el) => el.closest(`[data-panel="${PANEL_ID}"]`));
}
