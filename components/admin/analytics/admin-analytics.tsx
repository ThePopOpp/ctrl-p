"use client";

import Link from "next/link";
import { useState } from "react";
import { BarChart3, Download, ExternalLink, Flame, Lightbulb, Package, RefreshCw, Sparkles, TrendingDown, TrendingUp, Wallet } from "lucide-react";

import type { AnalyticsResponse, AnalyticsSummary, PerformanceTier, ProductPerformance } from "@/components/admin/analytics/analytics-types";
import {
  CollectionView,
  useCollectionData,
  type CollectionAction,
  type CollectionBoard,
  type CollectionColumn,
  type CollectionDate,
  type CollectionFilter,
  type CollectionStat,
} from "@/components/admin/collection/collection-view";
import { DetailList, IconTile } from "@/components/admin/collection/kit";
import { exportCsv } from "@/components/admin/orders/collection-helpers";
import { AdminShell } from "@/components/admin/shell/admin-shell";
import { StatCards, type StatItem } from "@/components/admin/shell/stat-cards";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FINANCE_ROLES, roleIn } from "@/lib/rbac/roles";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import { cn } from "@/lib/utils";

// /admin/analytics: store-wide KPIs on top, then every product's performance
// (orders, units, quotes, AI designs, drafts, reviews, last ordered) as a
// collection. Data comes from GET /api/admin/analytics, which only returns
// money to FINANCE_ROLES; the page hides the money columns for everyone else.
//
// No map view: this is a list of products, and a product has no location.

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const whole = new Intl.NumberFormat("en-US");

const TIERS: { id: PerformanceTier; label: string; hint: string; tone: string }[] = [
  { id: "top", label: "Top seller", hint: "Best fifth by units in the last 90 days", tone: "border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" },
  { id: "selling", label: "Selling", hint: "Ordered in the last 90 days", tone: "border-primary/20 bg-primary/15 text-lime-800 dark:text-lime-200" },
  { id: "slowing", label: "Slowing", hint: "Sold before, nothing in 90 days", tone: "border-amber-500/20 bg-amber-500/10 text-amber-700 dark:text-amber-300" },
  { id: "interest", label: "Designs, no orders", hint: "AI designs, drafts or quotes but no orders yet", tone: "border-sky-500/20 bg-sky-500/10 text-sky-700 dark:text-sky-300" },
  { id: "idle", label: "No activity", hint: "No orders, designs or quotes yet", tone: "border-border bg-secondary text-secondary-foreground" },
];
const tierInfo = (tier: PerformanceTier) => TIERS.find((item) => item.id === tier) ?? TIERS[TIERS.length - 1];

const shortDate = (value: string | null | undefined) => (value ? new Date(value).toLocaleDateString() : null);
const sum = (rows: ProductPerformance[], get: (row: ProductPerformance) => number | null) => rows.reduce((total, row) => total + (get(row) ?? 0), 0);
const count = (rows: ProductPerformance[], test: (row: ProductPerformance) => boolean) => rows.reduce((n, row) => n + (test(row) ? 1 : 0), 0);
const trendingUp = (row: ProductPerformance) => row.units_90d > row.units_prev_90d;
const trendingDown = (row: ProductPerformance) => row.units_prev_90d > row.units_90d;
const designs = (row: ProductPerformance) => row.ai_designs + row.ai_mockups;
const slugify = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "none";

async function loadAnalytics(): Promise<AnalyticsResponse> {
  const db = getSupabaseBrowserClient();
  const token = db ? (await db.auth.getSession()).data.session?.access_token : null;
  if (!token) throw new Error("Sign in again to see analytics.");
  const response = await fetch("/api/admin/analytics", { headers: { authorization: `Bearer ${token}` }, cache: "no-store" });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || "Analytics couldn't be loaded.");
  return payload as AnalyticsResponse;
}

export function AdminAnalytics() {
  return <AdminShell crumb={["Analytics"]}>{(profile) => <AnalyticsBody role={profile.role} />}</AdminShell>;
}

function AnalyticsBody({ role }: { role: string }) {
  const [summary, setSummary] = useState<AnalyticsSummary | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [serverFinance, setServerFinance] = useState(false);
  const data = useCollectionData<ProductPerformance>(async () => {
    const result = await loadAnalytics();
    setSummary(result.summary);
    setWarnings(result.warnings);
    setServerFinance(result.finance);
    return result.products;
  });
  // The server decides; the role check only keeps the layout steady while loading.
  const finance = summary ? serverFinance : roleIn(role, FINANCE_ROLES);
  const rows = data.items;
  const categories = [...new Set(rows.map((row) => row.category))].sort((a, b) => a.localeCompare(b));

  const kpis: StatItem[] = [
    ...(finance
      ? [{ key: "revenue", label: "Revenue", value: summary ? money.format(summary.revenue ?? 0) : "—", hint: summary ? `${money.format(summary.revenue_30d ?? 0)} in the last 30 days` : "Paid payment records", icon: Wallet, loading: data.loading && !summary }]
      : []),
    { key: "orders", label: "Orders", value: summary ? whole.format(summary.orders) : "—", hint: summary ? `${whole.format(summary.orders_30d)} in 30 days · ${whole.format(summary.quotes)} quotes` : "Not counting quotes or cancelled", loading: data.loading && !summary },
    ...(finance ? [{ key: "aov", label: "AOV", value: summary ? money.format(summary.aov ?? 0) : "—", hint: "Average order value", loading: data.loading && !summary }] : []),
    { key: "jobs", label: "Jobs", value: summary?.jobs == null ? "—" : whole.format(summary.jobs), hint: summary?.active_jobs == null ? "Production records" : `${whole.format(summary.active_jobs)} still in production`, loading: data.loading && !summary },
    { key: "messages", label: "Messages", value: summary?.messages == null ? "—" : whole.format(summary.messages), hint: summary?.unread_messages == null ? "Conversations" : `${whole.format(summary.unread_messages)} unread from customers`, loading: data.loading && !summary },
    { key: "customers", label: "New customers", value: summary?.new_customers_30d == null ? "—" : whole.format(summary.new_customers_30d), hint: "Signed up in the last 30 days", loading: data.loading && !summary },
    { key: "designs", label: "AI designs", value: summary?.ai_designs_30d == null ? "—" : whole.format(summary.ai_designs_30d), hint: summary?.drafts_30d == null ? "Last 30 days" : `${whole.format(summary.drafts_30d)} drafts saved · last 30 days`, icon: Sparkles, loading: data.loading && !summary },
    { key: "cards", label: "Card views", value: summary?.card_views_30d == null ? "—" : whole.format(summary.card_views_30d), hint: summary?.card_leads_30d == null ? "Digital cards, last 30 days" : `${whole.format(summary.card_leads_30d)} leads · last 30 days`, loading: data.loading && !summary },
  ];

  const columns: CollectionColumn<ProductPerformance>[] = [
    {
      id: "product",
      label: "Product",
      sort: (row) => row.name.toLowerCase(),
      className: "min-w-[14rem]",
      cell: (row) => (
        <div className="min-w-0">
          <div className="truncate font-medium">{row.name}</div>
          <div className="truncate text-xs text-muted-foreground">{[row.sku, row.active ? null : "Inactive"].filter(Boolean).join(" · ") || "—"}</div>
        </div>
      ),
    },
    { id: "category", label: "Category", sort: (row) => row.category.toLowerCase(), cell: (row) => <span className="whitespace-nowrap">{row.category}</span> },
    { id: "tier", label: "Performance", sort: (row) => TIERS.findIndex((tier) => tier.id === row.tier), cell: (row) => <TierBadge tier={row.tier} /> },
    { id: "orders", label: "Orders", sort: (row) => row.orders, className: "text-right tabular-nums", cell: (row) => whole.format(row.orders) },
    { id: "units", label: "Units", sort: (row) => row.units, className: "text-right tabular-nums", cell: (row) => whole.format(row.units) },
    { id: "trend", label: "90 days", sort: (row) => row.units_90d - row.units_prev_90d, className: "whitespace-nowrap text-right tabular-nums", cell: (row) => <Trend row={row} /> },
    ...(finance
      ? [{ id: "revenue", label: "Revenue", sort: (row: ProductPerformance) => row.revenue ?? 0, className: "text-right font-semibold tabular-nums", cell: (row: ProductPerformance) => money.format(row.revenue ?? 0) }]
      : []),
    { id: "quotes", label: "Quotes", sort: (row) => row.quotes, className: "text-right tabular-nums", cell: (row) => whole.format(row.quotes) },
    { id: "ai", label: "AI designs", sort: designs, className: "text-right tabular-nums", cell: (row) => whole.format(designs(row)) },
    {
      id: "drafts",
      label: "Drafts",
      sort: (row) => row.drafts,
      className: "whitespace-nowrap text-right tabular-nums",
      cell: (row) => (
        <span>
          {whole.format(row.drafts)}
          {row.drafts > 0 && <span className="text-muted-foreground"> · {Math.round((row.drafts_ordered / row.drafts) * 100)}% ordered</span>}
        </span>
      ),
    },
    { id: "rating", label: "Rating", sort: (row) => row.rating, className: "whitespace-nowrap text-right tabular-nums", cell: (row) => (row.rating ? `${row.rating.toFixed(1)} ★ (${row.reviews})` : <span className="text-muted-foreground">—</span>) },
    { id: "last", label: "Last ordered", sort: (row) => row.last_ordered_at, className: "whitespace-nowrap text-muted-foreground", cell: (row) => shortDate(row.last_ordered_at) ?? "Never" },
  ];

  const filters: CollectionFilter<ProductPerformance>[] = [
    ...TIERS.map((tier) => ({ id: `tier-${tier.id}`, label: tier.label, group: "Performance", test: (row: ProductPerformance) => row.tier === tier.id })),
    ...categories.map((category) => ({ id: `cat-${slugify(category)}`, label: category, group: "Category", test: (row: ProductPerformance) => row.category === category })),
    { id: "active", label: "Active", group: "Catalog", test: (row) => row.active },
    { id: "inactive", label: "Inactive", group: "Catalog", test: (row) => !row.active },
    { id: "trending-up", label: "Trending up", icon: TrendingUp, test: trendingUp },
    { id: "trending-down", label: "Trending down", icon: TrendingDown, test: trendingDown },
    { id: "has-designs", label: "Has AI designs", icon: Sparkles, test: (row) => designs(row) > 0 },
    { id: "quoted", label: "Has quotes", test: (row) => row.quotes > 0 },
    { id: "reviewed", label: "Has reviews", test: (row) => row.reviews > 0 },
  ];

  const stats: CollectionStat<ProductPerformance>[] = [
    { id: "selling", label: "Products selling", icon: Package, value: (shown) => count(shown, (row) => row.units > 0), hint: (shown) => `of ${whole.format(shown.length)} products` },
    { id: "units", label: "Units sold", icon: BarChart3, value: (shown) => whole.format(sum(shown, (row) => row.units)), hint: (shown) => `${whole.format(sum(shown, (row) => row.units_90d))} in the last 90 days` },
    ...(finance
      ? [{ id: "revenue", label: "Product revenue", icon: Wallet, tone: "good" as const, value: (shown: ProductPerformance[]) => money.format(sum(shown, (row) => row.revenue)), hint: () => "Line totals on orders" }]
      : []),
    { id: "top", label: "Top sellers", icon: Flame, tone: "good", filter: "tier-top", value: (shown) => count(shown, (row) => row.tier === "top"), hint: () => tierInfo("top").hint },
    { id: "slowing", label: "Slowing", icon: TrendingDown, tone: "warn", filter: "tier-slowing", value: (shown) => count(shown, (row) => row.tier === "slowing"), hint: () => tierInfo("slowing").hint },
    { id: "interest", label: "Designs, no orders", icon: Lightbulb, filter: "tier-interest", value: (shown) => count(shown, (row) => row.tier === "interest"), hint: () => "Interest to follow up" },
    { id: "ai", label: "AI designs", icon: Sparkles, filter: "has-designs", value: (shown) => whole.format(sum(shown, designs)), hint: (shown) => `${whole.format(sum(shown, (row) => row.ai_mockups))} were mockups` },
    {
      id: "drafts",
      label: "Draft to order",
      value: (shown) => {
        const drafts = sum(shown, (row) => row.drafts);
        return drafts ? `${Math.round((sum(shown, (row) => row.drafts_ordered) / drafts) * 100)}%` : "—";
      },
      hint: (shown) => `${whole.format(sum(shown, (row) => row.drafts))} drafts saved`,
    },
  ];

  const boards: CollectionBoard<ProductPerformance>[] = [
    { id: "tier", label: "Performance", lanes: TIERS.map((tier) => ({ id: tier.id, label: <TierBadge tier={tier.id} />, droppable: false })), lane: (row) => row.tier },
    { id: "category", label: "Category", lanes: categories.map((category) => ({ id: category, label: category, droppable: false })), lane: (row) => row.category },
  ];

  const dates: CollectionDate<ProductPerformance>[] = [
    { id: "last", label: "Last ordered", get: (row) => row.last_ordered_at },
    { id: "first", label: "First ordered", get: (row) => row.first_ordered_at },
    { id: "created", label: "Added to catalog", get: (row) => row.created_at },
  ];

  const actions: CollectionAction<ProductPerformance>[] = [
    { label: "Open product", icon: ExternalLink, single: true, run: (targets) => window.location.assign(`/admin/products/${targets[0].id}`) },
    {
      label: "Export CSV",
      icon: Download,
      run: (targets) =>
        exportCsv(
          "product-performance",
          targets,
          [
            ["product", (r) => r.name],
            ["sku", (r) => r.sku],
            ["category", (r) => r.category],
            ["active", (r) => (r.active ? "yes" : "no")],
            ["performance", (r) => tierInfo(r.tier).label],
            ["orders", (r) => r.orders],
            ["units", (r) => r.units],
            ["units_last_90_days", (r) => r.units_90d],
            ["units_previous_90_days", (r) => r.units_prev_90d],
            ...(finance ? ([["revenue", (r) => r.revenue]] as [string, (r: ProductPerformance) => unknown][]) : []),
            ["quotes", (r) => r.quotes],
            ["ai_designs", (r) => r.ai_designs],
            ["ai_mockups", (r) => r.ai_mockups],
            ["drafts", (r) => r.drafts],
            ["drafts_ordered", (r) => r.drafts_ordered],
            ["reviews", (r) => r.reviews],
            ["rating", (r) => r.rating],
            ["first_ordered", (r) => r.first_ordered_at],
            ["last_ordered", (r) => r.last_ordered_at],
          ],
          ["product", "products"],
        ),
    },
  ];

  return (
    <>
      <div className="mb-5 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-[25px] font-semibold tracking-tight">Analytics</h1>
          <p className="mt-1 max-w-3xl text-sm leading-5 text-muted-foreground">How the store is doing and which products people order, design and ask about. Filter, sort or group the products below, or tick some to export them.</p>
        </div>
        <Button variant="outline" size="icon" aria-label="Refresh analytics" title="Refresh" onClick={() => void data.reload()} disabled={data.loading}>
          <RefreshCw className={cn("h-4 w-4", data.loading && "animate-spin")} />
        </Button>
      </div>

      <StatCards pageKey="analytics" gridClassName="md:grid-cols-2 xl:grid-cols-4" items={kpis} />

      {warnings.length > 0 && (
        <div className="mb-4 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-200">
          {warnings.map((warning) => <div key={warning}>{warning}</div>)}
        </div>
      )}

      <CollectionView<ProductPerformance>
        {...data.collection}
        storageKey="admin-analytics-products"
        noun={["product", "products"]}
        getId={(row) => row.id}
        title={(row) => row.name}
        subtitle={(row) => [row.category, row.sku].filter(Boolean).join(" · ")}
        media={(row) => (row.image_url ? <img src={row.image_url} alt="" className="h-9 w-9 shrink-0 rounded-lg object-cover" /> : <IconTile icon={Package} />)}
        badge={(row) => <TierBadge tier={row.tier} />}
        meta={(row) => (
          <span className="flex items-center gap-2 tabular-nums">
            <span className="font-semibold text-foreground">{whole.format(row.units)} units</span>
            {finance && <span className="text-muted-foreground/80">· {money.format(row.revenue ?? 0)}</span>}
            <span className="text-muted-foreground/80">· {row.last_ordered_at ? `last ${shortDate(row.last_ordered_at)}` : "never ordered"}</span>
          </span>
        )}
        columns={columns}
        sorts={[{ id: "created", label: "Added to catalog", get: (row) => row.created_at }]}
        defaultSort={{ id: "units", dir: "desc" }}
        searchText={(row) => [row.name, row.sku, row.slug, row.category, tierInfo(row.tier).label].filter(Boolean).join(" ")}
        filters={filters}
        stats={stats}
        boards={boards}
        dates={dates}
        actions={actions}
        preview={(row) => (
          <div className="space-y-4">
            {row.image_url && <img src={row.image_url} alt="" className="max-h-48 w-full rounded-xl border object-contain" />}
            <DetailList
              rows={[
                ["Performance", <span key="t" className="flex flex-col gap-1"><TierBadge tier={row.tier} /><span className="text-xs text-muted-foreground">{tierInfo(row.tier).hint}</span></span>],
                ["Category", row.category],
                ["SKU", row.sku],
                ["Catalog", row.active ? "Active" : "Inactive"],
                ["Orders", whole.format(row.orders)],
                ["Units", whole.format(row.units)],
                ["Last 90 days", <Trend key="trend" row={row} />],
                ...(finance ? ([["Revenue", money.format(row.revenue ?? 0)]] as [string, React.ReactNode][]) : []),
                ["Quotes", whole.format(row.quotes)],
                ["AI designs", `${whole.format(row.ai_designs)} designs · ${whole.format(row.ai_mockups)} mockups`],
                ["Drafts", row.drafts ? `${whole.format(row.drafts)} (${whole.format(row.drafts_ordered)} ordered)` : "0"],
                ["Reviews", row.reviews ? `${whole.format(row.reviews)}${row.rating ? ` · ${row.rating.toFixed(1)} ★ average` : ""}` : "None yet"],
                ["First ordered", shortDate(row.first_ordered_at) ?? "Never"],
                ["Last ordered", shortDate(row.last_ordered_at) ?? "Never"],
                ["Added", shortDate(row.created_at)],
              ]}
            />
          </div>
        )}
        previewActions={(row) => (
          <Button variant="outline" size="sm" asChild>
            <Link href={`/admin/products/${row.id}`}>
              <ExternalLink className="h-4 w-4" /> Open product
            </Link>
          </Button>
        )}
        views={["list", "table", "cards", "board", "calendar"]}
        defaultView="table"
        empty="No products yet. Add products to the catalog to see how they perform."
      />
    </>
  );
}

function TierBadge({ tier }: { tier: PerformanceTier }) {
  const info = tierInfo(tier);
  return <Badge className={cn("whitespace-nowrap border", info.tone)}>{info.label}</Badge>;
}

function Trend({ row }: { row: ProductPerformance }) {
  const delta = row.units_90d - row.units_prev_90d;
  return (
    <span className="inline-flex items-center gap-1">
      {whole.format(row.units_90d)}
      {delta !== 0 && (
        <span className={cn("inline-flex items-center text-xs", delta > 0 ? "text-emerald-600 dark:text-emerald-300" : "text-red-600 dark:text-red-300")}>
          {delta > 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
          {delta > 0 ? "+" : ""}
          {whole.format(delta)}
        </span>
      )}
    </span>
  );
}
