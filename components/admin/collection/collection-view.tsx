"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import dynamic from "next/dynamic";
import {
  ArrowDown,
  ArrowDownUp,
  ArrowUp,
  ArrowUpDown,
  CalendarDays,
  ChartColumnBig,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Eye,
  Kanban,
  LayoutGrid,
  List,
  Map as MapIcon,
  ListFilter,
  Loader2,
  MoreHorizontal,
  RefreshCw,
  Search,
  Table2,
  X,
  type LucideIcon,
} from "lucide-react";

import { QuickActionBar } from "@/components/admin/collection/quick-action-bar";
import { CollectionCalendar } from "@/components/admin/collection/collection-calendar";
import { useColumnWidths } from "@/components/admin/collection/column-resize";
import type { CollectionMapViewProps } from "@/components/admin/collection/collection-map";
import type { CollectionMap } from "@/components/admin/collection/geo";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

// One layout for every admin list (ported from Echo's CollectionView onto
// Ctrl+P's Radix components): search, grouped filter chips, a sort menu and
// sortable table headers, and six views (list, table, cards, board,
// calendar, map), plus optional stat tiles (`stats`) the user can hide. Every row has a checkbox (shift-click ticks a range, Esc
// clears); ticking rows brings up the quick-action bar. Clicking a row (or a
// map pin) opens its preview in a side sheet. The view and sort are remembered
// per collection in this browser, and search / filters / sort / view are
// mirrored to the URL so a filtered list can be bookmarked or shared.
//
// Render it client-side only (every admin page sits behind the auth check):
// the first render reads localStorage and the URL.
//
// Views appear when their props are given: list, table (`columns`) and cards
// always; board with `boards`; calendar with `dates`; map with `map`. Pass
// `views` to limit or order them, `defaultView` to pick the first one.
//
// ─── Minimal consumer ─────────────────────────────────────────────────────────
//
//   "use client";
//   import { CheckCircle2, Trash2 } from "lucide-react";
//   import { CollectionView, useCollectionData, joinAddress, type CollectionColumn } from "@/components/admin/collection/collection-view";
//   import { DetailList, IconTile } from "@/components/admin/collection/kit";
//   import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
//
//   type Customer = { id: string; name: string; email: string | null; status: "lead" | "active" | "past";
//     city: string | null; state: string | null; street: string | null; zip: string | null;
//     lat: number | null; lng: number | null; next_call_at: string | null; created_at: string };
//
//   const columns: CollectionColumn<Customer>[] = [
//     { id: "name", label: "Name", cell: (r) => r.name, sort: (r) => r.name },
//     { id: "status", label: "Status", cell: (r) => r.status, sort: (r) => r.status },
//     { id: "created", label: "Created", cell: (r) => new Date(r.created_at).toLocaleDateString(), sort: (r) => r.created_at },
//   ];
//
//   export function CustomersPage() {
//     const data = useCollectionData(async () => {
//       const { data, error } = await getSupabaseBrowserClient()!.from("customers").select("*").order("created_at", { ascending: false });
//       if (error) throw error;
//       return data as Customer[];
//     });
//     return (
//       <CollectionView<Customer>
//         {...data.collection}                       // items, loading, error, onRetry
//         storageKey="customers"                     // remembers view + sort; also the column-width key
//         noun={["customer", "customers"]}
//         getId={(r) => r.id}
//         title={(r) => r.name}
//         subtitle={(r) => r.email}
//         media={() => <IconTile icon={CheckCircle2} />}
//         badge={(r) => <span className="rounded-full bg-muted px-2 text-[11px]">{r.status}</span>}
//         searchText={(r) => [r.name, r.email, r.city].filter(Boolean).join(" ")}
//         columns={columns}                          // table (and Sort menu)
//         defaultSort={{ id: "created", dir: "desc" }}
//         filters={[{ id: "lead", label: "Lead", group: "Status", test: (r) => r.status === "lead" }]}
//         boards={[{                                 // board (kanban) view
//           id: "status", label: "Status", lane: (r) => r.status,
//           lanes: [{ id: "lead", label: "Lead" }, { id: "active", label: "Active" }, { id: "past", label: "Past" }],
//           onMove: async (rows, lane) => { await save(rows, { status: lane }); await data.reload(); return `Moved ${rows.length}`; },
//         }]}
//         dates={[{ id: "next_call", label: "Next call", get: (r) => r.next_call_at }]}   // calendar view
//         map={{                                     // map view (Leaflet + OpenStreetMap)
//           getLocation: (r) => ({ lat: r.lat, lng: r.lng, address: joinAddress(r.street, r.city, r.state, r.zip) }),
//           color: (r) => (r.status === "lead" ? "#f59e0b" : undefined),
//         }}
//         actions={[{ label: "Delete", icon: Trash2, destructive: true,
//           confirm: { title: (rows) => `Delete ${rows.length} customers?` },
//           run: async (rows) => { await remove(rows); await data.reload(); return "Deleted" } }]}
//         preview={(r) => <DetailList rows={[["Email", r.email], ["City", r.city]]} />}
//       />
//     );
//   }
//
// Map notes: `getLocation` may return lat/lng (numbers or numeric strings),
// an address, or both (lat/lng win). Address-only rows are geocoded through
// /api/admin/geocode (OpenStreetMap Nominatim, ~1 address a second the first
// time, then cached in this browser and in the geocode_cache table), so pass
// as complete an address as you have (street, city, state, zip). Return null
// for rows with no location; they're listed under the map.

// ─── Public types ─────────────────────────────────────────────────────────────

export type { CollectionLocation, CollectionMap } from "@/components/admin/collection/geo";
export { joinAddress } from "@/components/admin/collection/geo";
export { useCollectionData, errorText, type CollectionData } from "@/components/admin/collection/use-collection-data";

export type SortDir = "asc" | "desc";
export type SortValue = string | number | null | undefined;
export type CollectionViewId = "list" | "table" | "cards" | "board" | "calendar" | "map";
export type CollectionMessage = { text: string; error?: boolean };

export type CollectionColumn<T> = {
  id: string;
  label: string;
  cell: (row: T) => ReactNode;
  /** Makes the column sortable (and adds it to the Sort menu). */
  sort?: (row: T) => SortValue;
  className?: string;
  /** Hide the header text (e.g. an image column) while keeping it for screen readers. */
  hideLabel?: boolean;
};

/** An extra Sort-menu entry that isn't a table column (e.g. Created). */
export type CollectionSort<T> = { id: string; label: string; get: (row: T) => SortValue };

/**
 * A filter chip. Filters in the same `group` are OR-ed (Status: Draft or
 * Active); different groups are AND-ed. Ungrouped filters each stand alone.
 */
export type CollectionFilter<T> = { id: string; label: string; test: (row: T) => boolean; group?: string; icon?: LucideIcon };

export type ActionContext = {
  setMessage: (message: CollectionMessage | string | null) => void;
  clearSelection: () => void;
};

/** What an action may return: a message for the bar, or nothing. */
export type ActionResult = void | undefined | null | string | CollectionMessage;
type Maybe<R> = R | Promise<R>;

export type CollectionAction<T> = {
  label: string;
  icon: LucideIcon;
  /** A plain button. */
  run?: (rows: T[], ctx: ActionContext) => Maybe<ActionResult>;
  destructive?: boolean;
  /** Only when exactly one row is ticked (Edit…). */
  single?: boolean;
  show?: (rows: T[]) => boolean;
  /** Return a reason to disable the action for these rows. */
  disabled?: (rows: T[]) => string | false | null | undefined;
  /** Ask first. */
  confirm?: { title: string | ((rows: T[]) => string); description?: ReactNode | ((rows: T[]) => ReactNode); confirmLabel?: string };
  /** Clear the selection after it succeeds (default: destructive actions). */
  clearOnSuccess?: boolean;
  /** List it under the bar's "More" menu instead of as its own button. */
  more?: boolean;
  /** A menu of values instead of a button (status, owner…). */
  options?: { value: string; label: string }[];
  pick?: (rows: T[], value: string, ctx: ActionContext) => Maybe<ActionResult>;
  /** A short text box instead of a button (category, markup %…). */
  input?: {
    placeholder: string;
    submit: string;
    type?: "text" | "number";
    min?: number;
    max?: number;
    step?: number | "any";
    /** Shown as a datalist under the box. */
    suggestions?: string[];
    initial?: (rows: T[]) => string;
    validate?: (value: string) => string | null;
    onSubmit: (rows: T[], value: string, ctx: ActionContext) => Maybe<ActionResult>;
  };
  /** A date (or date-time) picker instead of a button. Gets an ISO string. */
  when?: { submit: string; mode?: "date" | "datetime"; future?: boolean; onSubmit: (rows: T[], iso: string, ctx: ActionContext) => Maybe<ActionResult> };
};

export type CollectionLane = { id: string; label: ReactNode; tone?: string; /** false: cards can't be dropped here. */ droppable?: boolean };

/** Board view: one lane per value; cards can be dragged between lanes. */
export type CollectionBoard<T> = {
  id: string;
  label: string;
  lanes: CollectionLane[];
  lane: (row: T) => string;
  /** Gets every ticked card when a ticked card is dragged, otherwise just that card. */
  onMove?: (rows: T[], lane: string, ctx: ActionContext) => Maybe<ActionResult>;
};

/**
 * A figure in the stats strip above the toolbar. `value` gets the rows that
 * match the current search and filters, then every row. Give `filter` (a
 * filter id) to make the tile toggle that filter when clicked.
 */
export type CollectionStat<T> = {
  id: string;
  label: string;
  value: (shown: T[], all: T[]) => ReactNode;
  hint?: (shown: T[], all: T[]) => ReactNode;
  icon?: LucideIcon;
  tone?: "default" | "good" | "warn" | "bad";
  filter?: string;
};

/** A date the calendar view can lay items out by. */
export type CollectionDate<T> = { id: string; label: string; get: (row: T) => string | null };

export type CollectionProps<T> = {
  items: T[];
  getId: (row: T) => string;
  title: (row: T) => string;
  subtitle?: (row: T) => ReactNode;
  /** Small photo, initials or icon, shown in list, board and preview. */
  media?: (row: T) => ReactNode;
  /** Large image across the top of a card (image-forward cards). */
  cardMedia?: (row: T) => ReactNode;
  badge?: (row: T) => ReactNode;
  /** Small details: right side of a list row, foot of a card. */
  meta?: (row: T) => ReactNode;
  columns: CollectionColumn<T>[];
  sorts?: CollectionSort<T>[];
  defaultSort?: { id: string; dir: SortDir } | null;
  searchText: (row: T) => string;
  filters?: CollectionFilter<T>[];
  /** Turns on the board view; more than one adds a "Group by" picker. */
  boards?: CollectionBoard<T>[];
  /** Turns on the calendar view; more than one adds a date picker. */
  dates?: CollectionDate<T>[];
  /** Stat tiles above the toolbar; a "Stats" button hides or shows them (remembered per browser). */
  stats?: CollectionStat<T>[];
  /** Start with the stats hidden (until the user shows them). */
  statsHidden?: boolean;
  /** Turns on the map view (rows with lat/lng, or an address to geocode). */
  map?: CollectionMap<T>;
  actions?: CollectionAction<T>[];
  /** What the side sheet shows when a row is clicked. */
  preview?: (row: T, close: () => void) => ReactNode;
  previewActions?: (row: T, close: () => void) => ReactNode;
  /** Instead of a preview (e.g. a page of its own). */
  onOpen?: (row: T) => void;
  /** Remembers the view and sort in this browser. */
  storageKey: string;
  /** Mirror search / filters / sort / view to the URL (default true). */
  syncUrl?: boolean;
  /** Prefix for the URL params when a page has more than one collection. */
  urlPrefix?: string;
  views?: CollectionViewId[];
  defaultView?: CollectionViewId;
  /** Buttons at the end of the toolbar. */
  toolbar?: ReactNode;
  /** Shown first on the toolbar line, before search. */
  lead?: ReactNode;
  noun?: [string, string];
  empty?: ReactNode;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  /** Rows rendered at once in list / table / cards before "Show more". */
  pageSize?: number;
  /** A message from the page (e.g. after its own dialog); shown like an action result. */
  message?: CollectionMessage | null;
};

const ALL_VIEWS: { id: CollectionViewId; label: string; icon: LucideIcon }[] = [
  { id: "list", label: "List", icon: List },
  { id: "table", label: "Table", icon: Table2 },
  { id: "cards", label: "Cards", icon: LayoutGrid },
  { id: "board", label: "Board", icon: Kanban },
  { id: "calendar", label: "Calendar", icon: CalendarDays },
  { id: "map", label: "Map", icon: MapIcon },
];

// Leaflet touches `window` on import: load the map only in the browser, only when shown.
const CollectionMapView = dynamic(() => import("@/components/admin/collection/collection-map"), {
  ssr: false,
  loading: () => (
    <div className="flex h-[min(70vh,40rem)] items-center justify-center gap-2 rounded-2xl border bg-card text-sm text-muted-foreground" aria-busy="true">
      <Loader2 className="h-4 w-4 animate-spin" /> Loading map…
    </div>
  ),
}) as unknown as <T>(props: CollectionMapViewProps<T>) => ReactNode;

// ─── Persistence ──────────────────────────────────────────────────────────────

type SortState = { id: string; dir: SortDir } | null;
type Saved = { view?: CollectionViewId; sort?: SortState; board?: string; date?: string; hideStats?: boolean };

function readSaved(key: string): Saved {
  try {
    const raw = localStorage.getItem(key);
    const value = raw ? JSON.parse(raw) : null;
    return value && typeof value === "object" ? (value as Saved) : {};
  } catch {
    return {};
  }
}

function writeSaved(key: string, value: Saved) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage blocked: a per-browser preference only */
  }
}

const parseSort = (value: string | null): SortState => {
  if (!value || value === "none") return null;
  const [id, dir] = value.split(":");
  return id ? { id, dir: dir === "desc" ? "desc" : "asc" } : null;
};

const asMessage = (value: unknown): CollectionMessage | null => {
  if (typeof value === "string") return value ? { text: value } : null;
  if (value && typeof value === "object" && "text" in value && typeof (value as CollectionMessage).text === "string") return value as CollectionMessage;
  return null;
};

const compare = (a: SortValue, b: SortValue) => {
  const aEmpty = a === null || a === undefined || a === "";
  const bEmpty = b === null || b === undefined || b === "";
  if (aEmpty && bEmpty) return 0;
  if (aEmpty) return 1;
  if (bEmpty) return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" });
};

function useIsPhone() {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 767px)");
    const update = () => setPhone(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return phone;
}

// ─── The collection ───────────────────────────────────────────────────────────

export function CollectionView<T>(p: CollectionProps<T>) {
  const [one, many] = p.noun ?? ["item", "items"];
  const syncUrl = p.syncUrl !== false;
  const px = p.urlPrefix ?? "";
  const storeKey = `cp.collection.${p.storageKey}`;

  const allowed = useMemo(
    () =>
      (p.views ?? ALL_VIEWS.map((v) => v.id)).filter(
        (v) => (v !== "board" || Boolean(p.boards?.length)) && (v !== "calendar" || Boolean(p.dates?.length)) && (v !== "map" || Boolean(p.map)),
      ),
    [p.views, p.boards, p.dates, p.map],
  );
  const fallbackView: CollectionViewId = p.defaultView && allowed.includes(p.defaultView) ? p.defaultView : allowed.includes("table") ? "table" : allowed[0] ?? "list";

  // First render: URL wins over this browser's saved choice, which wins over the defaults.
  const [initial] = useState(() => {
    const saved = typeof window === "undefined" ? {} : readSaved(storeKey);
    const url = typeof window !== "undefined" && syncUrl ? new URLSearchParams(window.location.search) : null;
    const urlView = url?.get(`${px}view`) as CollectionViewId | null;
    return {
      q: url?.get(`${px}q`) ?? "",
      chosen: (url?.get(`${px}filter`) ?? "").split(",").filter(Boolean),
      sort: url?.has(`${px}sort`) ? parseSort(url.get(`${px}sort`)) : saved.sort !== undefined ? saved.sort : p.defaultSort ?? null,
      view: urlView && allowed.includes(urlView) ? urlView : saved.view && allowed.includes(saved.view) ? saved.view : fallbackView,
      board: saved.board,
      date: saved.date,
      hideStats: saved.hideStats ?? Boolean(p.statsHidden),
    };
  });

  const [q, setQ] = useState(initial.q);
  const [chosen, setChosen] = useState<string[]>(initial.chosen);
  const [sort, setSort] = useState<SortState>(initial.sort);
  const [viewState, setView] = useState<CollectionViewId>(initial.view);
  const [boardId, setBoardId] = useState<string | undefined>(initial.board);
  const [dateId, setDateId] = useState<string | undefined>(initial.date);
  const [hideStats, setHideStats] = useState<boolean>(initial.hideStats);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [openId, setOpenId] = useState<string | null>(null);
  const [message, setMessageState] = useState<CollectionMessage | null>(null);
  const [confirming, setConfirming] = useState<{ action: CollectionAction<T>; rows: T[] } | null>(null);
  const [pending, startTransition] = useTransition();
  const pageSize = p.pageSize ?? 100;
  const [limit, setLimit] = useState(pageSize);
  const anchor = useRef<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const isPhone = useIsPhone();

  const view: CollectionViewId = allowed.includes(viewState) ? viewState : fallbackView;
  // Tables don't fit on phones: show the list instead.
  const shownView: CollectionViewId = isPhone && view === "table" ? (allowed.includes("list") ? "list" : "cards") : view;
  const board = p.boards?.find((b) => b.id === boardId) ?? p.boards?.[0];
  const dateField = p.dates?.find((d) => d.id === dateId) ?? p.dates?.[0];

  // Remember the view and sort (and board grouping / calendar date) in this browser.
  useEffect(() => {
    writeSaved(storeKey, { view, sort, board: boardId, date: dateId, hideStats });
  }, [storeKey, view, sort, boardId, dateId, hideStats]);

  // Mirror search, filters, sort and view to the URL.
  useEffect(() => {
    if (!syncUrl) return;
    const params = new URLSearchParams(window.location.search);
    const put = (name: string, value: string | null) => (value ? params.set(`${px}${name}`, value) : params.delete(`${px}${name}`));
    put("q", q.trim() || null);
    put("filter", chosen.length ? chosen.join(",") : null);
    const isDefaultSort = (sort?.id ?? null) === (p.defaultSort?.id ?? null) && (sort?.dir ?? null) === (p.defaultSort?.dir ?? null);
    put("sort", isDefaultSort ? null : sort ? `${sort.id}:${sort.dir}` : "none");
    put("view", view !== fallbackView ? view : null);
    const next = params.toString();
    if (next !== window.location.search.replace(/^\?/, "")) {
      window.history.replaceState(window.history.state, "", `${window.location.pathname}${next ? `?${next}` : ""}${window.location.hash}`);
    }
  }, [syncUrl, px, q, chosen, sort, view, fallbackView, p.defaultSort?.id, p.defaultSort?.dir]);

  const setMessage = useCallback((value: CollectionMessage | string | null) => setMessageState(value === null ? null : asMessage(value)), []);

  // A message from the page replaces ours.
  useEffect(() => {
    if (p.message) setMessageState(p.message);
  }, [p.message]);

  // Good news fades; errors stay until dismissed or replaced.
  useEffect(() => {
    if (!message || message.error) return;
    const timer = window.setTimeout(() => setMessageState(null), 7000);
    return () => window.clearTimeout(timer);
  }, [message]);

  // ── Sorting, search and filters ──
  const sortOptions = useMemo(() => {
    const list: CollectionSort<T>[] = p.columns.filter((c) => c.sort).map((c) => ({ id: c.id, label: c.label, get: c.sort! }));
    for (const extra of p.sorts ?? []) if (!list.some((s) => s.id === extra.id)) list.push(extra);
    return list;
  }, [p.columns, p.sorts]);

  const activeFilters = useMemo(() => (p.filters ?? []).filter((f) => chosen.includes(f.id)), [p.filters, chosen]);

  const shown = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const groups = new Map<string, CollectionFilter<T>[]>();
    for (const f of activeFilters) {
      const key = f.group ?? `__${f.id}`;
      groups.set(key, [...(groups.get(key) ?? []), f]);
    }
    const tests = [...groups.values()];
    const out = p.items.filter((row) => {
      if (tests.some((group) => !group.some((f) => f.test(row)))) return false;
      if (!words.length) return true;
      const text = p.searchText(row).toLowerCase();
      return words.every((w) => text.includes(w));
    });
    const by = sort ? sortOptions.find((s) => s.id === sort.id) : undefined;
    if (!sort || !by) return out;
    return out
      .map((row, index) => ({ row, index, key: by.get(row) }))
      .sort((a, b) => {
        const cmp = compare(a.key, b.key);
        // Empty values stay last either way; ties keep the incoming order.
        const emptyA = a.key === null || a.key === undefined || a.key === "";
        const emptyB = b.key === null || b.key === undefined || b.key === "";
        if (emptyA || emptyB) return cmp || a.index - b.index;
        return (sort.dir === "asc" ? cmp : -cmp) || a.index - b.index;
      })
      .map((x) => x.row);
  }, [p, q, activeFilters, sort, sortOptions]);

  useEffect(() => {
    setLimit(pageSize);
  }, [q, chosen, sort, view, pageSize]);

  // Drop ticks for rows that no longer exist (deleted, refreshed away).
  useEffect(() => {
    setSelected((current) => {
      if (!current.size) return current;
      const ids = new Set(p.items.map(p.getId));
      const next = new Set([...current].filter((id) => ids.has(id)));
      return next.size === current.size ? current : next;
    });
  }, [p.items, p.getId]);

  const selectable = Boolean(p.actions?.length);
  const picked = useMemo(() => p.items.filter((row) => selected.has(p.getId(row))), [p.items, p.getId, selected]);
  const shownSelected = shown.filter((row) => selected.has(p.getId(row))).length;
  const allShown = shown.length > 0 && shownSelected === shown.length;
  const someShown = shownSelected > 0 && !allShown;

  const clearSelection = useCallback(() => setSelected(new Set()), []);
  const selectAllShown = () => setSelected((current) => new Set([...current, ...shown.map(p.getId)]));
  const toggleAll = () =>
    setSelected((current) => {
      const next = new Set(current);
      for (const row of shown) (allShown ? next.delete(p.getId(row)) : next.add(p.getId(row)));
      return next;
    });

  // Click ticks one; shift-click ticks (or unticks) everything from the last one clicked.
  const onPick = (id: string, shift: boolean) => {
    setSelected((current) => {
      const next = new Set(current);
      const target = !current.has(id);
      const ids = shown.map(p.getId);
      const from = anchor.current ? ids.indexOf(anchor.current) : -1;
      const to = ids.indexOf(id);
      if (shift && from >= 0 && to >= 0) {
        const [a, b] = from < to ? [from, to] : [to, from];
        for (const rowId of ids.slice(a, b + 1)) (target ? next.add(rowId) : next.delete(rowId));
      } else if (target) next.add(id);
      else next.delete(id);
      return next;
    });
    anchor.current = id;
  };

  // Esc clears the selection (unless a dialog, menu or text box has it).
  useEffect(() => {
    if (!selected.size) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (document.querySelector('[role="dialog"], [role="menu"], [role="listbox"]')) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      setSelected(new Set());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected.size]);

  // "/" jumps to search.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)) return;
      if (document.querySelector('[role="dialog"]')) return;
      event.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const ctx: ActionContext = useMemo(() => ({ setMessage, clearSelection }), [setMessage, clearSelection]);

  const perform = (fn: () => Maybe<ActionResult>, clearAfter: boolean) =>
    startTransition(async () => {
      try {
        const result = await fn();
        const next = asMessage(result);
        if (next) setMessageState(next);
        if (clearAfter) setSelected(new Set());
      } catch (error) {
        setMessageState({ text: error instanceof Error ? error.message : "That didn't work. Try again.", error: true });
      }
    });

  const runAction = (action: CollectionAction<T>, rows: T[]) => {
    if (!action.run) return;
    if (action.confirm) {
      setConfirming({ action, rows });
      return;
    }
    perform(() => action.run!(rows, ctx), action.clearOnSuccess ?? Boolean(action.destructive));
  };

  const onSort = (id: string) => setSort((s) => (s?.id === id ? (s.dir === "asc" ? { id, dir: "desc" } : null) : { id, dir: "asc" }));
  const open = (row: T) => (p.onOpen ? p.onOpen(row) : p.preview ? setOpenId(p.getId(row)) : undefined);
  const current = openId ? p.items.find((row) => p.getId(row) === openId) ?? null : null;
  const currentIndex = current ? shown.findIndex((row) => p.getId(row) === openId) : -1;

  const moveCards = (target: CollectionBoard<T>, rows: T[], lane: string) => {
    if (!target.onMove || !rows.length) return;
    perform(() => target.onMove!(rows, lane, ctx), false);
  };

  const c: Ctx<T> = { p, rows: shown.slice(0, limit), isSelected: (id) => selected.has(id), onPick, open, selectable, one, many };
  const filtering = Boolean(q.trim() || chosen.length);
  const visibleActions = (p.actions ?? []).filter((a) => !a.show || a.show(picked));
  const barActions = visibleActions.filter((a) => !a.more);
  const moreActions = visibleActions.filter((a) => a.more);
  const reasonFor = (a: CollectionAction<T>) => (a.single && picked.length !== 1 ? `Select one ${one}` : a.disabled?.(picked) || null);

  // A compact row: the calendar's phone agenda, the map's "not on the map" list and shared-spot popups.
  const compactRow = (row: T) => (
    <div {...rowProps(c, row)} className={cn("flex cursor-pointer items-center gap-3 rounded-xl border bg-card p-3", selected.has(p.getId(row)) && "ring-2 ring-primary")}>
      <Pick c={c} row={row} />
      {p.media?.(row)}
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{p.title(row)}</p>
        {p.subtitle && <div className="truncate text-xs text-muted-foreground">{p.subtitle(row)}</div>}
      </div>
      {p.badge && <span className="shrink-0">{p.badge(row)}</span>}
    </div>
  );

  // ── Body ──
  let body: ReactNode;
  if (p.error && !p.items.length) {
    body = (
      <div role="alert" className="flex flex-col items-center gap-3 rounded-2xl border border-destructive/30 bg-destructive/5 p-8 text-center">
        <CircleAlert className="h-6 w-6 text-destructive" />
        <div>
          <p className="font-medium">Couldn&apos;t load {many}</p>
          <p className="mt-1 text-sm text-muted-foreground">{p.error}</p>
        </div>
        {p.onRetry && (
          <Button size="sm" variant="outline" onClick={p.onRetry}>
            <RefreshCw className="h-4 w-4" /> Try again
          </Button>
        )}
      </div>
    );
  } else if (p.loading && !p.items.length) {
    body = <LoadingState view={shownView} />;
  } else if (shown.length === 0 && shownView !== "board" && shownView !== "calendar") {
    body = (
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed p-10 text-center text-sm text-muted-foreground">
        <div>{filtering ? `No ${many} match ${q.trim() ? "that search" : "these filters"}.` : p.empty ?? `No ${many} yet.`}</div>
        {filtering && (
          <Button size="sm" variant="outline" onClick={() => { setQ(""); setChosen([]); }}>
            Clear search and filters
          </Button>
        )}
      </div>
    );
  } else if (shownView === "board" && board) {
    body = <BoardView c={{ ...c, rows: shown }} board={board} picked={picked} onMove={moveCards} disabled={pending} />;
  } else if (shownView === "calendar" && dateField) {
    body = (
      <CollectionCalendar
        rows={shown}
        getId={p.getId}
        dateOf={dateField.get}
        noun={many}
        toolbar={
          p.dates && p.dates.length > 1 ? (
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              <span className="hidden sm:inline">By</span>
              <NativeSelect aria-label="Calendar date" value={dateField.id} onChange={(e) => setDateId(e.target.value)}>
                {p.dates.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
              </NativeSelect>
            </label>
          ) : null
        }
        chip={(row) => (
          <div
            {...rowProps(c, row)}
            title={p.title(row)}
            className={cn(
              "flex cursor-pointer items-center gap-1 truncate rounded-md bg-muted px-1.5 py-0.5 text-[11px] hover:bg-muted/70",
              selected.has(p.getId(row)) && "ring-1 ring-primary",
            )}
          >
            <Pick c={c} row={row} small />
            <span className="truncate">{p.title(row)}</span>
          </div>
        )}
        row={compactRow}
      />
    );
  } else if (shownView === "map" && p.map) {
    body = (
      <CollectionMapView<T>
        rows={shown}
        getId={p.getId}
        title={p.title}
        map={p.map}
        isSelected={(id) => selected.has(id)}
        onOpen={open}
        row={compactRow}
        noun={[one, many]}
      />
    );
  } else if (shownView === "list") {
    body = <ListView c={c} />;
  } else if (shownView === "cards") {
    body = <CardsView c={c} />;
  } else {
    body = <TableView c={c} sort={sort} onSort={onSort} allShown={allShown} someShown={someShown} toggleAll={toggleAll} />;
  }

  const paged = (shownView === "list" || shownView === "table" || shownView === "cards") && shown.length > limit;

  const hasStats = Boolean(p.stats?.length);
  const filterIds = new Set((p.filters ?? []).map((f) => f.id));

  return (
    <div className="space-y-3">
      {hasStats && !hideStats && (
        <StatsStrip
          stats={p.stats!}
          shown={shown}
          all={p.items}
          loading={Boolean(p.loading && !p.items.length)}
          chosen={chosen}
          filterIds={filterIds}
          onToggleFilter={(id) => setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]))}
        />
      )}
      {/* Toolbar: search, Filter, Sort; views and the page's buttons on the right. */}
      <div className="flex flex-wrap items-center gap-2">
        {p.lead}
        <div className="relative min-w-0 flex-1 basis-48 md:max-w-sm">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            ref={searchRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape" && q) {
                e.preventDefault();
                setQ("");
              }
            }}
            placeholder={`Search ${many}…`}
            className="h-9 rounded-lg pl-8 pr-8"
            aria-label={`Search ${many}`}
          />
          {q && (
            <button type="button" aria-label="Clear search" onClick={() => setQ("")} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground">
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        {p.filters && p.filters.length > 0 && <FilterMenu filters={p.filters} items={p.items} chosen={chosen} onChange={setChosen} many={many} />}
        {sortOptions.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="h-9 rounded-lg">
                <ArrowDownUp className="h-4 w-4" />
                <span className="hidden sm:inline">{sort ? sortOptions.find((s) => s.id === sort.id)?.label ?? "Sort" : "Sort"}</span>
                {sort && (sort.dir === "asc" ? <ArrowUp className="h-3 w-3 opacity-60" /> : <ArrowDown className="h-3 w-3 opacity-60" />)}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-52">
              <DropdownMenuLabel>Sort by</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={sort?.id ?? ""} onValueChange={(id) => setSort({ id, dir: sort?.dir ?? "asc" })}>
                {sortOptions.map((s) => (
                  <DropdownMenuRadioItem key={s.id} value={s.id}>{s.label}</DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
              <DropdownMenuSeparator />
              <DropdownMenuRadioGroup value={sort?.dir ?? "asc"} onValueChange={(d) => setSort((s) => ({ id: s?.id ?? sortOptions[0].id, dir: d as SortDir }))}>
                <DropdownMenuRadioItem value="asc">Ascending</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="desc">Descending</DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
              {sort && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => setSort(null)}>Clear sort</DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        <div className="ml-auto flex min-w-0 flex-wrap items-center gap-2 max-md:w-full">
          {hasStats && (
            <Button
              variant="outline"
              size="sm"
              className={cn("h-9 rounded-lg", !hideStats && "bg-muted")}
              aria-pressed={!hideStats}
              title={hideStats ? "Show stats" : "Hide stats"}
              onClick={() => setHideStats((h) => !h)}
            >
              <ChartColumnBig className="h-4 w-4" />
              <span className="hidden lg:inline">{hideStats ? "Show stats" : "Hide stats"}</span>
            </Button>
          )}
          {allowed.length > 1 && <ViewSwitcher views={ALL_VIEWS.filter((v) => allowed.includes(v.id))} value={view} onChange={setView} />}
          {shownView === "board" && p.boards && p.boards.length > 1 && board && (
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              <span className="hidden sm:inline">Group by</span>
              <NativeSelect aria-label="Group board by" value={board.id} onChange={(e) => setBoardId(e.target.value)}>
                {p.boards.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
              </NativeSelect>
            </label>
          )}
          {p.toolbar}
        </div>
      </div>

      {/* Active filter chips and the count. */}
      {(activeFilters.length > 0 || (!p.loading && p.items.length > 0)) && (
        <div className="flex min-h-7 flex-wrap items-center gap-1.5 text-xs">
          {selectable && shown.length > 0 && shownView !== "table" && (
            <label className="mr-1 flex cursor-pointer items-center gap-2 text-muted-foreground">
              <Checkbox
                checked={allShown ? true : someShown ? "indeterminate" : false}
                onClick={(e) => {
                  e.preventDefault();
                  toggleAll();
                }}
                aria-label={`Select all ${shown.length} shown`}
              />
              Select all
            </label>
          )}
          {activeFilters.map((f) => (
            <span key={f.id} className="inline-flex items-center gap-1 rounded-full border bg-muted/50 py-0.5 pl-2.5 pr-1 font-medium">
              {f.group && <span className="text-muted-foreground">{f.group}:</span>}
              {f.label}
              <button type="button" aria-label={`Remove filter ${f.group ? `${f.group}: ` : ""}${f.label}`} onClick={() => setChosen((list) => list.filter((id) => id !== f.id))} className="rounded-full p-0.5 text-muted-foreground hover:bg-background hover:text-foreground">
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
          {activeFilters.length > 0 && (
            <Button size="xs" variant="ghost" className="text-muted-foreground" onClick={() => setChosen([])}>
              Clear filters
            </Button>
          )}
          <span className="ml-auto text-muted-foreground tabular-nums" aria-live="polite">
            {filtering ? `${shown.length} of ${p.items.length} ${many}` : `${p.items.length} ${p.items.length === 1 ? one : many}`}
            {p.loading && p.items.length > 0 && <Loader2 className="ml-1.5 inline h-3 w-3 animate-spin" aria-label="Refreshing" />}
          </span>
        </div>
      )}

      {p.error && p.items.length > 0 && (
        <p role="alert" className="flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          <CircleAlert className="h-4 w-4 shrink-0" /> {p.error}
          {p.onRetry && <Button size="xs" variant="ghost" className="ml-auto" onClick={p.onRetry}>Retry</Button>}
        </p>
      )}

      {body}

      {paged && (
        <div className="flex justify-center">
          <Button variant="outline" size="sm" onClick={() => setLimit((n) => n + pageSize)}>
            Show {Math.min(pageSize, shown.length - limit)} more · {shown.length - limit} left
          </Button>
        </div>
      )}

      {selectable && (
        <QuickActionBar count={picked.length} total={shown.length} onSelectAll={selectAllShown} onClear={clearSelection} message={picked.length ? message : null}>
          {p.preview && !p.onOpen && (
            <Button size="sm" variant="outline" disabled={picked.length !== 1} title={picked.length !== 1 ? `Select one ${one}` : undefined} onClick={() => picked[0] && setOpenId(p.getId(picked[0]))}>
              <Eye className="h-4 w-4" /> Preview
            </Button>
          )}
          {barActions.map((a) => {
            const reason = reasonFor(a);
            if (a.options) {
              return (
                <DropdownMenu key={a.label}>
                  <DropdownMenuTrigger asChild>
                    <Button size="sm" variant="outline" disabled={pending || Boolean(reason)} title={reason ?? undefined}>
                      <a.icon className="h-4 w-4" /> {a.label} <ChevronDown className="h-3 w-3 opacity-60" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="max-h-72 w-52">
                    {a.options.map((o) => (
                      <DropdownMenuItem key={o.value} onSelect={() => perform(() => a.pick?.(picked, o.value, ctx), a.clearOnSuccess ?? false)}>
                        {o.label}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              );
            }
            if (a.input) {
              const input = a.input;
              return (
                <InputAction
                  key={a.label}
                  label={a.label}
                  icon={a.icon}
                  input={input}
                  initial={input.initial ? () => input.initial!(picked) : undefined}
                  disabled={pending || Boolean(reason)}
                  title={reason ?? undefined}
                  onSubmit={(value) => perform(() => input.onSubmit(picked, value, ctx), a.clearOnSuccess ?? false)}
                />
              );
            }
            if (a.when) {
              const when = a.when;
              return (
                <WhenAction
                  key={a.label}
                  label={a.label}
                  icon={a.icon}
                  when={when}
                  disabled={pending || Boolean(reason)}
                  title={reason ?? undefined}
                  onSubmit={(iso) => perform(() => when.onSubmit(picked, iso, ctx), a.clearOnSuccess ?? false)}
                />
              );
            }
            return (
              <Button
                key={a.label}
                size="sm"
                variant={a.destructive ? "destructive" : "outline"}
                disabled={pending || Boolean(reason)}
                title={reason ?? undefined}
                onClick={() => runAction(a, picked)}
              >
                <a.icon className="h-4 w-4" /> {a.label}
              </Button>
            );
          })}
          {moreActions.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" variant="outline" disabled={pending} aria-label="More actions">
                  <MoreHorizontal className="h-4 w-4" /> <span className="hidden sm:inline">More</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                {moreActions.map((a) => {
                  const reason = reasonFor(a);
                  if (a.options) {
                    return (
                      <DropdownMenuSub key={a.label}>
                        <DropdownMenuSubTrigger disabled={Boolean(reason)}>
                          <a.icon /> {a.label}
                        </DropdownMenuSubTrigger>
                        <DropdownMenuSubContent>
                          {a.options.map((o) => (
                            <DropdownMenuItem key={o.value} onSelect={() => perform(() => a.pick?.(picked, o.value, ctx), a.clearOnSuccess ?? false)}>
                              {o.label}
                            </DropdownMenuItem>
                          ))}
                        </DropdownMenuSubContent>
                      </DropdownMenuSub>
                    );
                  }
                  return (
                    <DropdownMenuItem key={a.label} destructive={a.destructive} disabled={Boolean(reason)} title={reason ?? undefined} onSelect={() => runAction(a, picked)}>
                      <a.icon /> {a.label}
                    </DropdownMenuItem>
                  );
                })}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          {pending && <Loader2 className="h-4 w-4 shrink-0 animate-spin text-muted-foreground" aria-label="Working" />}
        </QuickActionBar>
      )}

      {/* With nothing ticked the bar is gone: results show as a small toast. */}
      {message && (!selectable || picked.length === 0) && (
        <div className="fixed inset-x-3 bottom-4 z-40 mx-auto flex max-w-md items-center gap-2 rounded-2xl border bg-card/95 px-3 py-2 text-sm shadow-lg backdrop-blur md:bottom-6" role="status">
          {message.error && <CircleAlert className="h-4 w-4 shrink-0 text-destructive" />}
          <span className={cn("min-w-0 flex-1", message.error && "text-destructive")}>{message.text}</span>
          <Button size="icon-sm" variant="ghost" aria-label="Dismiss" onClick={() => setMessageState(null)}>
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}

      <Dialog open={Boolean(confirming)} onOpenChange={(o) => !o && setConfirming(null)}>
        <DialogContent className="rounded-2xl sm:max-w-md">
          {confirming && (
            <>
              <DialogHeader>
                <DialogTitle>
                  {typeof confirming.action.confirm?.title === "function" ? confirming.action.confirm.title(confirming.rows) : confirming.action.confirm?.title}
                </DialogTitle>
                <DialogDescription asChild>
                  <div className="text-sm text-muted-foreground">
                    {typeof confirming.action.confirm?.description === "function"
                      ? confirming.action.confirm.description(confirming.rows)
                      : confirming.action.confirm?.description ?? `This applies to ${confirming.rows.length} ${confirming.rows.length === 1 ? one : many}.`}
                  </div>
                </DialogDescription>
              </DialogHeader>
              <DialogFooter className="gap-2">
                <Button variant="outline" onClick={() => setConfirming(null)}>Cancel</Button>
                <Button
                  variant={confirming.action.destructive ? "destructive" : "default"}
                  autoFocus
                  onClick={() => {
                    const { action, rows } = confirming;
                    setConfirming(null);
                    perform(() => action.run!(rows, ctx), action.clearOnSuccess ?? Boolean(action.destructive));
                  }}
                >
                  {confirming.action.confirm?.confirmLabel ?? confirming.action.label}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {p.preview && (
        <Sheet open={Boolean(current)} onOpenChange={(o) => !o && setOpenId(null)}>
          <SheetContent className="flex flex-col gap-0 overflow-hidden p-0 sm:max-w-xl" {...(p.subtitle ? {} : { "aria-describedby": undefined })}>
            {current && (
              <>
                <div className="flex items-center gap-3 border-b px-5 py-4 pr-12">
                  {p.media?.(current)}
                  <div className="min-w-0 flex-1">
                    <SheetTitle className="truncate text-lg">{p.title(current)}</SheetTitle>
                    {p.subtitle ? (
                      <SheetDescription asChild>
                        <div className="truncate text-xs">{p.subtitle(current)}</div>
                      </SheetDescription>
                    ) : null}
                    {p.badge && <div className="mt-1 flex flex-wrap gap-1">{p.badge(current)}</div>}
                  </div>
                  {shown.length > 1 && currentIndex >= 0 && (
                    <div className="flex shrink-0 items-center gap-1">
                      <Button size="icon-sm" variant="ghost" aria-label={`Previous ${one}`} disabled={currentIndex === 0} onClick={() => setOpenId(p.getId(shown[currentIndex - 1]))}>
                        <ChevronLeft className="h-4 w-4" />
                      </Button>
                      <Button size="icon-sm" variant="ghost" aria-label={`Next ${one}`} disabled={currentIndex >= shown.length - 1} onClick={() => setOpenId(p.getId(shown[currentIndex + 1]))}>
                        <ChevronRight className="h-4 w-4" />
                      </Button>
                    </div>
                  )}
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto p-5">{p.preview(current, () => setOpenId(null))}</div>
                {p.previewActions && <div className="flex flex-wrap justify-end gap-2 border-t px-5 py-3">{p.previewActions(current, () => setOpenId(null))}</div>}
              </>
            )}
          </SheetContent>
        </Sheet>
      )}
    </div>
  );
}

// ─── Toolbar pieces ───────────────────────────────────────────────────────────

const STAT_TONES: Record<NonNullable<CollectionStat<unknown>["tone"]>, string> = {
  default: "",
  good: "text-emerald-600 dark:text-emerald-400",
  warn: "text-amber-600 dark:text-amber-400",
  bad: "text-red-600 dark:text-red-400",
};

function StatsStrip<T>({ stats, shown, all, loading, chosen, filterIds, onToggleFilter }: { stats: CollectionStat<T>[]; shown: T[]; all: T[]; loading: boolean; chosen: string[]; filterIds: Set<string>; onToggleFilter: (id: string) => void }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-[repeat(auto-fit,minmax(10rem,1fr))]" aria-label="Stats">
      {stats.map((stat) => {
        const Icon = stat.icon;
        const active = stat.filter ? chosen.includes(stat.filter) : false;
        const inner = (
          <>
            <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <span className="truncate">{stat.label}</span>
              {Icon && <Icon className="h-3.5 w-3.5 shrink-0" />}
            </div>
            <div className={cn("mt-1 text-xl font-semibold tabular-nums", STAT_TONES[stat.tone ?? "default"])}>
              {loading ? <span className="inline-block h-6 w-12 animate-pulse rounded bg-muted" /> : stat.value(shown, all)}
            </div>
            {stat.hint && !loading && <div className="mt-0.5 truncate text-[11px] text-muted-foreground">{stat.hint(shown, all)}</div>}
          </>
        );
        const cls = cn("min-w-0 rounded-xl border bg-card px-3 py-2.5 text-left", active && "ring-2 ring-primary");
        // Only clickable when the linked filter exists (some are built from the data).
        return stat.filter && filterIds.has(stat.filter) ? (
          <button key={stat.id} type="button" className={cn(cls, "transition-colors hover:bg-muted/50")} aria-pressed={active} onClick={() => onToggleFilter(stat.filter!)} title={active ? "Clear this filter" : "Filter to these"}>
            {inner}
          </button>
        ) : (
          <div key={stat.id} className={cls}>{inner}</div>
        );
      })}
    </div>
  );
}

function ViewSwitcher({ views, value, onChange }: { views: { id: CollectionViewId; label: string; icon: LucideIcon }[]; value: CollectionViewId; onChange: (v: CollectionViewId) => void }) {
  return (
    <div role="tablist" aria-label="View" className="flex h-9 overflow-x-auto rounded-lg border bg-muted/40 p-0.5 [scrollbar-width:none]">
      {views.map((v) => (
        <button
          key={v.id}
          type="button"
          role="tab"
          aria-selected={v.id === value}
          title={v.label}
          onClick={() => onChange(v.id)}
          className={cn(
            "flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
            v.id === value && "bg-background text-foreground shadow-sm",
          )}
        >
          <v.icon className="h-4 w-4" />
          <span className="hidden xl:inline">{v.label}</span>
          <span className="sr-only xl:hidden">{v.label}</span>
        </button>
      ))}
    </div>
  );
}

function NativeSelect({ className, children, ...props }: React.ComponentPropsWithoutRef<"select">) {
  return (
    <select
      {...props}
      className={cn("h-9 rounded-lg border border-input bg-background px-2 text-sm text-foreground shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring", className)}
    >
      {children}
    </select>
  );
}

function FilterMenu<T>({ filters, items, chosen, onChange, many }: { filters: CollectionFilter<T>[]; items: T[]; chosen: string[]; onChange: (ids: string[]) => void; many: string }) {
  const [query, setQuery] = useState("");
  const counts = useMemo(() => new Map(filters.map((f) => [f.id, items.filter(f.test).length])), [filters, items]);
  const groups = useMemo(() => {
    const list: { name: string; items: CollectionFilter<T>[] }[] = [];
    const words = query.trim().toLowerCase();
    for (const f of filters) {
      if (words && !`${f.group ?? ""} ${f.label}`.toLowerCase().includes(words)) continue;
      const name = f.group ?? "More";
      const group = list.find((g) => g.name === name);
      if (group) group.items.push(f);
      else list.push({ name, items: [f] });
    }
    // "More" (ungrouped) goes last.
    return [...list.filter((g) => g.name !== "More"), ...list.filter((g) => g.name === "More")];
  }, [filters, query]);
  const toggle = (id: string) => onChange(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]);

  return (
    <Popover onOpenChange={(o) => !o && setQuery("")}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="h-9 rounded-lg" aria-label={chosen.length ? `Filter ${many} (${chosen.length} on)` : `Filter ${many}`}>
          <ListFilter className="h-4 w-4" />
          <span className="hidden sm:inline">Filter</span>
          {chosen.length > 0 && <span className="rounded-full bg-primary px-1.5 text-[10px] font-semibold leading-4 text-primary-foreground">{chosen.length}</span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 rounded-xl p-0">
        <div className="border-b p-2">
          <Input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a filter…" aria-label="Find a filter" className="h-8" />
        </div>
        <div className="max-h-80 overflow-y-auto p-1">
          {groups.length === 0 && <p className="px-2 py-4 text-center text-sm text-muted-foreground">No filters match.</p>}
          {groups.map((g) => (
            <div key={g.name} role="group" aria-label={g.name} className="pb-1">
              <div className="sticky top-0 z-10 bg-popover px-2 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{g.name}</div>
              {g.items.map((f) => (
                <label key={f.id} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent">
                  <Checkbox checked={chosen.includes(f.id)} onCheckedChange={() => toggle(f.id)} />
                  {f.icon && <f.icon className="h-4 w-4 text-muted-foreground" />}
                  <span className="min-w-0 flex-1 truncate">{f.label}</span>
                  <span className="text-xs tabular-nums text-muted-foreground">{counts.get(f.id) ?? 0}</span>
                </label>
              ))}
            </div>
          ))}
        </div>
        {chosen.length > 0 && (
          <div className="border-t p-1.5">
            <Button variant="ghost" size="sm" className="w-full" onClick={() => onChange([])}>
              Clear {chosen.length} filter{chosen.length === 1 ? "" : "s"}
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

function InputAction({
  label,
  icon: Icon,
  input,
  initial,
  disabled,
  title,
  onSubmit,
}: {
  label: string;
  icon: LucideIcon;
  input: { placeholder: string; submit: string; type?: "text" | "number"; min?: number; max?: number; step?: number | "any"; suggestions?: string[]; validate?: (value: string) => string | null };
  initial?: () => string;
  disabled?: boolean;
  title?: string;
  onSubmit: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const listId = useRef(`ca-${Math.random().toString(36).slice(2, 9)}`).current;
  const problem = value.trim() ? input.validate?.(value.trim()) ?? null : null;
  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) setValue(initial?.() ?? "");
      }}
    >
      <PopoverTrigger asChild>
        <Button size="sm" variant="outline" disabled={disabled} title={title}>
          <Icon className="h-4 w-4" /> {label}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" side="top" className="w-64 rounded-xl p-3">
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!value.trim() || problem) return;
            onSubmit(value.trim());
            setValue("");
            setOpen(false);
          }}
        >
          <label className="block text-xs font-medium text-muted-foreground">{label}</label>
          <Input
            autoFocus
            type={input.type ?? "text"}
            inputMode={input.type === "number" ? "decimal" : undefined}
            min={input.min}
            max={input.max}
            step={input.step}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={input.placeholder}
            aria-label={label}
            aria-invalid={Boolean(problem)}
            list={input.suggestions?.length ? listId : undefined}
          />
          {input.suggestions?.length ? (
            <datalist id={listId}>
              {input.suggestions.map((s) => <option key={s} value={s} />)}
            </datalist>
          ) : null}
          {problem && <p className="text-xs text-destructive">{problem}</p>}
          <Button type="submit" size="sm" className="w-full" disabled={!value.trim() || Boolean(problem)}>
            {input.submit}
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}

const localInput = (date: Date, mode: "date" | "datetime") => {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString();
  return mode === "date" ? local.slice(0, 10) : local.slice(0, 16);
};

function WhenAction({
  label,
  icon: Icon,
  when,
  disabled,
  title,
  onSubmit,
}: {
  label: string;
  icon: LucideIcon;
  when: { submit: string; mode?: "date" | "datetime"; future?: boolean };
  disabled?: boolean;
  title?: string;
  onSubmit: (iso: string) => void;
}) {
  const mode = when.mode ?? "datetime";
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [now, setNow] = useState(0);
  const at = value ? new Date(mode === "date" ? `${value}T00:00:00` : value) : null;
  const valid = Boolean(at && !Number.isNaN(at.getTime()));
  const ok = valid && (!when.future || at!.getTime() > now);
  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          const next = new Date(Date.now() + 3_600_000);
          next.setMinutes(0, 0, 0);
          setNow(Date.now());
          setValue(localInput(next, mode));
        }
      }}
    >
      <PopoverTrigger asChild>
        <Button size="sm" variant="outline" disabled={disabled} title={title}>
          <Icon className="h-4 w-4" /> {label}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" side="top" className="w-64 rounded-xl p-3">
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!ok || !at) return;
            onSubmit(at.toISOString());
            setOpen(false);
          }}
        >
          <Input autoFocus type={mode === "date" ? "date" : "datetime-local"} value={value} onChange={(e) => setValue(e.target.value)} aria-label={label} />
          {value && valid && !ok && <p className="text-xs text-destructive">Pick a time in the future.</p>}
          <Button type="submit" size="sm" className="w-full" disabled={!ok}>
            {when.submit}
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}

function LoadingState({ view }: { view: CollectionViewId }) {
  if (view === "cards") {
    return (
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,15rem),1fr))] gap-3" aria-busy="true" aria-label="Loading">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="overflow-hidden rounded-2xl border bg-card">
            <div className="aspect-[4/3] animate-pulse bg-muted" />
            <div className="space-y-2 p-3">
              <div className="h-4 w-3/4 animate-pulse rounded bg-muted" />
              <div className="h-3 w-1/2 animate-pulse rounded bg-muted" />
            </div>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="divide-y overflow-hidden rounded-2xl border bg-card" aria-busy="true" aria-label="Loading">
      {Array.from({ length: 7 }, (_, i) => (
        <div key={i} className="flex items-center gap-3 px-3 py-3">
          <div className="h-4 w-4 animate-pulse rounded bg-muted" />
          <div className="h-9 w-9 animate-pulse rounded-lg bg-muted" />
          <div className="flex-1 space-y-1.5">
            <div className="h-3.5 animate-pulse rounded bg-muted" style={{ width: `${40 + ((i * 17) % 35)}%` }} />
            <div className="h-3 w-1/4 animate-pulse rounded bg-muted" />
          </div>
          <div className="hidden h-5 w-16 animate-pulse rounded-full bg-muted sm:block" />
        </div>
      ))}
    </div>
  );
}

// ─── The views ────────────────────────────────────────────────────────────────

type Ctx<T> = {
  p: CollectionProps<T>;
  rows: T[];
  isSelected: (id: string) => boolean;
  onPick: (id: string, shift: boolean) => void;
  open: (row: T) => void;
  selectable: boolean;
  one: string;
  many: string;
};

function Pick<T>({ c, row, className, small }: { c: Ctx<T>; row: T; className?: string; small?: boolean }) {
  if (!c.selectable) return null;
  const id = c.p.getId(row);
  return (
    <span className={cn("flex shrink-0 items-center", className)} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <Checkbox
        checked={c.isSelected(id)}
        className={small ? "h-3.5 w-3.5" : undefined}
        onClick={(e) => {
          // Controlled here (so shift-click can tick a range).
          e.preventDefault();
          c.onPick(id, e.shiftKey);
        }}
        aria-label={`Select ${c.p.title(row)}`}
      />
    </span>
  );
}

const rowProps = <T,>(c: Ctx<T>, row: T) => ({
  role: "button" as const,
  tabIndex: 0,
  onClick: () => c.open(row),
  onKeyDown: (e: React.KeyboardEvent) => {
    if (e.key === "Enter" || (e.key === " " && e.target === e.currentTarget)) {
      e.preventDefault();
      c.open(row);
    }
  },
});

function ListView<T>({ c }: { c: Ctx<T> }) {
  const { p } = c;
  return (
    <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
      {c.rows.map((row) => {
        const id = p.getId(row);
        return (
          <li key={id}>
            <div
              {...rowProps(c, row)}
              className={cn(
                "flex cursor-pointer items-center gap-3 px-3 py-2.5 outline-none transition-colors hover:bg-muted/50 focus-visible:bg-muted/60",
                c.isSelected(id) && "bg-primary/5",
              )}
            >
              <Pick c={c} row={row} />
              {p.media?.(row)}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{p.title(row)}</p>
                {p.subtitle && <div className="truncate text-xs text-muted-foreground">{p.subtitle(row)}</div>}
              </div>
              {p.meta && <div className="hidden shrink-0 text-xs text-muted-foreground sm:block">{p.meta(row)}</div>}
              {p.badge && <div className="shrink-0">{p.badge(row)}</div>}
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function TableView<T>({
  c,
  sort,
  onSort,
  allShown,
  someShown,
  toggleAll,
}: {
  c: Ctx<T>;
  sort: SortState;
  onSort: (id: string) => void;
  allShown: boolean;
  someShown: boolean;
  toggleAll: () => void;
}) {
  const { p } = c;
  const cols = useColumnWidths(p.storageKey);
  return (
    <div className="overflow-x-auto rounded-2xl border bg-card">
      <table className="w-full min-w-[48rem] text-sm" style={cols.tableStyle}>
        <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
          <tr>
            {c.selectable && (
              <th className="w-10 px-3 py-2" style={cols.sized ? { width: 40 } : undefined}>
                <Checkbox
                  checked={allShown ? true : someShown ? "indeterminate" : false}
                  onClick={(e) => {
                    e.preventDefault();
                    toggleAll();
                  }}
                  aria-label="Select all shown"
                />
              </th>
            )}
            {p.columns.map((col) => {
              const on = sort?.id === col.id;
              const Icon = !on ? ArrowUpDown : sort!.dir === "asc" ? ArrowUp : ArrowDown;
              return (
                <th
                  key={col.id}
                  data-col={col.id}
                  scope="col"
                  style={cols.width(col.id)}
                  className={cn("relative whitespace-nowrap px-3 py-2 font-medium", cols.sized && "truncate", col.className)}
                  aria-sort={on ? (sort!.dir === "asc" ? "ascending" : "descending") : undefined}
                >
                  {col.sort ? (
                    <button
                      type="button"
                      onClick={() => onSort(col.id)}
                      className={cn("inline-flex items-center gap-1 rounded hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring", on && "text-foreground")}
                    >
                      {col.hideLabel ? <span className="sr-only">{col.label}</span> : col.label}
                      <Icon className={cn("h-3 w-3", !on && "opacity-40")} />
                    </button>
                  ) : col.hideLabel ? (
                    <span className="sr-only">{col.label}</span>
                  ) : (
                    col.label
                  )}
                  {cols.handle(col.id)}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className="divide-y">
          {c.rows.map((row) => {
            const id = p.getId(row);
            return (
              <tr
                key={id}
                tabIndex={0}
                onClick={() => c.open(row)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && e.target === e.currentTarget) c.open(row);
                }}
                className={cn("cursor-pointer outline-none transition-colors hover:bg-muted/50 focus-visible:bg-muted/60", c.isSelected(id) && "bg-primary/5")}
              >
                {c.selectable && (
                  <td className="px-3 py-2">
                    <Pick c={c} row={row} />
                  </td>
                )}
                {p.columns.map((col) => (
                  <td key={col.id} className={cn("px-3 py-2 align-middle", cols.sized && "overflow-hidden", col.className)}>
                    {col.cell(row)}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function CardsView<T>({ c }: { c: Ctx<T> }) {
  const { p } = c;
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,15rem),1fr))] gap-3">
      {c.rows.map((row) => {
        const id = p.getId(row);
        return (
          <article
            key={id}
            {...rowProps(c, row)}
            className={cn(
              "group relative flex cursor-pointer flex-col overflow-hidden rounded-2xl border bg-card outline-none transition-shadow hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring",
              c.isSelected(id) && "ring-2 ring-primary",
            )}
          >
            {p.cardMedia ? (
              <div className="relative aspect-[4/3] overflow-hidden bg-muted">
                {p.cardMedia(row)}
                {c.selectable && (
                  <Pick
                    c={c}
                    row={row}
                    className={cn(
                      "absolute left-2 top-2 rounded-md bg-background/90 p-1 shadow-sm transition-opacity",
                      !c.isSelected(id) && "opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100",
                    )}
                  />
                )}
              </div>
            ) : null}
            <div className="flex flex-1 flex-col gap-2 p-3">
              <div className="flex items-start gap-3">
                {!p.cardMedia && <Pick c={c} row={row} className="pt-1" />}
                {!p.cardMedia && p.media?.(row)}
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 break-words text-sm font-semibold">{p.title(row)}</p>
                  {p.subtitle && <div className="line-clamp-2 text-xs text-muted-foreground">{p.subtitle(row)}</div>}
                </div>
              </div>
              {p.badge && <div className="flex flex-wrap gap-1 empty:hidden">{p.badge(row)}</div>}
              {p.meta && <div className="mt-auto border-t pt-2 text-xs text-muted-foreground">{p.meta(row)}</div>}
            </div>
          </article>
        );
      })}
    </div>
  );
}

function BoardView<T>({
  c,
  board,
  picked,
  onMove,
  disabled,
}: {
  c: Ctx<T>;
  board: CollectionBoard<T>;
  picked: T[];
  onMove: (board: CollectionBoard<T>, rows: T[], lane: string) => void;
  disabled?: boolean;
}) {
  const { p } = c;
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const canMove = Boolean(board.onMove) && !disabled;
  const known = new Set(board.lanes.map((l) => l.id));
  const stray = c.rows.filter((row) => !known.has(board.lane(row))).length;

  const drop = (laneId: string) => {
    const id = dragging;
    setDragging(null);
    setOver(null);
    if (!id) return;
    const row = c.rows.find((r) => p.getId(r) === id);
    if (!row) return;
    const rows = (c.isSelected(id) ? picked : [row]).filter((r) => board.lane(r) !== laneId);
    if (rows.length) onMove(board, rows, laneId);
  };

  return (
    <div className="space-y-2">
      <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-2 lg:mx-0 lg:px-0">
        {board.lanes.map((lane) => {
          const rows = c.rows.filter((r) => board.lane(r) === lane.id);
          const droppable = canMove && lane.droppable !== false;
          return (
            <section
              key={lane.id}
              aria-label={typeof lane.label === "string" ? lane.label : lane.id}
              className={cn(
                "flex w-72 shrink-0 flex-col rounded-2xl border bg-muted/30 p-2 transition-shadow",
                over === lane.id && "ring-2 ring-primary/50",
              )}
              onDragOver={(e) => {
                if (!dragging || !droppable) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                if (over !== lane.id) setOver(lane.id);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver((o) => (o === lane.id ? null : o));
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (droppable) drop(lane.id);
              }}
            >
              <div className="mb-2 flex items-center justify-between gap-2 px-1.5 pt-0.5">
                <div className={cn("flex min-w-0 items-center gap-2 text-sm font-medium", lane.tone)}>{lane.label}</div>
                <span className="rounded-full bg-background px-2 text-xs tabular-nums text-muted-foreground">{rows.length}</span>
              </div>
              <div className="flex max-h-[68vh] min-h-24 flex-1 flex-col gap-2 overflow-y-auto">
                {rows.map((row) => {
                  const id = p.getId(row);
                  return (
                    <article
                      key={id}
                      {...rowProps(c, row)}
                      draggable={canMove}
                      onDragStart={(e) => {
                        setDragging(id);
                        e.dataTransfer.effectAllowed = "move";
                        e.dataTransfer.setData("text/plain", id);
                      }}
                      onDragEnd={() => {
                        setDragging(null);
                        setOver(null);
                      }}
                      className={cn(
                        "rounded-xl border bg-card p-2.5 text-left outline-none transition hover:border-primary/40 focus-visible:ring-2 focus-visible:ring-ring",
                        canMove ? "cursor-grab active:cursor-grabbing" : "cursor-pointer",
                        dragging === id && "opacity-50",
                        dragging && dragging !== id && c.isSelected(dragging) && c.isSelected(id) && "opacity-60",
                        c.isSelected(id) && "ring-2 ring-primary",
                      )}
                    >
                      <div className="flex items-start gap-2">
                        <Pick c={c} row={row} className="pt-0.5" />
                        {p.media?.(row)}
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">{p.title(row)}</p>
                          {p.subtitle && <div className="truncate text-[11px] text-muted-foreground">{p.subtitle(row)}</div>}
                        </div>
                      </div>
                      {(p.meta || p.badge) && (
                        <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                          <div className="min-w-0 truncate">{p.meta?.(row)}</div>
                          {p.badge && <div className="shrink-0">{p.badge(row)}</div>}
                        </div>
                      )}
                    </article>
                  );
                })}
                {rows.length === 0 && (
                  <p className="rounded-xl border border-dashed py-6 text-center text-xs text-muted-foreground/70">{droppable && dragging ? "Drop here" : "Empty"}</p>
                )}
              </div>
            </section>
          );
        })}
      </div>
      {canMove && <p className="text-xs text-muted-foreground">Drag cards between lanes to move them. Dragging a ticked card moves every ticked card.</p>}
      {stray > 0 && <p className="text-xs text-muted-foreground">{stray} {c.many} don&apos;t fit any lane and aren&apos;t shown.</p>}
    </div>
  );
}
