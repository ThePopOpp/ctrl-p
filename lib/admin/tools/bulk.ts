// Small, pure helpers for the admin tool pages built on CollectionView
// (Media library, Documents, Knowledge): date buckets for stats and filters,
// tag edits for the quick-action bar, and sizes.

/** True when `iso` falls in the same calendar month as `now` (local time). */
export function isThisMonth(iso: string | null | undefined, now = new Date()) {
  if (!iso) return false;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return false;
  return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth();
}

/** True when `iso` is within the last `days` days (and not in the future by more than a minute). */
export function withinLastDays(iso: string | null | undefined, days: number, now = new Date()) {
  if (!iso) return false;
  const time = new Date(iso).getTime();
  if (Number.isNaN(time)) return false;
  return time >= now.getTime() - days * 86_400_000 && time <= now.getTime() + 60_000;
}

/** "a, b , ,c" -> ["a", "b", "c"] (trimmed, no blanks, no repeats, case kept). */
export function parseTags(input: string) {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of input.split(",")) {
    const tag = raw.trim().slice(0, 60);
    const key = tag.toLowerCase();
    if (!tag || seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
  }
  return out;
}

/** `existing` plus the tags in `input`, skipping ones already there (any case). Max 20, like the API. */
export function addTags(existing: string[], input: string) {
  const have = new Set(existing.map((tag) => tag.toLowerCase()));
  const next = [...existing];
  for (const tag of parseTags(input)) {
    if (have.has(tag.toLowerCase())) continue;
    have.add(tag.toLowerCase());
    next.push(tag);
  }
  return next.slice(0, 20);
}

/** `existing` without the tags in `input` (any case). */
export function removeTags(existing: string[], input: string) {
  const drop = new Set(parseTags(input).map((tag) => tag.toLowerCase()));
  return existing.filter((tag) => !drop.has(tag.toLowerCase()));
}

/** Every tag used by `rows`, sorted, without repeats (first spelling wins). */
export function allTags(rows: { tags: string[] }[]) {
  const byKey = new Map<string, string>();
  for (const row of rows) for (const tag of row.tags) if (!byKey.has(tag.toLowerCase())) byKey.set(tag.toLowerCase(), tag);
  return [...byKey.values()].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
}

/** Sum of the sizes that are known. */
export function sumBytes<T>(rows: T[], size: (row: T) => number | null | undefined) {
  return rows.reduce((total, row) => total + (Number(size(row)) || 0), 0);
}

/** "1 file" / "3 files". */
export const plural = (count: number, one: string, many = `${one}s`) => `${count.toLocaleString()} ${count === 1 ? one : many}`;
