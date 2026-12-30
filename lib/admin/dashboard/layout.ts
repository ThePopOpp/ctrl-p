// The admin dashboard's layout: sections (rows that slide sideways, or grids)
// holding cards. Ported from Redial/Echo's dashboard engine. Everything here
// is pure (no React, no DOM), so the board, the API route and the tests share
// it. Unknown card types are dropped when a saved layout is read.

export const SIZES = ["xs", "sm", "md", "lg", "xl"] as const;
export type Size = (typeof SIZES)[number];

/** Cards per row a section can ask for on wide screens. */
export const MAX_COLUMNS = 12;
/** Tallest a card can be, in height units (see HEIGHT_UNIT_REM). */
export const MAX_HEIGHT = 8;
/** One height unit, in rem (a card `h` units tall is h * unit + gaps). */
export const HEIGHT_UNIT_REM = 6;

/**
 * One card. `size` sets its width when the section is on Auto columns; `span`
 * when the section sets a column count. `h` is its height in units (unset is
 * as tall as its content).
 */
export type Card<T extends string = string> = {
  id: string;
  type: T;
  size: Size;
  span?: number;
  h?: number;
  hidden?: boolean;
  settings?: Record<string, unknown>;
};

/** columns: cards per row on wide screens (1 to MAX_COLUMNS); unset is Auto (by each card's size). */
export type Section<T extends string = string> = {
  id: string;
  title: string;
  hidden?: boolean;
  collapsed?: boolean;
  style: "row" | "grid";
  columns?: number;
  cards: Card<T>[];
};

export type Layout<T extends string = string> = {
  v: 1;
  template: "standard" | "blank";
  sections: Section<T>[];
  /** Every card type the registry had when this layout was last saved, so
   * card types added later can be merged in (see mergeTemplate). */
  seen?: string[];
  /** When this layout was last changed (ISO). Newest copy wins on load. */
  updatedAt?: string;
};

export const NEW_SECTION = "__new__";

let counter = 0;
export const newId = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}-${(counter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const isSize = (value: unknown): value is Size => (SIZES as readonly string[]).includes(value as string);
const intIn = (value: unknown, min: number, max: number) =>
  Number.isInteger(value) && (value as number) >= min && (value as number) <= max ? (value as number) : undefined;
const text = (value: unknown, fallback: string, max = 60) =>
  typeof value === "string" && value.trim() ? value.trim().slice(0, max) : fallback;

/** A clean layout from anything saved (or null for "never set up"). Card types not in `types` are dropped. */
export function normalize<T extends string>(value: unknown, types: readonly T[]): Layout<T> | null {
  const isType = (t: unknown): t is T => (types as readonly string[]).includes(t as string);
  const raw = value as Partial<Layout<T>> | null;
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.sections)) return null;
  const seenIds = new Set<string>();
  const sections: Section<T>[] = raw.sections.slice(0, 40).flatMap((s) => {
    if (!s || typeof s !== "object") return [];
    const id = text(s.id, newId("s"), 80);
    if (seenIds.has(id)) return [];
    seenIds.add(id);
    const cards: Card<T>[] = (Array.isArray(s.cards) ? s.cards : []).slice(0, 80).flatMap((c) => {
      if (!c || typeof c !== "object" || !isType(c.type)) return [];
      const cid = text(c.id, newId(c.type), 80);
      if (seenIds.has(cid)) return [];
      seenIds.add(cid);
      const settings = c.settings && typeof c.settings === "object" && !Array.isArray(c.settings) ? c.settings : undefined;
      const span = intIn(c.span, 1, MAX_COLUMNS);
      const h = intIn(c.h, 1, MAX_HEIGHT);
      return [{
        id: cid,
        type: c.type,
        size: isSize(c.size) ? c.size : "sm",
        ...(span ? { span } : {}),
        ...(h ? { h } : {}),
        ...(c.hidden ? { hidden: true } : {}),
        ...(settings ? { settings } : {}),
      }];
    });
    const columns = intIn(s.columns, 1, MAX_COLUMNS);
    return [{
      id,
      title: text(s.title, "Section"),
      style: s.style === "row" ? "row" : "grid",
      ...(columns ? { columns } : {}),
      cards,
      ...(s.hidden ? { hidden: true } : {}),
      ...(s.collapsed ? { collapsed: true } : {}),
    } as Section<T>];
  });
  const seen = Array.isArray(raw.seen) ? raw.seen.filter((t): t is string => typeof t === "string").slice(0, 400) : undefined;
  const updatedAt = typeof raw.updatedAt === "string" && !Number.isNaN(Date.parse(raw.updatedAt)) ? raw.updatedAt : undefined;
  return {
    v: 1,
    template: raw.template === "blank" ? "blank" : "standard",
    sections,
    ...(seen ? { seen } : {}),
    ...(updatedAt ? { updatedAt } : {}),
  };
}

export const copy = <T extends string>(layout: Layout<T>): Layout<T> => JSON.parse(JSON.stringify(layout)) as Layout<T>;

export function arrayMove<X>(list: readonly X[], from: number, to: number): X[] {
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

export const allCards = <T extends string>(layout: Layout<T>) => layout.sections.flatMap((s) => s.cards);
export const findSection = <T extends string>(layout: Layout<T>, cardId: string) => layout.sections.find((s) => s.cards.some((c) => c.id === cardId));

// ---------------------------------------------------------------------------
// Reducers. Each takes a layout and returns a new one (never mutates).

export function patchSection<T extends string>(layout: Layout<T>, id: string, patch: Partial<Section<T>>): Layout<T> {
  return { ...layout, sections: layout.sections.map((s) => (s.id === id ? { ...s, ...patch } : s)) };
}

export function patchCard<T extends string>(layout: Layout<T>, id: string, patch: Partial<Card<T>>): Layout<T> {
  return { ...layout, sections: layout.sections.map((s) => ({ ...s, cards: s.cards.map((c) => (c.id === id ? { ...c, ...patch } : c)) })) };
}

export function removeCard<T extends string>(layout: Layout<T>, id: string): Layout<T> {
  return { ...layout, sections: layout.sections.map((s) => ({ ...s, cards: s.cards.filter((c) => c.id !== id) })) };
}

export function removeSection<T extends string>(layout: Layout<T>, id: string): Layout<T> {
  return { ...layout, sections: layout.sections.filter((s) => s.id !== id) };
}

export function addSection<T extends string>(layout: Layout<T>, id = newId("s"), title = "New section"): Layout<T> {
  return { ...layout, sections: [...layout.sections, { id, title, style: "grid", cards: [] }] };
}

/** Width in columns, kept between 1 and the section's column count. */
export function resizeCardSpan<T extends string>(layout: Layout<T>, id: string, span: number): Layout<T> {
  const section = findSection(layout, id);
  const max = section?.columns ?? MAX_COLUMNS;
  return patchCard(layout, id, { span: Math.min(max, Math.max(1, Math.round(span))) } as Partial<Card<T>>);
}

export function resizeCardSize<T extends string>(layout: Layout<T>, id: string, size: Size): Layout<T> {
  return isSize(size) ? patchCard(layout, id, { size } as Partial<Card<T>>) : layout;
}

/** Height in units (1 to MAX_HEIGHT); null or 0 goes back to fitting its content. */
export function resizeCardHeight<T extends string>(layout: Layout<T>, id: string, h: number | null): Layout<T> {
  if (!h || h < 1) {
    return {
      ...layout,
      sections: layout.sections.map((s) => ({
        ...s,
        cards: s.cards.map((c) => {
          if (c.id !== id) return c;
          const rest = { ...c };
          delete rest.h;
          return rest;
        }),
      })),
    };
  }
  return patchCard(layout, id, { h: Math.min(MAX_HEIGHT, Math.max(1, Math.round(h))) } as Partial<Card<T>>);
}

/** Cards per row for a section: undefined is Auto, else 1 to MAX_COLUMNS. */
export function setSectionColumns<T extends string>(layout: Layout<T>, id: string, columns: number | undefined): Layout<T> {
  return {
    ...layout,
    sections: layout.sections.map((s) => {
      if (s.id !== id) return s;
      const next = { ...s };
      if (columns && columns >= 1) next.columns = Math.min(MAX_COLUMNS, Math.round(columns));
      else delete next.columns;
      return next;
    }),
  };
}

export type PlaceInput<T extends string> = {
  type: T;
  size: Size;
  /** More than one of this card type may sit on the dashboard. */
  repeat?: boolean;
  /** Shortcut cards are one per settings.href. */
  shortcut?: boolean;
  settings?: Record<string, unknown>;
};

/**
 * Put a new card in a section (before another card, or at the end). A one-of-
 * a-kind card already on the page is shown instead of doubled; a shortcut to
 * the same page isn't doubled either. An unknown section (or NEW_SECTION)
 * makes a new "My cards" section with `newSectionId`.
 * Returns the layout and the section the card went to.
 */
export function placeCard<T extends string>(
  layout: Layout<T>,
  input: PlaceInput<T>,
  where: string,
  options: { before?: string; id?: string; newSectionId?: string } = {},
): { layout: Layout<T>; section: string; cardId: string | null } {
  const same = (c: Card<T>) => c.type === input.type && (!input.shortcut || c.settings?.href === input.settings?.href);
  const existing = allCards(layout).find(same);
  if (existing && (input.shortcut || !input.repeat)) {
    const holder = findSection(layout, existing.id)!;
    const next = {
      ...layout,
      sections: layout.sections.map((s) => ({
        ...s,
        ...(s.id === holder.id ? { hidden: false, collapsed: false } : {}),
        cards: s.cards.map((c) => (same(c) ? { ...c, hidden: false } : c)),
      })),
    };
    return { layout: next, section: holder.id, cardId: existing.id };
  }
  const card: Card<T> = { id: options.id ?? newId(input.type), type: input.type, size: input.size, ...(input.settings ? { settings: input.settings } : {}) };
  const known = where !== NEW_SECTION && layout.sections.some((s) => s.id === where);
  const into = known ? where : options.newSectionId ?? newId("s");
  const sections = layout.sections.some((s) => s.id === into)
    ? layout.sections
    : [...layout.sections, { id: into, title: "My cards", style: "grid" as const, cards: [] as Card<T>[] }];
  return {
    section: into,
    cardId: card.id,
    layout: {
      ...layout,
      sections: sections.map((s) => {
        if (s.id !== into) return s;
        const cards = [...s.cards];
        const at = options.before ? cards.findIndex((c) => c.id === options.before) : -1;
        cards.splice(at < 0 ? cards.length : at, 0, card);
        return { ...s, hidden: false, collapsed: false, cards };
      }),
    },
  };
}

/** Show every hidden card of a type (the Features panel's "Show"). */
export function showCardType<T extends string>(layout: Layout<T>, type: T): Layout<T> {
  return { ...layout, sections: layout.sections.map((s) => ({ ...s, cards: s.cards.map((c) => (c.type === type ? { ...c, hidden: false } : c)) })) };
}

/**
 * While dragging a card over another section: move it there (before the
 * card it's over, or to the end when over the section's empty space).
 */
export function moveCardAcross<T extends string>(layout: Layout<T>, cardId: string, target: { overCardId?: string; sectionId?: string }): Layout<T> {
  const from = findSection(layout, cardId);
  const to = target.sectionId ? layout.sections.find((s) => s.id === target.sectionId) : target.overCardId ? findSection(layout, target.overCardId) : undefined;
  if (!from || !to || from.id === to.id) return layout;
  const card = from.cards.find((c) => c.id === cardId)!;
  return {
    ...layout,
    sections: layout.sections.map((s) => {
      if (s.id === from.id) return { ...s, cards: s.cards.filter((c) => c.id !== cardId) };
      if (s.id === to.id) {
        const cards = [...s.cards];
        const at = target.overCardId ? cards.findIndex((c) => c.id === target.overCardId) : -1;
        cards.splice(at < 0 ? cards.length : at, 0, card);
        return { ...s, cards };
      }
      return s;
    }),
  };
}

/** Drop a card onto another card in the same section: take its place. */
export function reorderCard<T extends string>(layout: Layout<T>, activeId: string, overId: string): Layout<T> {
  const section = findSection(layout, activeId);
  if (!section) return layout;
  const i = section.cards.findIndex((c) => c.id === activeId);
  const j = section.cards.findIndex((c) => c.id === overId);
  if (i < 0 || j < 0 || i === j) return layout;
  return { ...layout, sections: layout.sections.map((s) => (s.id === section.id ? { ...s, cards: arrayMove(s.cards, i, j) } : s)) };
}

export function reorderSection<T extends string>(layout: Layout<T>, activeId: string, overId: string): Layout<T> {
  const i = layout.sections.findIndex((s) => s.id === activeId);
  const j = layout.sections.findIndex((s) => s.id === overId);
  if (i < 0 || j < 0 || i === j) return layout;
  return { ...layout, sections: arrayMove(layout.sections, i, j) };
}

/**
 * Card types added to the registry after this layout was saved appear in the
 * Standard template's section they belong to (or a new section with that
 * template section's title), so a saved dashboard picks up new cards without
 * bringing back ones the person removed. Blank layouts only record what's new.
 * A layout without `seen` (first load) just records every type.
 */
export function mergeTemplate<T extends string>(layout: Layout<T>, template: Layout<T>, types: readonly T[]): Layout<T> {
  const everything = [...types] as string[];
  if (!layout.seen) return { ...layout, seen: everything };
  const seen = new Set(layout.seen);
  const fresh = types.filter((t) => !seen.has(t));
  if (!fresh.length) return layout;
  let next: Layout<T> = { ...layout, seen: everything };
  if (layout.template !== "standard") return next;
  const placed = new Set(allCards(layout).map((c) => c.type));
  for (const tsection of template.sections) {
    const add = tsection.cards.filter((c) => fresh.includes(c.type) && !placed.has(c.type));
    if (!add.length) continue;
    const exists = next.sections.some((s) => s.id === tsection.id);
    next = {
      ...next,
      sections: exists
        ? next.sections.map((s) => (s.id === tsection.id ? { ...s, cards: [...s.cards, ...add.map((c) => ({ ...c }))] } : s))
        : [...next.sections, { ...tsection, cards: add.map((c) => ({ ...c })) }],
    };
  }
  return next;
}

/** Which of two copies to keep: the one changed most recently (local wins ties). */
export function newest<T extends string>(local: Layout<T> | null, remote: Layout<T> | null): Layout<T> | null {
  if (!local) return remote;
  if (!remote) return local;
  const l = Date.parse(local.updatedAt ?? "") || 0;
  const r = Date.parse(remote.updatedAt ?? "") || 0;
  return r > l ? remote : local;
}

/**
 * Width a card takes when its edge is dragged: for Auto sections, the size
 * whose width is nearest the dragged width (as a fraction of the section).
 */
export function sizeForFraction(fraction: number, style: "row" | "grid"): Size {
  // Grid: 12-column spans xs 2, sm 3, md 4, lg 6, xl 12. Row: fixed rem widths
  // on a ~1100px row, roughly 1/6, 2/9, 3/10, 4/9 and full.
  const targets: Record<Size, number> = style === "grid"
    ? { xs: 2 / 12, sm: 3 / 12, md: 4 / 12, lg: 6 / 12, xl: 1 }
    : { xs: 0.17, sm: 0.23, md: 0.31, lg: 0.44, xl: 1 };
  let best: Size = "xs";
  for (const size of SIZES) if (Math.abs(targets[size] - fraction) < Math.abs(targets[best] - fraction)) best = size;
  return best;
}

/** Columns at medium widths for a section with `columns` on wide screens. */
export const mediumColumns = (columns: number) => Math.max(1, Math.ceil(columns / 2));
