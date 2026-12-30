"use client";

// Cost age for the products list: a hook that fetches the newest cost date for
// the visible products, and a cell that shows "12d" / "3mo · stale".
// The pure helpers live in lib/products/cost-age.ts and are re-exported here.

import { useEffect, useMemo, useState } from "react";

import { apiRequest } from "@/lib/pipeline/client";
import { COST_STALE_AFTER_DAYS, costAgeDays, formatCostAge, isCostStale, latestCostAt, type CostAgeSource } from "@/lib/products/cost-age";
import { cn } from "@/lib/utils";

export { COST_STALE_AFTER_DAYS, costAgeDays, formatCostAge, isCostStale, latestCostAt, type CostAgeSource };

/** { [productId]: newest cost ISO date | null } for the given ids. Refetches when the id set changes. */
export function useCostAges(productIds: string[]) {
  const key = useMemo(() => [...new Set(productIds)].sort().join(","), [productIds]);
  const [latest, setLatest] = useState<Record<string, string | null>>({});
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!key) {
      setLatest({});
      return;
    }
    let cancelled = false;
    setLoading(true);
    const ids = key.split(",");
    (async () => {
      const merged: Record<string, string | null> = {};
      // The route caps each request at 500 ids.
      for (let i = 0; i < ids.length; i += 500) {
        const res = await apiRequest<{ latest: Record<string, string | null> }>(`/api/admin/products/cost-age?ids=${ids.slice(i, i + 500).join(",")}`);
        Object.assign(merged, res.latest);
      }
      if (!cancelled) setLatest(merged);
    })()
      .catch(() => {
        if (!cancelled) setLatest({});
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [key]);

  /** Days since the product's latest cost, or null. */
  const ageOf = (productId: string, now = new Date()) => costAgeDays({ latest_cost_at: latest[productId] ?? null }, now);

  return { latest, loading, ageOf };
}

/** "12d", "3mo · stale" (amber), or "—". */
export function CostAgeCell({ days, className }: { days: number | null; className?: string }) {
  const stale = isCostStale(days);
  return (
    <span
      className={cn("tabular-nums text-xs", days === null ? "text-muted-foreground" : stale ? "font-medium text-amber-700 dark:text-amber-400" : "text-foreground", className)}
      title={days === null ? "No cost recorded" : `Cost last refreshed ${days} day${days === 1 ? "" : "s"} ago${stale ? ` (older than ${COST_STALE_AFTER_DAYS} days)` : ""}`}
    >
      {formatCostAge(days)}
      {stale ? " · stale" : ""}
    </span>
  );
}
