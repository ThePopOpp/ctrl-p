"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  AlertTriangle, ArrowRight, CalendarCheck, ChevronLeft, ChevronRight, Download, FilePlus2, LayoutGrid, MessageSquare, Plus, ShoppingBag, TrendingUp, Upload, Zap,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CARDS } from "@/lib/admin/dashboard/cards";
import type { Card } from "@/lib/admin/dashboard/layout";
import { dayKey, localDay, num, type DashboardMetrics } from "@/lib/admin/dashboard/metrics";
import { readNote, writeNote } from "@/lib/admin/dashboard/storage";
import type { AdminCardType } from "@/lib/admin/dashboard/templates";
import type { AdminDashboardData, Order } from "@/lib/admin/types";
import { errorMessage, pipelineRequest } from "@/lib/pipeline/client";
import { ACTIVE_STAGES, STAGE_META } from "@/lib/pipeline/stages";
import type { OpportunityListRow } from "@/lib/pipeline/types";
import { cn } from "@/lib/utils";
import { Empty, Frame, human, initials, LeaderRow, money, Stat, StatusBadge, statusTone } from "./kit";

// The Ctrl+P cards: every tile and panel the command center had, plus
// schedule, sales pipeline, charts and tools. Data comes from the one load
// the dashboard already does (loadAdminDashboardData), worked out once in
// computeMetrics; only the Sales pipeline card asks the Pipeline API.

export type CardContext = {
  data: AdminDashboardData | null;
  m: DashboardMetrics;
  userId: string;
  openOrder: (order: Order) => void;
  openAllFeatures: () => void;
  exportOrders: () => void;
};

export function RenderCard({ card, ctx }: { card: Card<AdminCardType>; ctx: CardContext }) {
  const { m } = ctx;
  const meta = CARDS[card.type];
  switch (card.type) {
    case "stat_revenue": return <Stat label="Revenue" icon={meta.icon} value={money.format(m.revenue)} hint="Paid this week" href={meta.href} />;
    case "stat_orders": return <Stat label="Orders" icon={meta.icon} value={String(m.orders.length)} hint={`${m.pendingPayments.length} payment holds`} href={meta.href} />;
    case "stat_aov": return <Stat label="AOV" icon={meta.icon} value={money.format(m.averageOrder)} hint="Average order" />;
    case "stat_jobs": return <Stat label="Jobs" icon={meta.icon} value={String(m.jobs.length)} hint={`${m.activeProduction.length} active`} href={meta.href} />;
    case "stat_print_ready": return <Stat label="Print ready" icon={meta.icon} value={String(m.printReady)} hint="Queued next" href={meta.href} />;
    case "stat_proofing": return <Stat label="Proofing" icon={meta.icon} value={String(m.proofing)} hint="Customer lane" href={meta.href} />;
    case "stat_approvals": return <Stat label="Approvals" icon={meta.icon} value={String(m.approvalsNeeded.length)} hint="Need review" href={meta.href} tone={m.approvalsNeeded.length ? "warn" : undefined} />;
    case "stat_messages": return <Stat label="Messages" icon={meta.icon} value={String(m.unread.length)} hint="Unread" href={meta.href} />;
    case "stat_completion": return <Stat label="Completion" icon={meta.icon} value={`${m.productionCompletion}%`} hint="Queue closure" />;
    case "stat_products": return <Stat label="Products" icon={meta.icon} value={String(m.activeProducts)} hint="Active in the shop" href={meta.href} />;
    case "stat_payment_holds": return <Stat label="Payment holds" icon={meta.icon} value={String(m.pendingPayments.length)} hint="Open follow-up" href={meta.href} tone={m.pendingPayments.length ? "warn" : undefined} />;
    case "stat_customers": return <Stat label="Customers" icon={meta.icon} value={String(m.customers)} hint="Accounts on file" href={meta.href} />;
    case "stat_due_week": return <Stat label="Due this week" icon={meta.icon} value={String(m.dueThisWeek)} hint="Orders and jobs" href={meta.href} />;

    case "recent_orders": return <RecentOrders ctx={ctx} />;
    case "order_pipeline": return <OrderPipeline m={m} />;
    case "approvals": return <Approvals ctx={ctx} />;
    case "production_health": return <ProductionHealth m={m} />;
    case "production_queue":
      return (
        <Frame title="Production queue" description="Priority-weighted job lane" icon={meta.icon} href={meta.href}>
          {m.jobs.slice(0, card.h ? 12 : 4).map((job, index) => (
            <LeaderRow key={job.id} index={index + 1}
              name={`${job.orders?.order_number || "Order"} - ${job.order_items?.products?.name || human(job.status)}`}
              detail={`${human(job.status)} - ${job.station || "No station"}`}
              value={job.priority ? `P${job.priority}` : "Live"}
              onClick={openOrderById(ctx, job.order_id)} />
          ))}
          {!m.jobs.length && <Empty>No production jobs yet.</Empty>}
        </Frame>
      );
    case "top_products":
      return (
        <Frame title="Top products" description="Revenue-weighted live order mix" icon={meta.icon} href={meta.href}>
          {m.productLeaders.map((product, index) => (
            <LeaderRow key={product.name} index={index + 1} name={product.name} detail={`${product.quantity} units ordered`} value={money.format(product.revenue)} />
          ))}
          {!m.productLeaders.length && <Empty>No products on live orders yet.</Empty>}
        </Frame>
      );
    case "pipeline_summary": return <PipelineSummary />;
    case "recent_messages":
      return (
        <Frame title="Recent messages" description="Unread customer and internal notes" icon={meta.icon} href={meta.href} bodyClassName="space-y-2">
          {m.unread.slice(0, card.h ? 20 : 5).map((message) => (
            <button key={message.id} type="button" onClick={openOrderById(ctx, message.order_id)} disabled={!message.order_id}
              className="block w-full rounded-lg border bg-background/35 p-3 text-left enabled:hover:bg-accent/40">
              <div className="truncate text-sm font-medium">{message.subject || "Unread message"}</div>
              <div className="mt-1 text-xs text-muted-foreground">{human(message.channel)} - {human(message.direction)}</div>
            </button>
          ))}
          {!m.unread.length && <Empty>No unread messages.</Empty>}
        </Frame>
      );
    case "alerts":
      return (
        <Frame title="Alerts and errors" description="Operational triage lane" icon={AlertTriangle} iconClassName="text-red-500" bodyClassName="space-y-2">
          {m.alerts.length ? m.alerts.map((alert) => (
            <Link key={alert.text} href={alert.href} className="flex items-center gap-3 rounded-lg border bg-background/40 px-3 py-2 text-sm hover:bg-accent/40">
              <Badge className={cn("border-0", alert.level === "high" ? "bg-red-500/10 text-red-600 dark:text-red-300" : "bg-primary/15 text-foreground")}>{alert.level}</Badge>
              <span className="min-w-0 flex-1">{alert.text}</span>
              <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
            </Link>
          )) : <Empty>No live operational alerts.</Empty>}
          <Button className="h-8 w-full" variant="outline" asChild><Link href="/admin/agent">Route to automation</Link></Button>
        </Frame>
      );
    case "chart_revenue": return <RevenueChart m={m} />;
    case "chart_production": return <ProductionChart m={m} />;
    case "schedule_calendar": return <ScheduleCalendar ctx={ctx} />;
    case "upcoming": return <Upcoming ctx={ctx} limit={card.h ? 20 : 6} />;
    case "quick_actions": return <QuickActions ctx={ctx} />;
    case "notepad": return <Notepad userId={ctx.userId} cardId={card.id} />;
    case "clock": return <Clock />;
    case "all_features":
      return (
        <button type="button" onClick={ctx.openAllFeatures}
          className="group flex h-full min-h-[96px] w-full flex-col items-center justify-center gap-2 rounded-lg border bg-card p-4 text-center shadow-sm transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <span className="grid h-10 w-10 place-items-center rounded-lg bg-secondary transition-transform group-hover:scale-105"><LayoutGrid className="h-5 w-5" /></span>
          <span className="text-sm font-medium">All features</span>
        </button>
      );
    default:
      return null;
  }
}

const openOrderById = (ctx: CardContext, orderId: string | null | undefined) => {
  const order = orderId ? ctx.data?.orders.find((o) => o.id === orderId) : undefined;
  return order ? () => ctx.openOrder(order) : undefined;
};

function RecentOrders({ ctx }: { ctx: CardContext }) {
  const orders = ctx.m.orders;
  return (
    <Frame title="Recent orders" description="Click a row to open the order" icon={ShoppingBag} href="/admin/orders" bodyClassName="px-0 pb-0">
      {orders.length ? (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Order</TableHead>
              <TableHead>Customer</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Production</TableHead>
              <TableHead className="pr-4 text-right">Total</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {orders.map((order) => (
              <TableRow key={order.id} className="cursor-pointer" onClick={() => ctx.openOrder(order)}>
                <TableCell className="pl-4 font-mono text-xs">#{order.order_number}</TableCell>
                <TableCell>
                  <div className="flex items-center gap-2">
                    <div className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-secondary text-[10px] font-semibold">{initials(order.users?.full_name || order.company)}</div>
                    <div className="min-w-0">
                      <div className="truncate font-medium">{order.users?.full_name || order.company || "Guest customer"}</div>
                      <div className="truncate text-xs text-muted-foreground">{order.customer_email}</div>
                    </div>
                  </div>
                </TableCell>
                <TableCell><StatusBadge status={order.status} /></TableCell>
                <TableCell>{human(order.production_status)}</TableCell>
                <TableCell className="pr-4 text-right font-semibold">{money.format(num(order.total))}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : <div className="px-4 pb-4"><Empty>No orders yet.</Empty></div>}
    </Frame>
  );
}

function OrderPipeline({ m }: { m: DashboardMetrics }) {
  return (
    <Frame title="Order pipeline" description="Status distribution across live orders" icon={TrendingUp} href="/admin/orders" bodyClassName="space-y-2">
      {["file_review", "proofing", "in_production", "awaiting_payment"].map((status) => {
        const count = m.orders.filter((order) => order.status === status || order.production_status === status).length;
        const width = Math.max(8, Math.round((count / Math.max(1, m.orders.length)) * 100));
        return (
          <div key={status} className="rounded-lg border bg-background/35 p-2.5">
            <div className="mb-2 flex items-center justify-between text-sm">
              <span className="font-medium">{human(status)}</span>
              <Badge variant="outline">{count}</Badge>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-secondary">
              <div className="h-full rounded-full bg-primary" style={{ width: `${width}%` }} />
            </div>
          </div>
        );
      })}
    </Frame>
  );
}

function ProductionHealth({ m }: { m: DashboardMetrics }) {
  return (
    <Frame title="Production health overview" description="Live posture across the shop floor" icon={Zap} href="/admin/production">
      <div className="grid gap-2 sm:grid-cols-2 2xl:grid-cols-4">
        {["file_check", "proof_pending", "printing", "on_hold"].map((status) => (
          <div key={status} className={cn("rounded-lg border p-4 text-center", statusTone(status))}>
            <div className="text-[10px] font-semibold uppercase">{human(status)}</div>
            <div className="mt-1 text-2xl font-semibold">{m.jobs.filter((job) => job.status === status).length}</div>
          </div>
        ))}
      </div>
      <div className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
        <Zap className="h-4 w-4 shrink-0 text-primary" />
        Active production is tracking {m.activeProduction.length} jobs across prepress, design, print, and finishing.
      </div>
    </Frame>
  );
}

function Approvals({ ctx }: { ctx: CardContext }) {
  const proofs = ctx.data?.proofs ?? [];
  const waiting = proofs.filter((p) => p.sent_at && !p.customer_approved_at && !p.rejected_at).length;
  const orders = ctx.m.approvalsNeeded;
  return (
    <Frame title="Proofing and approvals" description={`${orders.length} orders in review · ${waiting} proofs with customers`} icon={CARDS.approvals.icon} href="/admin/artwork" bodyClassName="space-y-2">
      {orders.slice(0, 8).map((order) => (
        <button key={order.id} type="button" onClick={() => ctx.openOrder(order)} className="flex w-full items-center gap-3 rounded-lg border bg-background/35 p-2.5 text-left hover:bg-accent/40">
          <span className="font-mono text-xs">#{order.order_number}</span>
          <span className="min-w-0 flex-1 truncate text-sm">{order.users?.full_name || order.company || order.customer_email || "Guest customer"}</span>
          <StatusBadge status={order.status} />
        </button>
      ))}
      {!orders.length && <Empty>Nothing waiting on artwork or proofs.</Empty>}
    </Frame>
  );
}

type PipelinePayload = { opportunities: OpportunityListRow[] };

function PipelineSummary() {
  const [rows, setRows] = useState<OpportunityListRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    pipelineRequest<PipelinePayload>("/opportunities")
      .then((payload) => alive && setRows(payload.opportunities ?? []))
      .catch((e) => alive && setError(errorMessage(e, "Could not load the Pipeline.")));
    return () => {
      alive = false;
    };
  }, []);
  const open = (rows ?? []).filter((r) => ACTIVE_STAGES.includes(r.stage));
  const valueOf = (r: OpportunityListRow) => num(r.value ?? r.estimated_value);
  const total = open.reduce((s, r) => s + valueOf(r), 0);
  const weighted = open.reduce((s, r) => s + valueOf(r) * (num(r.probability) / 100), 0);
  const most = Math.max(1, ...ACTIVE_STAGES.map((stage) => open.filter((r) => r.stage === stage).length));
  return (
    <Frame title="Sales pipeline" description="Open opportunities by stage" icon={TrendingUp} href="/admin/pipeline">
      {error ? <Empty>{error}</Empty> : !rows ? <p className="text-sm text-muted-foreground">Loading pipeline…</p> : (
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-2 text-center">
            {[["Open", String(open.length)], ["Value", money.format(total)], ["Weighted", money.format(weighted)]].map(([label, value]) => (
              <div key={label} className="rounded-lg border bg-background/35 p-2">
                <div className="text-[10px] font-semibold uppercase text-muted-foreground">{label}</div>
                <div className="mt-1 truncate text-sm font-semibold tabular-nums">{value}</div>
              </div>
            ))}
          </div>
          <div className="space-y-1.5">
            {ACTIVE_STAGES.map((stage) => {
              const count = open.filter((r) => r.stage === stage).length;
              return (
                <div key={stage} className="flex items-center gap-2 text-xs" title={`${STAGE_META[stage].label}: ${count}`}>
                  <span className="w-20 shrink-0 truncate text-muted-foreground">{STAGE_META[stage].short}</span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-secondary">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${count ? Math.max(6, (count / most) * 100) : 0}%` }} />
                  </div>
                  <span className="w-6 text-right tabular-nums">{count}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </Frame>
  );
}

// A single-series bar chart (one hue, labeled axis, hover tooltip per bar).
function Bars({ points, format, label }: { points: { key: string; label: string; value: number; current?: boolean }[]; format: (v: number) => string; label: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...points.map((p) => p.value));
  const W = 280, H = 120, top = 14, bottom = 18;
  const slot = W / Math.max(1, points.length);
  const barW = Math.min(28, slot * 0.6);
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-36 w-full" role="img" aria-label={label}>
        <line x1={0} x2={W} y1={H - bottom} y2={H - bottom} className="stroke-border" strokeWidth={1} />
        {points.map((p, i) => {
          const h = (p.value / max) * (H - top - bottom);
          const x = i * slot + (slot - barW) / 2;
          const y = H - bottom - h;
          return (
            <g key={p.key} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect x={i * slot} y={0} width={slot} height={H} fill="transparent" />
              {h > 0 && (
                <path
                  d={`M${x},${H - bottom} V${y + Math.min(4, h)} Q${x},${y} ${x + Math.min(4, h)},${y} H${x + barW - Math.min(4, h)} Q${x + barW},${y} ${x + barW},${y + Math.min(4, h)} V${H - bottom} Z`}
                  className={cn("fill-primary transition-opacity", hover !== null && hover !== i && "opacity-50", !p.current && hover === null && "opacity-80")}
                />
              )}
              <text x={i * slot + slot / 2} y={H - 4} textAnchor="middle" className={cn("fill-muted-foreground text-[9px]", p.current && "fill-foreground font-semibold")}>{p.label}</text>
              <title>{`${p.key}: ${format(p.value)}`}</title>
            </g>
          );
        })}
      </svg>
      {hover !== null && (
        <div className="pointer-events-none absolute -top-1 rounded-md border bg-popover px-2 py-1 text-xs text-popover-foreground shadow-sm"
          style={{ left: `${((hover + 0.5) / points.length) * 100}%`, transform: "translateX(-50%)" }}>
          <span className="text-muted-foreground">{points[hover].label}</span> <span className="font-semibold tabular-nums">{format(points[hover].value)}</span>
        </div>
      )}
    </div>
  );
}

function RevenueChart({ m }: { m: DashboardMetrics }) {
  const today = m.revenueByDay.at(-1)?.day;
  const points = m.revenueByDay.map((d) => ({
    key: d.day,
    label: new Date(`${d.day}T12:00:00`).toLocaleDateString("en-US", { weekday: "short" }),
    value: d.total,
    current: d.day === today,
  }));
  return (
    <Frame title="Payments by day" description={`${money.format(m.revenue)} paid in the last 7 days`} icon={CARDS.chart_revenue.icon} href="/admin/payments">
      {m.revenue ? <Bars points={points} format={(v) => money.format(v)} label="Paid payments per day, last 7 days" /> : <Empty>No paid payments this week.</Empty>}
    </Frame>
  );
}

function ProductionChart({ m }: { m: DashboardMetrics }) {
  const most = Math.max(1, ...m.jobsByStatus.map((s) => s.count));
  return (
    <Frame title="Jobs by status" description={`${m.jobs.length} production jobs`} icon={CARDS.chart_production.icon} href="/admin/production" bodyClassName="space-y-1.5">
      {m.jobsByStatus.map(({ status, count }) => (
        <div key={status} className="flex items-center gap-2 text-xs" title={`${human(status)}: ${count}`}>
          <span className="w-24 shrink-0 truncate text-muted-foreground">{human(status)}</span>
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-secondary">
            <div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(4, (count / most) * 100)}%` }} />
          </div>
          <span className="w-6 text-right tabular-nums">{count}</span>
        </div>
      ))}
      {!m.jobsByStatus.length && <Empty>No production jobs yet.</Empty>}
    </Frame>
  );
}

function ScheduleCalendar({ ctx }: { ctx: CardContext }) {
  const zone = ctx.m.timeZone;
  const todayKey = localDay(new Date().toISOString(), zone);
  // Open on the current month in the organization's time zone.
  const [month, setMonth] = useState(() => {
    const [year, m] = (todayKey ?? "").split("-").map(Number);
    const now = new Date();
    return year && m ? new Date(year, m - 1, 1) : new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [picked, setPicked] = useState<string | null>(todayKey);
  const byDay = useMemo(() => {
    const map = new Map<string, typeof ctx.m.due>();
    for (const item of ctx.m.due) {
      const key = localDay(item.due, zone);
      if (!key) continue;
      map.set(key, [...(map.get(key) ?? []), item]);
    }
    return map;
  }, [ctx.m.due, zone]);
  const first = month.getDay();
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells: (number | null)[] = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  const keyOf = (d: number) => dayKey(month.getFullYear(), month.getMonth(), d);
  const pickedItems = picked ? byDay.get(picked) ?? [] : [];
  const shift = (delta: number) => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + delta, 1));
  return (
    <Frame title="Production calendar" description="Orders and jobs due" icon={CalendarCheck} href="/admin/production-schedule"
      action={
        <div className="flex items-center gap-0.5">
          <button type="button" onClick={() => shift(-1)} aria-label="Previous month" className="grid h-6 w-6 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"><ChevronLeft className="h-4 w-4" /></button>
          <span className="min-w-[5.5rem] text-center text-xs font-medium">{month.toLocaleDateString("en-US", { month: "short", year: "numeric" })}</span>
          <button type="button" onClick={() => shift(1)} aria-label="Next month" className="grid h-6 w-6 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"><ChevronRight className="h-4 w-4" /></button>
        </div>
      }>
      <div className="grid grid-cols-7 gap-0.5 text-center text-[10px] text-muted-foreground">
        {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => <div key={i} className="py-1 font-semibold">{d}</div>)}
        {cells.map((d, i) => {
          if (!d) return <div key={`e${i}`} />;
          const key = keyOf(d);
          const count = byDay.get(key)?.length ?? 0;
          return (
            <button key={key} type="button" onClick={() => setPicked(key)} aria-label={`${key}: ${count} due`} aria-pressed={picked === key}
              className={cn("relative grid h-8 place-items-center rounded-md text-xs text-foreground hover:bg-accent",
                key === todayKey && "font-semibold ring-1 ring-primary", picked === key && "bg-accent")}>
              {d}
              {count > 0 && <span className="absolute bottom-0.5 h-1 w-1 rounded-full bg-primary" />}
            </button>
          );
        })}
      </div>
      <div className="mt-2 space-y-1">
        {pickedItems.slice(0, 4).map((item) => (
          <button key={item.id} type="button" onClick={openOrderById(ctx, item.orderId)} className="flex w-full items-center gap-2 rounded-md px-1.5 py-1 text-left text-xs hover:bg-accent/40">
            <Badge variant="outline" className="h-4 px-1 text-[10px] font-normal">{item.kind}</Badge>
            <span className="min-w-0 flex-1 truncate">{item.label}</span>
          </button>
        ))}
        {picked && !pickedItems.length && <p className="px-1.5 text-xs text-muted-foreground">Nothing due {picked === todayKey ? "today" : "that day"}.</p>}
      </div>
    </Frame>
  );
}

function Upcoming({ ctx, limit }: { ctx: CardContext; limit: number }) {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const items = ctx.m.due.filter((d) => Date.parse(d.due) >= start.getTime()).slice(0, limit);
  const overdue = ctx.m.due.filter((d) => Date.parse(d.due) < start.getTime()).length;
  return (
    <Frame title="Upcoming" description={overdue ? `${overdue} overdue` : "Next orders and jobs due"} icon={CARDS.upcoming.icon} href="/admin/production-schedule" bodyClassName="space-y-1.5">
      {items.map((item) => (
        <button key={item.id} type="button" onClick={openOrderById(ctx, item.orderId)} className="flex w-full items-center gap-3 rounded-lg border bg-background/35 p-2 text-left hover:bg-accent/40">
          <div className="w-11 shrink-0 text-center">
            <div className="text-[10px] uppercase text-muted-foreground">{new Date(item.due).toLocaleDateString("en-US", { month: "short" })}</div>
            <div className="text-base font-semibold leading-none">{new Date(item.due).getDate()}</div>
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium">{item.label}</div>
            <div className="truncate text-xs text-muted-foreground">{item.detail}</div>
          </div>
        </button>
      ))}
      {!items.length && <Empty>Nothing coming due.</Empty>}
    </Frame>
  );
}

function QuickActions({ ctx }: { ctx: CardContext }) {
  const links: [string, string, typeof Plus][] = [
    ["New order", "/admin/orders", Plus],
    ["New opportunity", "/admin/pipeline", TrendingUp],
    ["Review artwork", "/admin/artwork", Upload],
    ["New invoice", "/admin/payments", FilePlus2],
    ["Schedule", "/admin/production-schedule", CalendarCheck],
    ["Messages", "/admin/communications?tab=messages", MessageSquare],
  ];
  return (
    <Frame title="Quick actions" icon={CARDS.quick_actions.icon}>
      <div className="grid grid-cols-2 gap-2">
        {links.map(([label, href, Icon]) => (
          <Button key={label} variant="outline" size="sm" className="justify-start" asChild>
            <Link href={href}><Icon className="h-4 w-4" /> {label}</Link>
          </Button>
        ))}
        <Button variant="outline" size="sm" className="col-span-2 justify-start" onClick={ctx.exportOrders}><Download className="h-4 w-4" /> Export orders (CSV)</Button>
      </div>
    </Frame>
  );
}

function Notepad({ userId, cardId }: { userId: string; cardId: string }) {
  const [text, setText] = useState("");
  const [state, setState] = useState<"idle" | "saved">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => setText(readNote(userId, cardId)), [userId, cardId]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const change = (value: string) => {
    setText(value);
    setState("idle");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      writeNote(userId, cardId, value);
      setState("saved");
    }, 400);
  };
  return (
    <Frame title="Notepad" icon={CARDS.notepad.icon} action={state === "saved" ? <span className="text-xs text-muted-foreground">Saved</span> : null} bodyClassName="flex">
      <textarea value={text} onChange={(e) => change(e.target.value)} placeholder="Notes, reminders, phone numbers…" aria-label="Notes"
        className="min-h-[8rem] w-full flex-1 resize-none rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring" />
    </Frame>
  );
}

function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(id);
  }, []);
  return (
    <div className="flex h-full min-h-[96px] flex-col justify-center rounded-lg border bg-card p-4 text-card-foreground shadow-sm">
      <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{now.toLocaleDateString("en-US", { weekday: "long" })}</div>
      <div className="mt-1 text-[22px] font-semibold leading-none tabular-nums">{now.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}</div>
      <div className="mt-2 text-[11px] text-muted-foreground">{now.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}</div>
    </div>
  );
}

export function ShortcutCard({ shortcut }: { shortcut?: { href: string; title: string; icon: React.ComponentType<{ className?: string }> } }): ReactNode {
  if (!shortcut) return <div className="grid h-full min-h-[96px] place-items-center rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">This page isn&apos;t available any more.</div>;
  const Icon = shortcut.icon;
  return (
    <Link href={shortcut.href}
      className="group flex h-full min-h-[96px] w-full flex-col items-center justify-center gap-2 rounded-lg border bg-card p-4 text-center shadow-sm transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <span className="grid h-10 w-10 place-items-center rounded-lg bg-secondary transition-transform group-hover:scale-105"><Icon className="h-5 w-5" /></span>
      <span className="text-sm font-medium">{shortcut.title}</span>
    </Link>
  );
}
