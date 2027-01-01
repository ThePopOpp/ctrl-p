import { describe, expect, it } from "vitest";

import {
  LEGACY_HINTS_KEY,
  placeCard,
  saveTourOutcome,
  shouldAutoStart,
  spotlightRect,
  stepLabel,
  TOUR_CLOSED,
  TOUR_KEY,
  TOUR_STEPS,
  tourKeyAction,
  tourOutcome,
  tourReducer,
  tourSteps,
  unionRect,
} from "@/lib/wall-studio/tour";

const store = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
};

describe("tour steps", () => {
  it("walks the core features in order", () => {
    expect(TOUR_STEPS.map((s) => s.id)).toEqual(["photo", "corners", "designs", "adjust", "height", "cutouts", "paint", "compare", "cart"]);
    for (const s of TOUR_STEPS) {
      expect(s.title.length).toBeGreaterThan(0);
      expect(s.body.length).toBeLessThan(220);
      expect(s.targets.length).toBeGreaterThan(0);
    }
  });

  it("leaves out what isn't on the wall", () => {
    expect(tourSteps({ hasDesign: false, colorMatch: false }).map((s) => s.id)).toEqual(["photo", "corners", "designs", "adjust", "cutouts", "compare", "cart"]);
    expect(tourSteps({ hasDesign: true, colorMatch: false })).toHaveLength(8);
    expect(tourSteps({ hasDesign: true, colorMatch: true })).toHaveLength(9);
  });

  it("counts steps", () => {
    expect(stepLabel(2, 8)).toBe("3 of 8");
    expect(stepLabel(9, 8)).toBe("8 of 8");
  });
});

describe("moving through the tour", () => {
  it("starts, steps forward and back, and finishes after the last step", () => {
    let s = tourReducer(TOUR_CLOSED, { type: "start" });
    expect(s).toEqual({ open: true, index: 0 });
    s = tourReducer(s, { type: "back" });
    expect(s.index).toBe(0);
    s = tourReducer(s, { type: "next", count: 2 });
    expect(s).toEqual({ open: true, index: 1 });
    s = tourReducer(s, { type: "back" });
    expect(s.index).toBe(0);
    s = tourReducer(tourReducer(s, { type: "next", count: 2 }), { type: "next", count: 2 });
    expect(s.open).toBe(false);
  });

  it("jumps within range and ignores moves while closed", () => {
    const open = tourReducer(TOUR_CLOSED, { type: "start" });
    expect(tourReducer(open, { type: "goto", index: 99, count: 5 }).index).toBe(4);
    expect(tourReducer(open, { type: "goto", index: -3, count: 5 }).index).toBe(0);
    expect(tourReducer(TOUR_CLOSED, { type: "next", count: 5 })).toBe(TOUR_CLOSED);
    expect(tourReducer(TOUR_CLOSED, { type: "close" })).toBe(TOUR_CLOSED);
    expect(tourReducer(open, { type: "close" }).open).toBe(false);
  });

  it("maps keys: Esc skips, arrows move", () => {
    expect(tourKeyAction("Escape")).toBe("skip");
    expect(tourKeyAction("ArrowRight")).toBe("next");
    expect(tourKeyAction("ArrowLeft")).toBe("back");
    expect(tourKeyAction("a")).toBeNull();
    expect(tourKeyAction("Enter")).toBeNull();
  });
});

describe("remembering the tour", () => {
  it("starts for new visitors only", () => {
    expect(shouldAutoStart(store())).toBe(true);
    expect(shouldAutoStart(store({ [TOUR_KEY]: "done" }))).toBe(false);
    expect(shouldAutoStart(store({ [TOUR_KEY]: "optout" }))).toBe(false);
    // Dismissed the old "Got it" hints: not shown again.
    expect(shouldAutoStart(store({ [LEGACY_HINTS_KEY]: "1" }))).toBe(false);
    expect(shouldAutoStart(null)).toBe(false);
    expect(
      shouldAutoStart({
        getItem: () => {
          throw new Error("blocked");
        },
      }),
    ).toBe(false);
  });

  it("saves finishing and opting out, not a plain skip", () => {
    expect(tourOutcome("finish", false)).toBe("done");
    expect(tourOutcome("skip", true)).toBe("optout");
    expect(tourOutcome("finish", true)).toBe("optout");
    expect(tourOutcome("skip", false)).toBeNull();
    const s = store();
    saveTourOutcome(s, null);
    expect(s.m.size).toBe(0);
    saveTourOutcome(s, "optout");
    expect(s.getItem(TOUR_KEY)).toBe("optout");
    expect(shouldAutoStart(s)).toBe(false);
    expect(() =>
      saveTourOutcome(
        {
          setItem: () => {
            throw new Error("full");
          },
        },
        "done",
      ),
    ).not.toThrow();
  });
});

describe("placing the card", () => {
  const vp = { w: 1280, h: 800 };
  const card = { w: 320, h: 180 };

  it("joins several targets into one box", () => {
    expect(unionRect([])).toBeNull();
    expect(unionRect([{ x: 10, y: 10, w: 0, h: 0 }])).toBeNull();
    expect(unionRect([{ x: 10, y: 20, w: 30, h: 40 }, { x: 100, y: 5, w: 10, h: 10 }])).toEqual({ x: 10, y: 5, w: 100, h: 55 });
  });

  it("pads the spotlight and keeps it on screen", () => {
    expect(spotlightRect({ x: 100, y: 100, w: 50, h: 20 }, vp)).toEqual({ x: 94, y: 94, w: 62, h: 32 });
    expect(spotlightRect({ x: 0, y: 0, w: 50, h: 20 }, vp)).toEqual({ x: 2, y: 2, w: 54, h: 24 });
  });

  it("goes below, then above, then beside the target", () => {
    expect(placeCard({ x: 500, y: 100, w: 100, h: 40 }, card, vp)).toEqual({ mode: "float", side: "bottom", x: 390, y: 152 });
    expect(placeCard({ x: 500, y: 700, w: 100, h: 40 }, card, vp)).toMatchObject({ mode: "float", side: "top", y: 508 });
    // A tall panel on the left: beside it.
    expect(placeCard({ x: 76, y: 48, w: 300, h: 740 }, card, vp)).toMatchObject({ mode: "float", side: "right", x: 388 });
    // A tall panel on the right: to its left.
    expect(placeCard({ x: 940, y: 48, w: 340, h: 740 }, card, vp)).toMatchObject({ mode: "float", side: "left", x: 608 });
  });

  it("keeps the card on screen near the edges", () => {
    const p = placeCard({ x: 4, y: 60, w: 40, h: 40 }, card, vp);
    expect(p).toMatchObject({ mode: "float", side: "bottom", x: 12 });
  });

  it("uses a sheet on phones, away from the target", () => {
    const phone = { w: 390, h: 760 };
    expect(placeCard({ x: 10, y: 700, w: 100, h: 50 }, card, phone)).toEqual({ mode: "sheet", edge: "top" });
    expect(placeCard({ x: 10, y: 100, w: 100, h: 50 }, card, phone)).toEqual({ mode: "sheet", edge: "bottom" });
    expect(placeCard(null, card, phone)).toEqual({ mode: "sheet", edge: "bottom" });
  });

  it("centres the card with nothing to point at, and falls back to a sheet when nothing fits", () => {
    expect(placeCard(null, card, vp)).toEqual({ mode: "center" });
    expect(placeCard({ x: 0, y: 0, w: 1280, h: 800 }, card, vp)).toEqual({ mode: "sheet", edge: "bottom" });
  });
});
