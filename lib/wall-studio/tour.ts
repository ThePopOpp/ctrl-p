// ─── Wall Studio guided tour (pure) ──────────────────────────────────────────
//
// The first-run walkthrough of the editor: which steps to show (some depend on
// what's on the wall), moving between them, where to put the step card next to
// its spotlight, and whether to start it at all (localStorage). The UI lives in
// components/wall-studio/editor/tour.tsx; the elements it points at carry
// `data-tour="…"` attributes.

/** Saved once the tour is finished or turned off ("done" | "optout"). */
export const TOUR_KEY = "ctrlp-wall-studio-tour-v1";
/** The old "Got it" hints: anyone who dismissed them has seen the basics, so the tour doesn't start by itself. */
export const LEGACY_HINTS_KEY = "ctrlp-wall-studio-hints-v1";

export type TourContext = {
  /** The selected wall has a design (the height handles exist). */
  hasDesign: boolean;
  /** The selected wall's design is a color-match one (paint colour picker). */
  colorMatch: boolean;
};

export type TourStep = {
  id: string;
  title: string;
  body: string;
  /**
   * CSS selectors tried in order: the first one with a visible match is spotlit
   * (all of its visible matches, as one box, so "a, b" lights both). None visible = a centred card.
   */
  targets: string[];
  /** Tool panel to open first on a wide screen (the desktop flyout). */
  tool?: "designs" | "adjust" | "cutouts";
  /** Only shown when this is true. */
  requires?: keyof TourContext;
};

export const TOUR_STEPS: TourStep[] = [
  {
    id: "photo",
    title: "Start with your wall",
    body: "Pick a sample room in Scenes, or upload or take a photo of your own wall in My photos.",
    targets: ['[data-tour="tool-scenes"], [data-tour="tool-photos"]'],
  },
  {
    id: "corners",
    title: "Fit the wall",
    body: "Drag the four round corners onto the corners of your wall. The AI tool can find the wall for you, and Measure sets its real size for an exact price.",
    targets: ["[data-corner]", '[data-tour="canvas"]'],
  },
  {
    id: "designs",
    title: "Choose a design",
    body: "Narrow the list with the Type and Style filters, then pick a design to put it on the selected wall.",
    targets: ['[data-tour="designs"]', '[data-tour="tool-designs"]'],
    tool: "designs",
  },
  {
    id: "adjust",
    title: "Adjust it",
    body: "Set the pattern's scale, rotation and position, how high up the wall it runs, and match the room's lighting.",
    // The open flyout and its rail button, as one box (just the tool button on a phone).
    targets: ['[data-tour="flyout"], [data-tour="tool-adjust"]'],
    tool: "adjust",
  },
  {
    id: "height",
    title: "Top and bottom handles",
    body: "Drag the top handle down to stop the design partway up, like a wainscot. Drag the bottom handle up to run it down from the ceiling instead.",
    targets: ["[data-cover]"],
    requires: "hasDesign",
  },
  {
    id: "cutouts",
    title: "Keep windows and doors clear",
    body: "Outline windows, doors and other openings in Cutouts so the design goes around them. Cutouts don't change the price.",
    targets: ['[data-tour="flyout"], [data-tour="tool-cutouts"]'],
    tool: "cutouts",
  },
  {
    id: "paint",
    title: "Match your paint",
    body: "This design can be painted any color. Pick a swatch, type a color code, or match a color from your photo.",
    targets: ['[data-tour="paint"]', '[data-tour="tool-designs"]'],
    requires: "colorMatch",
  },
  {
    id: "compare",
    title: "Before and after",
    body: "Compare shows your bare wall and the new look side by side. Drag the divider, or press C.",
    targets: ['[data-tour="compare"]', '[data-tour="more"]'],
  },
  {
    id: "cart",
    title: "Price and cart",
    body: "The price follows the covered area of every wall. When it looks right, add it to your cart. You can take this tour again from the Tour button.",
    targets: ['[data-tour="cart"]'],
  },
];

/** The steps for what's on the wall now. */
export function tourSteps(ctx: TourContext, steps: TourStep[] = TOUR_STEPS): TourStep[] {
  return steps.filter((s) => !s.requires || ctx[s.requires]);
}

/** "3 of 8" */
export function stepLabel(index: number, count: number): string {
  return `${Math.min(count, index + 1)} of ${count}`;
}

// ─── Moving through it ───────────────────────────────────────────────────────

export type TourState = { open: boolean; index: number };
export type TourAction =
  | { type: "start" }
  | { type: "next"; count: number }
  | { type: "back" }
  | { type: "goto"; index: number; count: number }
  | { type: "close" };

export const TOUR_CLOSED: TourState = { open: false, index: 0 };

/** `next` on the last step closes the tour (finished). */
export function tourReducer(state: TourState, action: TourAction): TourState {
  switch (action.type) {
    case "start":
      return { open: true, index: 0 };
    case "next":
      if (!state.open) return state;
      return state.index + 1 >= action.count ? { open: false, index: 0 } : { open: true, index: state.index + 1 };
    case "back":
      return state.open && state.index > 0 ? { open: true, index: state.index - 1 } : state;
    case "goto":
      return state.open ? { open: true, index: Math.max(0, Math.min(action.count - 1, Math.floor(action.index))) } : state;
    case "close":
      return state.open ? { open: false, index: 0 } : state;
  }
}

/** What a key does while the tour is open (null = leave the key alone). */
export function tourKeyAction(key: string): "skip" | "next" | "back" | null {
  if (key === "Escape" || key === "Esc") return "skip";
  if (key === "ArrowRight" || key === "ArrowDown") return "next";
  if (key === "ArrowLeft" || key === "ArrowUp") return "back";
  return null;
}

// ─── Remembering it ──────────────────────────────────────────────────────────

type Reader = Pick<Storage, "getItem">;
type Writer = Pick<Storage, "setItem">;

/** Start by itself only for someone who hasn't finished, turned off, or dismissed the old hints. */
export function shouldAutoStart(storage: Reader | null | undefined): boolean {
  if (!storage) return false;
  try {
    return !storage.getItem(TOUR_KEY) && !storage.getItem(LEGACY_HINTS_KEY);
  } catch {
    // Storage blocked: don't nag on every visit.
    return false;
  }
}

/**
 * How the tour ended. Finishing it, or ticking "Don't show this again", is saved;
 * skipping without the tick isn't (it comes back next visit).
 */
export function tourOutcome(how: "finish" | "skip", optOut: boolean): "done" | "optout" | null {
  if (optOut) return "optout";
  return how === "finish" ? "done" : null;
}

export function saveTourOutcome(storage: Writer | null | undefined, outcome: "done" | "optout" | null): void {
  if (!storage || !outcome) return;
  try {
    storage.setItem(TOUR_KEY, outcome);
  } catch {
    /* storage blocked */
  }
}

// ─── Placing the card ────────────────────────────────────────────────────────

export type Rect = { x: number; y: number; w: number; h: number };
export type Size = { w: number; h: number };
export type CardPlacement =
  | { mode: "float"; side: "bottom" | "top" | "right" | "left"; x: number; y: number }
  /** A sheet across the bottom (or the top, when the target is low on the screen). */
  | { mode: "sheet"; edge: "bottom" | "top" }
  | { mode: "center" };

/** One box around several (null for none). */
export function unionRect(rects: Rect[]): Rect | null {
  const live = rects.filter((r) => r.w > 0 && r.h > 0);
  if (!live.length) return null;
  const x0 = Math.min(...live.map((r) => r.x));
  const y0 = Math.min(...live.map((r) => r.y));
  const x1 = Math.max(...live.map((r) => r.x + r.w));
  const y1 = Math.max(...live.map((r) => r.y + r.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** The spotlight hole: the target plus padding, kept on screen. */
export function spotlightRect(target: Rect, viewport: Size, pad = 6): Rect {
  const x0 = Math.max(2, target.x - pad);
  const y0 = Math.max(2, target.y - pad);
  const x1 = Math.min(viewport.w - 2, target.x + target.w + pad);
  const y1 = Math.min(viewport.h - 2, target.y + target.h + pad);
  return { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) };
}

/** Below 640 px wide the card is always a sheet. */
export const SHEET_BELOW = 640;

/**
 * Where the step card goes: beside the spotlight (below, above, right, then left,
 * whichever fits), else a sheet on the screen edge away from the target; centred
 * when nothing is spotlit. Coordinates are the card's top-left, in viewport px.
 */
export function placeCard(target: Rect | null, card: Size, viewport: Size, gap = 12, margin = 12): CardPlacement {
  if (!target) return viewport.w < SHEET_BELOW ? { mode: "sheet", edge: "bottom" } : { mode: "center" };
  const away = (): CardPlacement => ({ mode: "sheet", edge: target.y + target.h / 2 > viewport.h / 2 ? "top" : "bottom" });
  if (viewport.w < SHEET_BELOW) return away();

  const clampX = (x: number) => Math.max(margin, Math.min(viewport.w - card.w - margin, x));
  const clampY = (y: number) => Math.max(margin, Math.min(viewport.h - card.h - margin, y));
  const cx = target.x + target.w / 2 - card.w / 2;
  const cy = target.y + target.h / 2 - card.h / 2;
  const below = target.y + target.h + gap;
  const above = target.y - gap - card.h;
  const right = target.x + target.w + gap;
  const left = target.x - gap - card.w;
  const fitsW = card.w + margin * 2 <= viewport.w;
  const fitsH = card.h + margin * 2 <= viewport.h;

  if (fitsW && below + card.h + margin <= viewport.h) return { mode: "float", side: "bottom", x: clampX(cx), y: below };
  if (fitsW && above >= margin) return { mode: "float", side: "top", x: clampX(cx), y: above };
  if (fitsH && right + card.w + margin <= viewport.w) return { mode: "float", side: "right", x: right, y: clampY(cy) };
  if (fitsH && left >= margin) return { mode: "float", side: "left", x: left, y: clampY(cy) };
  return away();
}
