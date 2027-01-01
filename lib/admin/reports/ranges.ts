// Date ranges for Reports and the dashboard, counted in the organization's
// time zone (Settings -> Organization; Phoenix by default). Dates are
// "YYYY-MM-DD"; `until` is inclusive. Zones with daylight saving are handled.

export const SHOP_TIME_ZONE = "America/Phoenix";

/** The zone if Intl knows it, otherwise the shop default. */
export function safeTimeZone(timeZone: string | null | undefined): string {
  if (!timeZone) return SHOP_TIME_ZONE;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return timeZone;
  } catch {
    return SHOP_TIME_ZONE;
  }
}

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

/** Shop-local calendar day of a timestamp. A bare "YYYY-MM-DD" is already a day. */
export function localDay(iso: string | null | undefined, timeZone = SHOP_TIME_ZONE): string | null {
  if (!iso) return null;
  if (DAY.test(iso)) return iso;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return todayIn(timeZone, date);
}

/** Minutes the zone is ahead of UTC at this instant (Phoenix: -420). */
export function zoneOffsetMinutes(timeZone: string, at: number): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(at));
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"), get("second"));
  return Math.round((asUtc - Math.floor(at / 1000) * 1000) / 60_000);
}

/** The UTC instant of local midnight at the start of `day` in the zone. */
export function zoneMidnight(day: string, timeZone = SHOP_TIME_ZONE): string {
  const guess = Date.parse(`${day}T00:00:00Z`);
  let at = guess - zoneOffsetMinutes(timeZone, guess) * 60_000;
  // Once more with the offset at the answer itself, for days that change offset.
  at = guess - zoneOffsetMinutes(timeZone, at) * 60_000;
  return new Date(at).toISOString();
}

/** UTC instants bounding [since, until] in the zone, for database filters. */
export function rangeInstants(since: string, until: string, timeZone = SHOP_TIME_ZONE) {
  return { from: zoneMidnight(since, timeZone), to: zoneMidnight(shiftDay(until, 1), timeZone) };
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
