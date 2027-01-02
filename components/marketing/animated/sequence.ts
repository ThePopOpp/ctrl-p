// Pure helpers for the list and text animations (unit tested in
// sequence.test.ts).

export type ListSlot = {
  /** Position in the endless sequence; use it as the React key so a new slot mounts (and animates in). */
  seq: number;
  /** Which item it shows (seq modulo the item count). */
  index: number;
};

/**
 * The slots an <AnimatedList> shows after `count` items have dropped in:
 * newest first, at most `visible` of them plus one more that is on its way out
 * under the fade at the bottom. Items repeat once the list runs out, so the
 * feed loops forever.
 */
export function listWindow(count: number, length: number, visible: number): ListSlot[] {
  if (length <= 0 || visible <= 0 || count <= 0) return [];
  const keep = Math.min(count, visible + 1);
  const out: ListSlot[] = [];
  for (let i = 0; i < keep; i++) {
    const seq = count - 1 - i;
    out.push({ seq, index: seq % length });
  }
  return out;
}

export const SCRAMBLE_GLYPHS = "ABCDEFGHJKLMNPQRSTUVWXYZ0123456789#%&*+=/<>";

/**
 * One frame of a "decoder" reveal: the first `progress` share of the
 * characters are already resolved, the rest are random glyphs. Spaces and
 * punctuation that separate words stay put so the shape of the text holds.
 * `rand` returns 0…1 (Math.random in the browser; seeded in tests).
 */
export function scrambleFrame(text: string, progress: number, rand: () => number = Math.random): string {
  const p = Math.max(0, Math.min(1, progress));
  const chars = Array.from(text);
  const settled = Math.floor(chars.length * p);
  return chars
    .map((ch, i) => {
      if (i < settled || /[\s.,·:;!?'"()\-–—/]/.test(ch)) return ch;
      return SCRAMBLE_GLYPHS[Math.floor(rand() * SCRAMBLE_GLYPHS.length) % SCRAMBLE_GLYPHS.length];
    })
    .join("");
}

/** The longest string in a list (the width a rotating word needs), by character count. */
export function longest(words: readonly string[]): string {
  return words.reduce((a, b) => (Array.from(b).length > Array.from(a).length ? b : a), "");
}

/**
 * For a loop of `n` steps joined by beams (beam k runs from step k to step
 * k + 1, wrapping), after `tick` advances: which run of beam k is the latest
 * (use it as the beam's playKey), or null if it hasn't fired yet. Beam k
 * fires on every tick that lands on step k + 1.
 */
export function beamRun(tick: number, k: number, n: number): number | null {
  if (n <= 0 || tick < k + 1) return null;
  return Math.floor((tick - (k + 1)) / n);
}
