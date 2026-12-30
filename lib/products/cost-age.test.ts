import { describe, expect, it } from "vitest";

import { costAgeDays, formatCostAge, isCostStale, latestCostAt } from "./cost-age";

const now = new Date("2026-12-29T12:00:00Z");

describe("cost age", () => {
  it("uses the newest vendor price line", () => {
    const product = { vendor_prices: [{ imported_at: "2026-12-01T00:00:00Z" }, { imported_at: "2026-12-19T12:00:00Z" }, { imported_at: null }] };
    expect(latestCostAt(product)).toBe("2026-12-19T12:00:00.000Z");
    expect(costAgeDays(product, now)).toBe(10);
  });

  it("accepts a precomputed latest date", () => {
    expect(costAgeDays({ latest_cost_at: "2026-12-29T01:00:00Z" }, now)).toBe(0);
  });

  it("falls back to price history only without vendor lines", () => {
    expect(costAgeDays({ vendor_prices: [], price_history: [{ created_at: "2026-11-29T12:00:00Z" }] }, now)).toBe(30);
    expect(costAgeDays({ vendor_prices: [{ imported_at: "2026-12-28T12:00:00Z" }], price_history: [{ created_at: "2026-12-29T00:00:00Z" }] }, now)).toBe(1);
  });

  it("is null with no cost and never negative", () => {
    expect(costAgeDays({}, now)).toBeNull();
    expect(costAgeDays({ latest_cost_at: "not a date" }, now)).toBeNull();
    expect(costAgeDays({ latest_cost_at: "2027-01-05T00:00:00Z" }, now)).toBe(0);
  });

  it("flags stale and formats", () => {
    expect(isCostStale(31)).toBe(true);
    expect(isCostStale(30)).toBe(false);
    expect(isCostStale(null)).toBe(false);
    expect([null, 0, 5, 20, 90, 800].map(formatCostAge)).toEqual(["—", "today", "5d", "2w", "3mo", "2y"]);
  });
});
