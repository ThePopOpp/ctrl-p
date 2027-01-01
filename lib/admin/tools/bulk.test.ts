import { describe, expect, it } from "vitest";

import { addTags, allTags, isThisMonth, parseTags, plural, removeTags, sumBytes, withinLastDays } from "@/lib/admin/tools/bulk";

describe("bulk helpers", () => {
  const now = new Date(2026, 11, 31, 12, 0, 0);

  it("knows this month", () => {
    expect(isThisMonth(new Date(2026, 11, 1, 0, 0, 1).toISOString(), now)).toBe(true);
    expect(isThisMonth(new Date(2026, 10, 30, 23, 0, 0).toISOString(), now)).toBe(false);
    expect(isThisMonth(new Date(2025, 11, 15).toISOString(), now)).toBe(false);
    expect(isThisMonth(null, now)).toBe(false);
    expect(isThisMonth("not a date", now)).toBe(false);
  });

  it("knows the last few days", () => {
    expect(withinLastDays(new Date(2026, 11, 28).toISOString(), 7, now)).toBe(true);
    expect(withinLastDays(new Date(2026, 11, 20).toISOString(), 7, now)).toBe(false);
    expect(withinLastDays(new Date(2027, 0, 5).toISOString(), 7, now)).toBe(false);
    expect(withinLastDays(undefined, 7, now)).toBe(false);
  });

  it("parses, adds and removes tags without repeats", () => {
    expect(parseTags(" vip, Rush ,, vip ,rush")).toEqual(["vip", "Rush"]);
    expect(addTags(["VIP"], "vip, net-30")).toEqual(["VIP", "net-30"]);
    expect(addTags([], Array.from({ length: 30 }, (_, i) => `t${i}`).join(","))).toHaveLength(20);
    expect(removeTags(["VIP", "net-30", "rush"], "vip, RUSH")).toEqual(["net-30"]);
    expect(allTags([{ tags: ["b", "A"] }, { tags: ["a", "c"] }])).toEqual(["A", "b", "c"]);
  });

  it("sums sizes and words counts", () => {
    expect(sumBytes([{ s: 10 }, { s: null }, { s: 5 }], (row) => row.s)).toBe(15);
    expect(plural(1, "file")).toBe("1 file");
    expect(plural(1200, "category", "categories")).toBe("1,200 categories");
  });
});
