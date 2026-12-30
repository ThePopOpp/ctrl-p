import { describe, expect, it } from "vitest";
import {
  addSection, allCards, copy, MAX_COLUMNS, MAX_HEIGHT, mergeTemplate, moveCardAcross, newest, NEW_SECTION, normalize, patchCard, placeCard,
  removeCard, removeSection, reorderCard, reorderSection, resizeCardHeight, resizeCardSize, resizeCardSpan, setSectionColumns, showCardType,
  sizeForFraction, type Layout,
} from "./layout";
import { ADMIN_BLANK, ADMIN_CARD_TYPES, ADMIN_STANDARD, type AdminCardType } from "./templates";
import { CARDS } from "./cards";

type T = "a" | "b" | "c" | "d" | "shortcut";
const TYPES: readonly T[] = ["a", "b", "c", "d", "shortcut"];

const base = (): Layout<T> => ({
  v: 1,
  template: "standard",
  sections: [
    { id: "one", title: "One", style: "grid", columns: 3, cards: [{ id: "a1", type: "a", size: "sm" }, { id: "b1", type: "b", size: "md" }] },
    { id: "two", title: "Two", style: "row", cards: [{ id: "c1", type: "c", size: "xs" }] },
  ],
});
const ids = (l: Layout<T>, section: string) => l.sections.find((s) => s.id === section)!.cards.map((c) => c.id);

describe("normalize", () => {
  it("drops unknown types, duplicate ids and bad values", () => {
    const clean = normalize<T>({
      template: "weird",
      sections: [
        { id: "one", title: "  ", style: "row", columns: 99, cards: [{ id: "x", type: "zzz" }, { id: "a1", type: "a", size: "huge", span: 2, h: 3 }, { id: "a1", type: "b" }] },
        { id: "one", title: "dupe", cards: [] },
        null,
      ],
      seen: ["a", 3],
      updatedAt: "not a date",
    }, TYPES)!;
    expect(clean.template).toBe("standard");
    expect(clean.sections).toHaveLength(1);
    expect(clean.sections[0]).toMatchObject({ title: "Section", style: "row", cards: [{ id: "a1", type: "a", size: "sm", span: 2, h: 3 }] });
    expect(clean.sections[0].columns).toBeUndefined();
    expect(clean.seen).toEqual(["a"]);
    expect(clean.updatedAt).toBeUndefined();
  });

  it("returns null for nothing saved", () => {
    expect(normalize(null, TYPES)).toBeNull();
    expect(normalize({ sections: "no" }, TYPES)).toBeNull();
  });

  it("keeps the shipped templates intact", () => {
    expect(normalize(ADMIN_STANDARD, ADMIN_CARD_TYPES)).toEqual(ADMIN_STANDARD);
    expect(normalize(ADMIN_BLANK, ADMIN_CARD_TYPES)).toEqual(ADMIN_BLANK);
  });
});

describe("reducers", () => {
  it("never mutate their input", () => {
    const layout = base();
    const before = JSON.stringify(layout);
    removeCard(layout, "a1");
    resizeCardSpan(layout, "a1", 3);
    moveCardAcross(layout, "a1", { sectionId: "two" });
    reorderSection(layout, "one", "two");
    placeCard(layout, { type: "d", size: "sm" }, "one");
    expect(JSON.stringify(layout)).toBe(before);
  });

  it("move a card to another section, before the card it's over or to the end", () => {
    expect(ids(moveCardAcross(base(), "a1", { overCardId: "c1" }), "two")).toEqual(["a1", "c1"]);
    const end = moveCardAcross(base(), "a1", { sectionId: "two" });
    expect(ids(end, "two")).toEqual(["c1", "a1"]);
    expect(ids(end, "one")).toEqual(["b1"]);
    expect(moveCardAcross(base(), "a1", { overCardId: "b1" })).toEqual(base()); // same section: no-op
  });

  it("reorder cards within a section and sections on the page", () => {
    expect(ids(reorderCard(base(), "b1", "a1"), "one")).toEqual(["b1", "a1"]);
    expect(reorderSection(base(), "two", "one").sections.map((s) => s.id)).toEqual(["two", "one"]);
    expect(reorderCard(base(), "a1", "missing")).toEqual(base());
  });

  it("resize width by span (clamped to the section's columns) or by size", () => {
    expect(allCards(resizeCardSpan(base(), "a1", 2))[0].span).toBe(2);
    expect(allCards(resizeCardSpan(base(), "a1", 10))[0].span).toBe(3);
    expect(allCards(resizeCardSpan(base(), "a1", 0))[0].span).toBe(1);
    expect(allCards(resizeCardSpan(base(), "c1", 50)).find((c) => c.id === "c1")!.span).toBe(MAX_COLUMNS);
    expect(allCards(resizeCardSize(base(), "a1", "xl"))[0].size).toBe("xl");
  });

  it("resize height, and back to fitting the content", () => {
    const tall = resizeCardHeight(base(), "b1", 99);
    expect(allCards(tall)[1].h).toBe(MAX_HEIGHT);
    expect("h" in allCards(resizeCardHeight(tall, "b1", null))[1]).toBe(false);
  });

  it("set and clear a section's column count", () => {
    expect(setSectionColumns(base(), "two", 4).sections[1].columns).toBe(4);
    expect(setSectionColumns(base(), "two", 40).sections[1].columns).toBe(MAX_COLUMNS);
    expect("columns" in setSectionColumns(base(), "one", undefined).sections[0]).toBe(false);
  });

  it("hide, show, patch and remove", () => {
    const hidden = patchCard(base(), "c1", { hidden: true });
    expect(allCards(hidden)[2].hidden).toBe(true);
    expect(allCards(showCardType(hidden, "c")).every((c) => !c.hidden)).toBe(true);
    expect(allCards(removeCard(base(), "b1")).map((c) => c.id)).toEqual(["a1", "c1"]);
    expect(removeSection(base(), "one").sections.map((s) => s.id)).toEqual(["two"]);
    expect(addSection(base(), "new").sections.at(-1)).toEqual({ id: "new", title: "New section", style: "grid", cards: [] });
  });
});

describe("placeCard", () => {
  it("adds a new card before another or at the end of a section", () => {
    const end = placeCard(base(), { type: "d", size: "lg" }, "one", { id: "d1" });
    expect(end.section).toBe("one");
    expect(ids(end.layout, "one")).toEqual(["a1", "b1", "d1"]);
    const before = placeCard(base(), { type: "d", size: "lg" }, "one", { id: "d1", before: "b1" });
    expect(ids(before.layout, "one")).toEqual(["a1", "d1", "b1"]);
  });

  it("shows a one-of-a-kind card instead of doubling it", () => {
    const hidden = patchSection(patchCard(base(), "a1", { hidden: true }), "one", { hidden: true });
    const result = placeCard(hidden, { type: "a", size: "sm" }, "two");
    expect(allCards(result.layout).filter((c) => c.type === "a")).toHaveLength(1);
    expect(allCards(result.layout)[0].hidden).toBe(false);
    expect(result.layout.sections[0].hidden).toBe(false);
    expect(result.section).toBe("one");
  });

  it("repeats repeatable cards, and one shortcut per page", () => {
    const twice = placeCard(base(), { type: "a", size: "sm", repeat: true }, "two", { id: "a2" });
    expect(allCards(twice.layout).filter((c) => c.type === "a")).toHaveLength(2);
    const s1 = placeCard(base(), { type: "shortcut", size: "xs", shortcut: true, repeat: true, settings: { href: "/x" } }, "two", { id: "s1" }).layout;
    const again = placeCard(s1, { type: "shortcut", size: "xs", shortcut: true, repeat: true, settings: { href: "/x" } }, "two", { id: "s2" }).layout;
    const other = placeCard(s1, { type: "shortcut", size: "xs", shortcut: true, repeat: true, settings: { href: "/y" } }, "two", { id: "s3" }).layout;
    expect(allCards(again).filter((c) => c.type === "shortcut")).toHaveLength(1);
    expect(allCards(other).filter((c) => c.type === "shortcut")).toHaveLength(2);
  });

  it("makes a new section for NEW_SECTION or an unknown one", () => {
    const result = placeCard(base(), { type: "d", size: "sm" }, NEW_SECTION, { id: "d1", newSectionId: "fresh" });
    expect(result.section).toBe("fresh");
    expect(result.layout.sections.at(-1)).toMatchObject({ id: "fresh", title: "My cards", cards: [{ id: "d1", type: "d" }] });
  });
});

describe("mergeTemplate", () => {
  const template: Layout<T> = {
    v: 1,
    template: "standard",
    sections: [
      { id: "one", title: "One", style: "grid", cards: [{ id: "a-1", type: "a", size: "sm" }, { id: "d-1", type: "d", size: "md" }] },
      { id: "extra", title: "Extra", style: "grid", cards: [{ id: "shortcut-1", type: "shortcut", size: "xs" }] },
    ],
  };

  it("records every type on a first load without changing cards", () => {
    const merged = mergeTemplate(base(), template, TYPES);
    expect(merged.seen).toEqual([...TYPES]);
    expect(merged.sections).toEqual(base().sections);
  });

  it("adds card types that are new since the last save to their template section", () => {
    const saved = { ...base(), seen: ["a", "b", "c"] };
    const merged = mergeTemplate(saved, template, TYPES);
    expect(ids(merged, "one")).toEqual(["a1", "b1", "d-1"]);
    expect(merged.sections.at(-1)).toMatchObject({ id: "extra", title: "Extra", cards: [{ type: "shortcut" }] });
    expect(merged.seen).toEqual([...TYPES]);
  });

  it("doesn't bring back cards the person removed", () => {
    const removed = { ...removeCard(base(), "a1"), seen: [...TYPES] };
    expect(mergeTemplate(removed, template, TYPES)).toBe(removed);
  });

  it("only records new types on a blank layout", () => {
    const blank: Layout<T> = { v: 1, template: "blank", sections: [], seen: ["a"] };
    const merged = mergeTemplate(blank, template, TYPES);
    expect(merged.sections).toEqual([]);
    expect(merged.seen).toEqual([...TYPES]);
  });

  it("works with the real Standard template", () => {
    const old = copy(ADMIN_STANDARD);
    old.sections = old.sections.filter((s) => s.id !== "planning");
    const merged = mergeTemplate({ ...old, seen: ADMIN_CARD_TYPES.filter((t) => !t.startsWith("chart_") && t !== "schedule_calendar" && t !== "pipeline_summary") }, ADMIN_STANDARD, ADMIN_CARD_TYPES);
    expect(merged.sections.at(-1)!.cards.map((c) => c.type)).toEqual(["chart_revenue", "schedule_calendar", "pipeline_summary"]);
  });
});

describe("templates and registry", () => {
  it("every card type has metadata, and template card ids are unique", () => {
    for (const type of ADMIN_CARD_TYPES) expect(CARDS[type as AdminCardType]).toBeTruthy();
    const all = allCards(ADMIN_STANDARD).map((c) => c.id);
    expect(new Set(all).size).toBe(all.length);
  });

  it("Standard keeps every tile of the original command center", () => {
    const types = allCards(ADMIN_STANDARD).map((c) => c.type);
    for (const t of ["stat_revenue", "stat_orders", "stat_aov", "stat_jobs", "stat_print_ready", "stat_proofing", "stat_approvals", "stat_messages",
      "stat_completion", "stat_products", "production_health", "order_pipeline", "alerts", "recent_orders", "recent_messages", "top_products", "production_queue"]) {
      expect(types).toContain(t);
    }
  });
});

describe("helpers", () => {
  it("newest picks the most recently changed copy (local wins ties)", () => {
    const a = { ...base(), updatedAt: "2026-01-01T00:00:00Z" };
    const b = { ...base(), updatedAt: "2026-02-01T00:00:00Z" };
    expect(newest(a, b)).toBe(b);
    expect(newest(b, a)).toBe(b);
    expect(newest(a, { ...a })).toBe(a);
    expect(newest(null, b)).toBe(b);
    expect(newest(a, null)).toBe(a);
  });

  it("sizeForFraction maps a dragged width to the nearest size", () => {
    expect(sizeForFraction(0.1, "grid")).toBe("xs");
    expect(sizeForFraction(0.5, "grid")).toBe("lg");
    expect(sizeForFraction(0.95, "grid")).toBe("xl");
    expect(sizeForFraction(0.3, "row")).toBe("md");
  });
});

function patchSection(layout: Layout<T>, id: string, patch: Partial<Layout<T>["sections"][number]>): Layout<T> {
  return { ...layout, sections: layout.sections.map((s) => (s.id === id ? { ...s, ...patch } : s)) };
}
