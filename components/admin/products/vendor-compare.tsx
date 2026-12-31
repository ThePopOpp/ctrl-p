"use client";

// /admin/products/compare: every B2Sign product that matches one we already
// sell through 4over, priced side by side at the sizes and quantities both
// vendors make. B2Sign versions arrive as drafts; publishing one puts it live.

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowRight, ExternalLink, Loader2, RefreshCw, Rocket, Search, Undo2 } from "lucide-react";

import { usd } from "@/components/admin/pipeline/pipeline-ui";
import { StatusBadge, vendorLabel } from "@/components/admin/products/product-ui";
import { StatCards } from "@/components/admin/shell/stat-cards";
import { Button } from "@/components/ui/button";
import { apiRequest, errorMessage } from "@/lib/pipeline/client";
import type { ProductStatus } from "@/lib/products/admin-types";
import type { CompareRow } from "@/lib/products/vendor-compare";
import { cn } from "@/lib/utils";

type Brief = {
  id: string;
  sku: string;
  slug: string;
  name: string;
  category: string | null;
  status: ProductStatus;
  vendor: string | null;
  image_url: string | null;
  stock_status: string | null;
  markup_pct: number;
};
type Pair = { theirs: Brief; ours: Brief | null; rows: CompareRow[]; avg_diff_pct: number | null; note: string | null };
type Verdict = "b2sign" | "ours" | "even" | "none";
type FilterId = "all" | Verdict;

const verdict = (p: Pair): Verdict => (p.avg_diff_pct === null ? "none" : p.avg_diff_pct <= -1 ? "b2sign" : p.avg_diff_pct >= 1 ? "ours" : "even");
const pct = (n: number) => `${Math.abs(n).toLocaleString("en-US", { maximumFractionDigits: 1 })}%`;

export function VendorCompare() {
  const [pairs, setPairs] = useState<Pair[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterId>("all");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await apiRequest<{ pairs: Pair[] }>("/api/admin/products/compare");
      setPairs(response.pairs ?? []);
      setError(null);
    } catch (e) {
      setError(errorMessage(e, "Couldn't load the comparison."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const setStatus = async (pair: Pair, status: ProductStatus) => {
    setBusy(pair.theirs.id);
    setMessage(null);
    try {
      await apiRequest("/api/admin/products/bulk", { method: "POST", body: { ids: [pair.theirs.id], action: "status", value: status } });
      setPairs((list) => list.map((p) => (p.theirs.id === pair.theirs.id ? { ...p, theirs: { ...p.theirs, status } } : p)));
      setMessage({ text: status === "active" ? `${pair.theirs.name} (B2Sign) is live in the shop.` : `${pair.theirs.name} (B2Sign) is back in drafts.` });
    } catch (e) {
      setMessage({ text: errorMessage(e, "Couldn't change the status."), error: true });
    } finally {
      setBusy(null);
    }
  };

  const counts = useMemo(() => {
    const c = { b2sign: 0, ours: 0, even: 0, none: 0 };
    for (const p of pairs) c[verdict(p)] += 1;
    return c;
  }, [pairs]);

  const shown = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return pairs
      .filter((p) => filter === "all" || verdict(p) === filter)
      .filter((p) => {
        if (!words.length) return true;
        const text = [p.theirs.name, p.theirs.sku, p.theirs.category, p.ours?.name, p.ours?.sku].filter(Boolean).join(" ").toLowerCase();
        return words.every((w) => text.includes(w));
      })
      .sort((a, b) => (a.avg_diff_pct ?? 999) - (b.avg_diff_pct ?? 999));
  }, [pairs, filter, q]);

  const FILTERS: { id: FilterId; label: string; count: number }[] = [
    { id: "all", label: "All", count: pairs.length },
    { id: "b2sign", label: "B2Sign cheaper", count: counts.b2sign },
    { id: "ours", label: "4over cheaper", count: counts.ours },
    { id: "even", label: "About the same", count: counts.even },
    { id: "none", label: "Can't compare", count: counts.none },
  ];

  return (
    <div className="space-y-5 pb-32">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 max-w-3xl">
          <h1 className="text-2xl font-semibold tracking-tight">4over vs B2Sign</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            The same products from both vendors, at the price a customer would pay with each product&apos;s markup. B2Sign versions are drafts until you publish
            them. Publishing doesn&apos;t hide the 4over version: set that one to draft in Products if you switch.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="icon" aria-label="Refresh" title="Refresh" onClick={() => void load()} disabled={loading} className="h-9 w-9">
            <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
          </Button>
          <Button variant="outline" asChild>
            <a href="/admin/products?filter=vendor-b2sign">All B2Sign products</a>
          </Button>
        </div>
      </div>

      <StatCards
        pageKey="vendor-compare"
        className="mb-0"
        gridClassName="grid-cols-2 lg:grid-cols-4"
        items={[
          { label: "Matched products", value: pairs.length.toLocaleString(), loading: loading && !pairs.length },
          { label: "B2Sign cheaper", value: counts.b2sign.toLocaleString(), tone: "success", loading: loading && !pairs.length },
          { label: "4over cheaper", value: counts.ours.toLocaleString(), tone: "warning", loading: loading && !pairs.length },
          { label: "Can't compare", value: (counts.none + counts.even).toLocaleString(), loading: loading && !pairs.length },
        ]}
      />

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Show">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={filter === f.id}
              onClick={() => setFilter(f.id)}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                filter === f.id ? "border-primary bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:text-foreground",
              )}
            >
              {f.label} <span className="tabular-nums opacity-70">{f.count}</span>
            </button>
          ))}
        </div>
        <label className="relative ml-auto w-full sm:w-64">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <span className="sr-only">Search</span>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search products…"
            className="h-9 w-full rounded-lg border bg-background pl-8 pr-3 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </label>
      </div>

      {message && (
        <p role="status" className={cn("rounded-xl border px-3 py-2 text-sm", message.error ? "border-destructive/40 text-destructive" : "border-emerald-500/30 text-emerald-700 dark:text-emerald-300")}>
          {message.text}
        </p>
      )}
      {error && (
        <div className="rounded-xl border border-destructive/40 p-4 text-sm text-destructive">
          {error}{" "}
          <button type="button" className="underline" onClick={() => void load()}>
            Try again
          </button>
        </div>
      )}
      {loading && !pairs.length && (
        <div className="flex items-center gap-2 rounded-2xl border p-6 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Pricing both vendors…
        </div>
      )}
      {!loading && !error && !shown.length && <p className="rounded-2xl border p-6 text-sm text-muted-foreground">Nothing matches.</p>}

      <div className="space-y-4">
        {shown.map((pair) => (
          <PairCard key={pair.theirs.id} pair={pair} busy={busy === pair.theirs.id} onStatus={(s) => void setStatus(pair, s)} />
        ))}
      </div>
    </div>
  );
}

function Verdict({ pair }: { pair: Pair }) {
  const v = verdict(pair);
  if (v === "none") return <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">Can&apos;t compare</span>;
  if (v === "even") return <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium">About the same</span>;
  const cheaper = v === "b2sign";
  return (
    <span
      className={cn(
        "rounded-full px-2.5 py-1 text-xs font-semibold",
        cheaper ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : "bg-amber-500/15 text-amber-800 dark:text-amber-300",
      )}
    >
      B2Sign {pct(pair.avg_diff_pct!)} {cheaper ? "cheaper" : "more"} on average
    </span>
  );
}

function PairCard({ pair, busy, onStatus }: { pair: Pair; busy: boolean; onStatus: (s: ProductStatus) => void }) {
  const { theirs, ours } = pair;
  return (
    <section className="overflow-hidden rounded-2xl border bg-card" aria-label={theirs.name}>
      <header className="flex flex-wrap items-start justify-between gap-3 border-b p-4">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <ProductName p={ours} fallback="Not found" />
          <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-label="compared with" />
          <ProductName p={theirs} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Verdict pair={pair} />
          {theirs.status === "active" ? (
            <Button size="sm" variant="outline" disabled={busy} onClick={() => onStatus("draft")}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Undo2 className="h-4 w-4" />} Unpublish B2Sign
            </Button>
          ) : (
            <Button size="sm" disabled={busy || theirs.stock_status === "out_of_stock"} onClick={() => onStatus("active")} title={theirs.stock_status === "out_of_stock" ? "B2Sign has it out of stock" : undefined}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Rocket className="h-4 w-4" />} Publish B2Sign
            </Button>
          )}
        </div>
      </header>

      {pair.rows.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] text-sm">
            <thead className="bg-muted/40 text-left text-[11px] uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-2 font-medium">Size</th>
                <th className="px-2 py-2 text-right font-medium">Qty</th>
                <th className="px-4 py-2 text-right font-medium">{vendorLabel(ours?.vendor)} price</th>
                <th className="px-4 py-2 text-right font-medium">B2Sign price</th>
                <th className="px-4 py-2 text-right font-medium">Difference</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {pair.rows.map((r, i) => (
                <tr key={i}>
                  <td className="px-4 py-2">{r.label}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{r.qty}</td>
                  <PriceCellSide side={r.ours} />
                  <PriceCellSide side={r.theirs} />
                  <td className="px-4 py-2 text-right tabular-nums">
                    {r.diff === null ? (
                      <span className="text-muted-foreground">—</span>
                    ) : (
                      <span className={cn("font-medium", r.diff < 0 ? "text-emerald-700 dark:text-emerald-300" : r.diff > 0 ? "text-amber-800 dark:text-amber-300" : "")}>
                        {r.diff > 0 ? "+" : r.diff < 0 ? "−" : ""}
                        {usd(Math.abs(r.diff))} <span className="text-xs opacity-80">({r.diff_pct! > 0 ? "+" : r.diff_pct! < 0 ? "−" : ""}{pct(r.diff_pct!)})</span>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <footer className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs text-muted-foreground">
        <span>
          Price per piece, base options. Cost under each price. Markup {ours ? `${ours.markup_pct}% (${vendorLabel(ours.vendor)}) · ` : ""}
          {theirs.markup_pct}% (B2Sign).
          {pair.note ? ` ${pair.note}` : ""}
        </span>
      </footer>
    </section>
  );
}

function ProductName({ p, fallback }: { p: Brief | null; fallback?: string }) {
  if (!p) return <span className="text-muted-foreground">{fallback}</span>;
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{vendorLabel(p.vendor)}</span>
      <Link href={`/admin/products/${p.id}`} className="truncate font-medium hover:underline">
        {p.name}
      </Link>
      <StatusBadge status={p.status} />
      <a href={`/shop/${p.slug}`} target="_blank" rel="noreferrer" aria-label={`Open ${p.name} in the shop`} className="text-muted-foreground hover:text-foreground">
        <ExternalLink className="h-3.5 w-3.5" />
      </a>
    </span>
  );
}

function PriceCellSide({ side }: { side: CompareRow["ours"] }) {
  if (!side) return <td className="px-4 py-2 text-right text-muted-foreground">Not offered</td>;
  return (
    <td className="px-4 py-2 text-right">
      <div className="font-medium tabular-nums">{usd(side.retail)}</div>
      <div className="text-xs tabular-nums text-muted-foreground" title={side.detail}>
        cost {side.cost === null ? "—" : usd(side.cost)}
      </div>
    </td>
  );
}
