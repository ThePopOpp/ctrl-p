// Date ranges for Reports, counted in the shop's time zone (Phoenix, no DST).
// Dates are "YYYY-MM-DD"; `until` is inclusive.

export const SHOP_TIME_ZONE = "America/Phoenix";

export const RANGES = [
  { id: "7d", label: "7 days" },
  { id: "30d", label: "30 days" },
  { id: "90d", label: "90 days" },
  { id: "12m", label: "12 months" },
  { id: "ytd", label: "Year to date" },
] as const;
export type RangeId = (typeof RANGES)[number]["id"] | "custom";

export const isRange = (value: string | null | undefined): value is RangeId => value === "custom" || RANGES.some((range) => range.id === value);

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function todayIn(timeZone = SHOP_TIME_ZONE, now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function shiftDay(day: string, days: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export type Bucket = "day" | "month";

/** Daily rows for ranges up to ~2 months, monthly after that. */
export function bucketFor(since: string, until: string): Bucket {
  const days = (Date.parse(until) - Date.parse(since)) / 86_400_000;
  return days <= 62 ? "day" : "month";
}

export function rangeDates(range: RangeId, today: string, custom?: { since?: string | null; until?: string | null }) {
  if (range === "custom" && custom?.since && custom.until && DAY.test(custom.since) && DAY.test(custom.until) && custom.since <= custom.until) {
    return { since: custom.since, until: custom.until, bucket: bucketFor(custom.since, custom.until) };
  }
  const until = today;
  const since =
    range === "7d" ? shiftDay(until, -6)
      : range === "90d" ? shiftDay(until, -89)
        : range === "12m" ? `${shiftDay(until, -365).slice(0, 7)}-01`
          : range === "ytd" ? `${until.slice(0, 4)}-01-01`
            : shiftDay(until, -29);
  return { since, until, bucket: bucketFor(since, until) };
}

/** Shop-local calendar day of a timestamp. */
export function localDay(iso: string | null | undefined, timeZone = SHOP_TIME_ZONE): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return todayIn(timeZone, date);
}

/**
 * UTC instants bounding [since, until] in the shop's zone, for database
 * filters. Phoenix is UTC-7 all year, so local midnight is 07:00Z.
 */
export function rangeInstants(since: string, until: string) {
  return { from: `${since}T07:00:00.000Z`, to: `${shiftDay(until, 1)}T07:00:00.000Z` };
}

export function periodOf(day: string, bucket: Bucket) {
  return bucket === "month" ? day.slice(0, 7) : day;
}

/** Every period between since and until (so empty days/months still show as 0). */
export function periodsBetween(since: string, until: string, bucket: Bucket): string[] {
  const out: string[] = [];
  if (bucket === "month") {
    let month = since.slice(0, 7);
    const last = until.slice(0, 7);
    let guard = 0;
    while (month <= last && guard++ < 240) {
      out.push(month);
      const [year, m] = month.split("-").map(Number);
      month = m === 12 ? `${year + 1}-01` : `${year}-${String(m + 1).padStart(2, "0")}`;
    }
    return out;
  }
  let current = since;
  let guard = 0;
  while (current <= until && guard++ < 800) {
    out.push(current);
    current = shiftDay(current, 1);
  }
  return out;
}
