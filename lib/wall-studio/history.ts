// ─── Undo / redo history (pure) ──────────────────────────────────────────────
//
// `commit` records a step. Drags record one step for the whole gesture:
// `checkpoint` at pointer-down, then `replace` on every move (no new step),
// and `settle` at pointer-up drops the checkpoint if nothing changed.

export type History<T> = { past: T[]; present: T; future: T[] };

export const HISTORY_LIMIT = 60;

export function createHistory<T>(present: T): History<T> {
  return { past: [], present, future: [] };
}

function capped<T>(past: T[]): T[] {
  return past.length > HISTORY_LIMIT ? past.slice(past.length - HISTORY_LIMIT) : past;
}

/** A new step: the old present goes on the undo stack, redo is cleared. */
export function commit<T>(h: History<T>, next: T): History<T> {
  if (next === h.present) return h;
  return { past: capped([...h.past, h.present]), present: next, future: [] };
}

/** Change the present without a new step (during a drag). */
export function replace<T>(h: History<T>, next: T): History<T> {
  return next === h.present ? h : { ...h, present: next };
}

/** Start of a gesture: remember the present as an undo step. */
export function checkpoint<T>(h: History<T>): History<T> {
  return { past: capped([...h.past, h.present]), present: h.present, future: [] };
}

/** End of a gesture: drop the checkpoint if the present didn't change. */
export function settle<T>(h: History<T>, same: (a: T, b: T) => boolean = (a, b) => a === b): History<T> {
  const last = h.past[h.past.length - 1];
  if (last !== undefined && same(last, h.present)) return { ...h, past: h.past.slice(0, -1) };
  return h;
}

export function undo<T>(h: History<T>): History<T> {
  if (!h.past.length) return h;
  const prev = h.past[h.past.length - 1];
  return { past: h.past.slice(0, -1), present: prev, future: [h.present, ...h.future] };
}

export function redo<T>(h: History<T>): History<T> {
  if (!h.future.length) return h;
  const [next, ...rest] = h.future;
  return { past: capped([...h.past, h.present]), present: next, future: rest };
}

/** Replace everything (loading a saved look): no undo back past it. */
export function reset<T>(present: T): History<T> {
  return createHistory(present);
}
