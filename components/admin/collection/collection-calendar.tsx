"use client";

import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// The month calendar behind CollectionView's Calendar view (after Echo's
// PeriodCalendar, month period). The page says which date each item falls on;
// the calendar shows chips in a 6-week grid on wider screens and an agenda of
// the busy days on phones. Prev / Today / Next move a month at a time.

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const at = (y: number, m: number, d: number) => new Date(y, m, d);
const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const monthCells = (y: number, m: number) => Array.from({ length: 42 }, (_, i) => at(y, m, 1 - at(y, m, 1).getDay() + i));

/** Parses an ISO date or datetime; a bare date is read as local midnight. */
export function parseDay(value: string | null | undefined): Date | null {
  if (!value) return null;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function CollectionCalendar<T>({
  rows,
  getId,
  dateOf,
  chip,
  row,
  toolbar,
  noun,
}: {
  rows: T[];
  getId: (item: T) => string;
  dateOf: (item: T) => string | null;
  chip: (item: T) => React.ReactNode;
  row: (item: T) => React.ReactNode;
  toolbar?: React.ReactNode;
  noun: string;
}) {
  const { byDay, undated, start } = useMemo(() => {
    const map = new Map<string, T[]>();
    let none = 0;
    let closest: Date | null = null;
    const now = Date.now();
    const dated: { item: T; at: Date }[] = [];
    for (const item of rows) {
      const date = parseDay(dateOf(item));
      if (!date) {
        none += 1;
        continue;
      }
      dated.push({ item, at: date });
      if (!closest || Math.abs(date.getTime() - now) < Math.abs(closest.getTime() - now)) closest = date;
    }
    dated.sort((a, b) => a.at.getTime() - b.at.getTime());
    for (const { item, at: date } of dated) {
      const key = dayKey(date);
      const list = map.get(key);
      if (list) list.push(item);
      else map.set(key, [item]);
    }
    // Open on this month if anything falls in it, otherwise on the month of the
    // item nearest today (so a list of old items doesn't open on a blank page).
    const today = new Date();
    const hasThisMonth = dated.some(({ at: date }) => date.getFullYear() === today.getFullYear() && date.getMonth() === today.getMonth());
    const first: Date = hasThisMonth || !closest ? today : closest;
    return { byDay: map, undated: none, start: at(first.getFullYear(), first.getMonth(), 1) };
  }, [rows, dateOf]);

  const [cursor, setCursor] = useState<Date | null>(null);
  const month = cursor ?? start;
  const y = month.getFullYear();
  const m = month.getMonth();
  const today = new Date();
  const itemsOn = (d: Date) => byDay.get(dayKey(d)) ?? [];
  const days = Array.from({ length: new Date(y, m + 1, 0).getDate() }, (_, i) => at(y, m, i + 1));
  const busy = days.filter((d) => itemsOn(d).length > 0);
  const inMonth = busy.reduce((sum, d) => sum + itemsOn(d).length, 0);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <Button size="icon-sm" variant="outline" aria-label="Previous month" onClick={() => setCursor(at(y, m - 1, 1))}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button size="sm" variant="outline" onClick={() => setCursor(at(today.getFullYear(), today.getMonth(), 1))}>
            Today
          </Button>
          <Button size="icon-sm" variant="outline" aria-label="Next month" onClick={() => setCursor(at(y, m + 1, 1))}>
            <ChevronRight className="h-4 w-4" />
          </Button>
          <h3 className="ml-1 truncate font-semibold" aria-live="polite">
            {month.toLocaleDateString("en-US", { month: "long", year: "numeric" })}
          </h3>
          <span className="hidden text-xs text-muted-foreground sm:inline">· {inMonth} {noun}</span>
        </div>
        {toolbar}
      </div>

      <div className="hidden overflow-hidden rounded-2xl border bg-card sm:block">
        <div className="grid grid-cols-7 border-b bg-muted/40 text-xs text-muted-foreground">
          {WEEKDAYS.map((d) => (
            <div key={d} className="px-2 py-1.5">{d}</div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {monthCells(y, m).map((d) => {
            const items = itemsOn(d);
            const outside = d.getMonth() !== m;
            return (
              <div
                key={d.toISOString()}
                className={cn("min-h-28 min-w-0 space-y-1 border-b border-r p-1.5 [&:nth-child(7n)]:border-r-0", outside && "bg-muted/20 text-muted-foreground")}
              >
                <span
                  className={cn(
                    "inline-flex h-6 w-6 items-center justify-center rounded-full text-xs",
                    sameDay(d, today) && "bg-primary font-semibold text-primary-foreground",
                  )}
                >
                  {d.getDate()}
                </span>
                {items.slice(0, 3).map((item) => (
                  <div key={getId(item)} className="min-w-0">{chip(item)}</div>
                ))}
                {items.length > 3 && <DayOverflow date={d} items={items.slice(3)} getId={getId} chip={chip} />}
              </div>
            );
          })}
        </div>
      </div>

      {/* Phones: the month as an agenda of the days that have something. */}
      <div className="space-y-4 sm:hidden">
        {busy.length === 0 && <p className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">Nothing this month.</p>}
        {busy.map((d) => (
          <section key={d.toISOString()} className="space-y-2">
            <h4 className="flex items-baseline gap-2 text-sm font-semibold">
              {d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}
              {sameDay(d, today) && <span className="text-xs font-normal text-primary">Today</span>}
            </h4>
            <div className="space-y-2">
              {itemsOn(d).map((item) => (
                <div key={getId(item)}>{row(item)}</div>
              ))}
            </div>
          </section>
        ))}
      </div>

      {undated > 0 && <p className="text-xs text-muted-foreground">{undated} {noun} without this date are not shown.</p>}
    </div>
  );
}

function DayOverflow<T>({ date, items, getId, chip }: { date: Date; items: T[]; getId: (item: T) => string; chip: (item: T) => React.ReactNode }) {
  const [open, setOpen] = useState(false);
  if (open) {
    return (
      <>
        {items.map((item) => (
          <div key={getId(item)} className="min-w-0">{chip(item)}</div>
        ))}
        <button type="button" onClick={() => setOpen(false)} className="px-1 text-[11px] text-muted-foreground hover:underline">
          Show less
        </button>
      </>
    );
  }
  return (
    <button
      type="button"
      onClick={() => setOpen(true)}
      aria-label={`Show ${items.length} more on ${date.toDateString()}`}
      className="px-1 text-[11px] text-muted-foreground hover:underline"
    >
      +{items.length} more
    </button>
  );
}
