"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Ban, CalendarClock, CircleDollarSign, CircleDot, ClipboardList, Download, Factory, FileQuestion, Hourglass, MapPin, NotebookPen, Package, PanelRightOpen, Plus, Printer, RefreshCw, Tag, Truck, UserCog, UserRound, Wallet } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";

import { createAdminOrder, createProductionJob, getCurrentAdminProfile, loadAdminDashboardData, updateAdminOrder, updateProductionJob } from "@/lib/admin/admin-api";
import type { AdminDashboardData, Order } from "@/lib/admin/types";
import { FINANCE_ROLES, OFFICE_STAFF_ROLES, PRODUCTION_ROLES, roleIn } from "@/lib/rbac/roles";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import {
  CollectionView,
  errorText,
  type CollectionAction,
  type CollectionBoard,
  type CollectionColumn,
  type CollectionDate,
  type CollectionFilter,
  type CollectionMessage,
  type CollectionStat,
} from "@/components/admin/collection/collection-view";
import { IconTile } from "@/components/admin/collection/kit";
import { dateOnly, exportCsv, isPast, loadOrderExtras, localDay, orderAddress, runEach, withinDays } from "@/components/admin/orders/collection-helpers";
import { loadOrderDetail, loadOrderItems, loadOrderJobs, loadOrderPage, printOrdersAfter, type OrderDetail, type OrderJob, type OrderListRow } from "@/components/admin/orders/order-actions";
import { AdminShell } from "@/components/admin/shell/admin-shell";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const orderStatuses = ["new", "quote_requested", "awaiting_payment", "paid", "file_review", "proofing", "approved", "in_production", "ready_for_pickup", "ready_to_ship", "shipped", "delivered", "completed", "cancelled", "refunded"];
const paymentStatuses = ["unpaid", "pending", "paid", "partially_paid", "failed", "refunded", "partially_refunded"];
const productionStatuses = ["new", "file_check", "design_needed", "proof_pending", "proof_approved", "print_ready", "printing", "finishing", "install_scheduled", "ready", "completed", "on_hold"];

// The workflow board's lanes (the old hand-rolled Kanban): an order sits in the
// first lane it matches; dropping it sets all three statuses to the lane's values.
const lanes = [
  { id: "pending", label: "Pending", matches: (order: Order) => order.status === "quote_requested" || order.status === "new", update: { status: "new", paymentStatus: "unpaid", productionStatus: "new" } },
  { id: "pending_payment", label: "Pending payment", matches: (order: Order) => order.status === "awaiting_payment" || ["unpaid", "pending"].includes(order.payment_status), update: { status: "awaiting_payment", paymentStatus: "pending", productionStatus: "new" } },
  { id: "deposit_paid", label: "Deposit paid", matches: (order: Order) => order.payment_status === "partially_paid", update: { status: "paid", paymentStatus: "partially_paid", productionStatus: "file_check" } },
  { id: "awaiting_approval", label: "Awaiting approval", matches: (order: Order) => ["file_review", "proofing"].includes(order.status) || ["proof_pending", "design_needed"].includes(order.production_status), update: { status: "proofing", paymentStatus: "partially_paid", productionStatus: "proof_pending" } },
  { id: "approved", label: "Approved", matches: (order: Order) => order.status === "approved" || order.production_status === "proof_approved", update: { status: "approved", paymentStatus: "partially_paid", productionStatus: "proof_approved" } },
  { id: "order_paid", label: "Order paid", matches: (order: Order) => order.payment_status === "paid" && !["in_production", "ready_to_ship", "shipped", "delivered", "completed"].includes(order.status), update: { status: "paid", paymentStatus: "paid", productionStatus: "print_ready" } },
  { id: "in_production", label: "In production / print", matches: (order: Order) => order.status === "in_production" || ["printing", "finishing"].includes(order.production_status), update: { status: "in_production", paymentStatus: "paid", productionStatus: "printing" } },
  { id: "post_production", label: "Post production", matches: (order: Order) => order.production_status === "ready", update: { status: "ready_to_ship", paymentStatus: "paid", productionStatus: "ready" } },
  { id: "shipping", label: "Shipping", matches: (order: Order) => ["ready_to_ship", "shipped", "ready_for_pickup"].includes(order.status), update: { status: "shipped", paymentStatus: "paid", productionStatus: "ready" } },
  { id: "complete", label: "Complete", matches: (order: Order) => ["delivered", "completed"].includes(order.status), update: { status: "completed", paymentStatus: "paid", productionStatus: "completed" } },
] as const;
const OTHER_LANE = "__other__";
const DONE_STATUSES = ["delivered", "completed", "cancelled", "refunded"];

type OrderRow = Order & {
  created_at: string | null;
  shipping_method: string | null;
  /** Ship-to address: the order's own, else the customer's saved address. */
  address: string | null;
  address_source: "shipping" | "customer" | null;
  customer: string;
  /** Latest shipment shipped_at (from the loaded shipments). */
  shipped_at: string | null;
  jobs: OrderJob[];
  /** Staff on the first assigned production job. */
  assignee_id: string | null;
  assignee: string | null;
};

type OrderPatch = { status?: string; paymentStatus?: string; productionStatus?: string; dueAt?: string; /** Appended to the internal notes. */ note?: string };

function human(value: string | null | undefined) {
  return String(value || "unknown").replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function numberValue(value: number | string | null | undefined) {
  return Number(value || 0);
}

function toneOf(status: string): "good" | "active" | "bad" | "neutral" {
  if (["paid", "completed", "ready", "delivered", "proof_approved", "approved"].includes(status)) return "good";
  if (["pending", "awaiting_payment", "proof_pending", "printing", "finishing", "file_check", "print_ready", "in_production", "proofing"].includes(status)) return "active";
  if (["unpaid", "failed", "cancelled", "refunded", "on_hold", "design_needed"].includes(status)) return "bad";
  return "neutral";
}

function statusTone(status: string) {
  const tone = toneOf(status);
  if (tone === "good") return "border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
  if (tone === "active") return "border-primary/20 bg-primary/15 text-lime-800 dark:text-lime-200";
  if (tone === "bad") return "border-red-500/20 bg-red-500/10 text-red-700 dark:text-red-300";
  return "border-border bg-secondary text-secondary-foreground";
}

const PIN_COLORS = { good: "#10b981", active: undefined, bad: "#ef4444", neutral: "#64748b" } as const;

const orderNo = (order: Pick<Order, "order_number" | "id">) => `#${order.order_number || order.id.slice(0, 8)}`;
const customerName = (order: Order) => order.users?.full_name || order.company || order.customer_email || order.customer_phone || "Guest customer";
const laneOf = (order: Order) => lanes.find((lane) => lane.matches(order))?.id ?? OTHER_LANE;
const isOverdue = (order: Order) => isPast(order.due_at) && !DONE_STATUSES.includes(order.status);
const shortDate = (value: string | null | undefined) => (value ? new Date(value).toLocaleDateString() : null);
/** The statuses in `known` order, then any others found in the data. */
const withPresent = (known: string[], present: string[]) => [...known, ...present.filter((value) => value && !known.includes(value))];

const isQuote = (order: Order) => order.status === "quote_requested";
/** Live work: not a quote and not delivered, completed, cancelled or refunded. */
const isOpen = (order: Order) => !isQuote(order) && !DONE_STATUSES.includes(order.status);
const awaitsPayment = (order: Order) =>
  !isQuote(order) && !["cancelled", "refunded"].includes(order.status) && (order.status === "awaiting_payment" || ["unpaid", "pending", "partially_paid"].includes(order.payment_status));
const inProduction = (order: Order) => order.status === "in_production" || ["printing", "finishing"].includes(order.production_status);
/** Counts toward sales: not a quote, not cancelled or refunded. */
const isBooked = (order: Order) => !["cancelled", "refunded", "quote_requested"].includes(order.status);
const shippedThisWeek = (order: OrderRow) => {
  if (!order.shipped_at) return false;
  const age = Date.now() - new Date(order.shipped_at).getTime();
  return age >= -3600 * 1000 && age <= 7 * 86400 * 1000;
};
const count = <T,>(rows: T[], test: (row: T) => boolean) => rows.reduce((n, row) => n + (test(row) ? 1 : 0), 0);
const appendNote = (existing: string | null | undefined, note: string) =>
  `${existing?.trim() ? `${existing.trimEnd()}\n` : ""}[${new Date().toLocaleDateString()}] ${note.trim()}`;
const UNASSIGNED = "__unassigned__";
/** Orders loaded without asking; past that, "Load more" / "Load all". */
const AUTO_LOAD = 1000;
const countFmt = new Intl.NumberFormat("en-US");

export function AdminOrders() {
  const [authState, setAuthState] = useState<"checking" | "allowed" | "denied">("checking");
  const [role, setRole] = useState<string | null>(null);
  const [data, setData] = useState<AdminDashboardData | null>(null);
  // The orders themselves come a page at a time from /api/admin/orders (newest
  // first). The first AUTO_LOAD load on their own; "Load more" / "Load all" fetch the rest.
  const [list, setList] = useState<OrderListRow[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [detail, setDetail] = useState<OrderDetail | null>(null);
  const loaded = useRef(0);
  const generation = useRef(0);
  const [extras, setExtras] = useState<Awaited<ReturnType<typeof loadOrderExtras>> | null>(null);
  const [jobs, setJobs] = useState<Map<string, OrderJob[]>>(() => new Map());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [message, setMessage] = useState<CollectionMessage | null>(null);

  // Money (totals, revenue, payment status changes) is owners and admins only;
  // contact details and addresses are front office only (production roles get
  // neither from /api/admin/dashboard-data either).
  const finance = roleIn(role, FINANCE_ROLES);
  const office = roleIn(role, OFFICE_STAFF_ROLES);
  const canAssign = roleIn(role, PRODUCTION_ROLES);

  // Reload from the newest order, as far as was loaded before (at least AUTO_LOAD).
  const refresh = useCallback(async (openOrderId?: string) => {
    const gen = ++generation.current;
    setLoading(true);
    try {
      const want = Math.max(AUTO_LOAD, loaded.current);
      const [support, first] = await Promise.all([loadAdminDashboardData(), loadOrderPage(null)]);
      if (gen !== generation.current) return;
      setData(support);
      setLoadError(null);
      let all = first.orders;
      let cursor = first.next_cursor;
      setList(all);
      setTotal(first.total);
      setNextCursor(cursor);
      while (cursor && all.length < want) {
        const page = await loadOrderPage(cursor);
        if (gen !== generation.current) return;
        all = [...all, ...page.orders];
        cursor = page.next_cursor;
        setList(all);
        setNextCursor(cursor);
      }
      loaded.current = all.length;
      if (openOrderId) setSelectedOrder(all.find((order) => order.id === openOrderId) ?? null);
      const ids = all.map((order) => order.id);
      const [nextExtras, nextJobs] = await Promise.all([loadOrderExtras(ids), loadOrderJobs(ids)]);
      if (gen !== generation.current) return;
      setExtras(nextExtras);
      setJobs(nextJobs);
    } catch (error) {
      if (gen === generation.current) setLoadError(errorText(error));
    } finally {
      if (gen === generation.current) setLoading(false);
    }
  }, []);

  // Next pages: up to another AUTO_LOAD orders, or everything that's left.
  const loadMore = async (everything: boolean) => {
    if (!nextCursor || loadingMore) return;
    const gen = generation.current;
    setLoadingMore(true);
    try {
      let cursor: string | null = nextCursor;
      const added: OrderListRow[] = [];
      while (cursor && (everything || added.length < AUTO_LOAD)) {
        const page = await loadOrderPage(cursor, 500);
        if (gen !== generation.current) return;
        added.push(...page.orders);
        cursor = page.next_cursor;
        setList((current) => [...current, ...page.orders]);
        setNextCursor(cursor);
      }
      loaded.current += added.length;
      const ids = added.map((order) => order.id);
      const [moreExtras, moreJobs] = await Promise.all([loadOrderExtras(ids), loadOrderJobs(ids)]);
      if (gen !== generation.current) return;
      setExtras((current) => (current ? { orders: new Map([...current.orders, ...moreExtras.orders]), userAddresses: new Map([...current.userAddresses, ...moreExtras.userAddresses]) } : moreExtras));
      setJobs((current) => new Map([...current, ...moreJobs]));
    } catch (error) {
      setMessage({ text: errorText(error), error: true });
    } finally {
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    async function boot() {
      const profile = await getCurrentAdminProfile();
      if (!profile && process.env.NEXT_PUBLIC_SUPABASE_URL) {
        setAuthState("denied");
        return;
      }
      setRole(profile?.role ?? null);
      setAuthState("allowed");
      await refresh();
    }
    boot();
  }, [refresh]);

  const orders = list;

  // The drawer's items, payments, artwork, proofs and messages, for this order only.
  useEffect(() => {
    if (!selectedOrder) {
      setDetail(null);
      return;
    }
    let live = true;
    setDetail(null);
    loadOrderDetail(selectedOrder.id, finance)
      .then((next) => live && setDetail(next))
      .catch((error) => {
        if (!live) return;
        setDetail({ items: [], payments: [], messages: [], artwork: [], proofs: [] });
        setMessage({ text: `Couldn't load that order's details: ${errorText(error)}`, error: true });
      });
    return () => {
      live = false;
    };
  }, [selectedOrder, finance]);
  const payments = data?.payments ?? [];
  const users = useMemo(() => data?.users ?? [], [data]);
  const staff = useMemo(() => users.filter((user) => roleIn(user.role, PRODUCTION_ROLES) && user.status === "active"), [users]);
  const personName = useCallback(
    (id: string | null | undefined) => {
      if (!id) return null;
      const user = users.find((item) => item.id === id);
      return user?.full_name || user?.email || "Staff member";
    },
    [users],
  );

  const rows: OrderRow[] = useMemo(() => {
    return orders.map((order) => {
      const extra = extras?.orders.get(order.id);
      const ship = extras && office ? orderAddress(extra, extras.userAddresses, order.user_id) : null;
      const orderJobs = jobs.get(order.id) ?? [];
      const assigneeId = orderJobs.find((job) => job.assigned_staff_id)?.assigned_staff_id ?? null;
      return {
        ...order,
        created_at: order.created_at ?? extra?.created_at ?? null,
        shipping_method: order.shipping_method ?? extra?.shipping_method ?? null,
        address: ship?.address ?? null,
        address_source: ship?.source ?? null,
        customer: customerName(order),
        shipped_at: order.shipped_at ?? null,
        jobs: orderJobs,
        assignee_id: assigneeId,
        assignee: personName(assigneeId),
      };
    });
  }, [orders, extras, jobs, office, personName]);

  const patchLocal = (ids: string[], patch: Partial<Order>) =>
    setList((current) => current.map((order) => (ids.includes(order.id) ? { ...order, ...patch } : order)));

  // One PATCH per order (the API takes one at a time), then reload. Only
  // finance roles may change payment status (the API refuses others), so it's
  // left as it is for everyone else.
  const updateOrders = async (targets: OrderRow[], requested: OrderPatch, verb: string) => {
    const patch: OrderPatch = finance ? requested : { ...requested, paymentStatus: undefined };
    const local: Partial<Order> = {};
    if (patch.status) local.status = patch.status;
    if (patch.paymentStatus) local.payment_status = patch.paymentStatus;
    if (patch.productionStatus) local.production_status = patch.productionStatus;
    if (patch.dueAt !== undefined) local.due_at = patch.dueAt ? new Date(`${patch.dueAt}T12:00:00`).toISOString() : null;
    patchLocal(targets.map((order) => order.id), local);
    try {
      return await runEach(
        targets,
        (order) =>
          updateAdminOrder({
            orderId: order.id,
            status: patch.status ?? order.status,
            paymentStatus: patch.paymentStatus ?? order.payment_status,
            productionStatus: patch.productionStatus ?? order.production_status,
            internalNotes: patch.note ? appendNote(order.internal_notes, patch.note) : order.internal_notes || "",
            dueAt: patch.dueAt ?? dateOnly(order.due_at),
          }),
        { verb, noun: ["order", "orders"], label: orderNo },
      );
    } finally {
      void refresh();
    }
  };

  // Assigning an order assigns its open production jobs (all of them if every
  // job is finished). An order with no job gets one, at its production status.
  const assignOrders = async (targets: OrderRow[], staffId: string | null) => {
    const fresh = await loadOrderJobs(targets.map((order) => order.id));
    try {
      return await runEach(
        targets,
        async (order) => {
          const list = fresh.get(order.id) ?? [];
          if (!list.length) {
            if (!staffId) return;
            await createProductionJob({ orderId: order.id, status: order.production_status, priority: 100, station: "Prepress", dueAt: dateOnly(order.due_at), assignedStaffId: staffId, notes: "" });
            return;
          }
          const open = list.filter((job) => !["ready", "completed"].includes(job.status));
          for (const job of open.length ? open : list) {
            await updateProductionJob({
              jobId: job.id,
              orderId: order.id,
              status: job.status,
              priority: job.priority ?? 100,
              station: job.station ?? "",
              dueAt: dateOnly(job.due_at),
              assignedStaffId: staffId ?? undefined,
              notes: job.notes ?? "",
            });
          }
        },
        { verb: staffId ? `Assigned to ${personName(staffId)}:` : "Unassigned", noun: ["order", "orders"], label: orderNo },
      );
    } finally {
      void refresh();
    }
  };

  const paidThisWeek = payments.filter((payment) => payment.status === "paid").reduce((sum, payment) => sum + numberValue(payment.amount), 0);

  const presentStatuses = useMemo(() => [...new Set(orders.map((order) => order.status))], [orders]);
  const presentPayments = useMemo(() => [...new Set(orders.map((order) => order.payment_status))], [orders]);
  const presentProduction = useMemo(() => [...new Set(orders.map((order) => order.production_status))], [orders]);

  const columns: CollectionColumn<OrderRow>[] = [
    {
      id: "order",
      label: "Order",
      sort: (order) => order.order_number ?? order.id,
      cell: (order) => <span className="whitespace-nowrap font-mono text-xs">{orderNo(order)}</span>,
    },
    {
      id: "customer",
      label: "Customer",
      sort: (order) => order.customer.toLowerCase(),
      className: "min-w-[12rem]",
      cell: (order) => (
        <div className="min-w-0">
          <div className="truncate font-medium">{order.customer}</div>
          {office && <div className="truncate text-xs text-muted-foreground">{order.customer_email || order.customer_phone}</div>}
        </div>
      ),
    },
    { id: "status", label: "Status", sort: (order) => orderStatuses.indexOf(order.status), cell: (order) => <StatusBadge status={order.status} /> },
    { id: "payment", label: "Payment", sort: (order) => paymentStatuses.indexOf(order.payment_status), cell: (order) => <StatusBadge status={order.payment_status} /> },
    { id: "production", label: "Production", sort: (order) => productionStatuses.indexOf(order.production_status), cell: (order) => <span className="whitespace-nowrap">{human(order.production_status)}</span> },
    {
      id: "assignee",
      label: "Assigned to",
      sort: (order) => order.assignee?.toLowerCase(),
      cell: (order) => (order.assignee ? <span className="whitespace-nowrap">{order.assignee}</span> : <span className="text-muted-foreground">{order.jobs.length ? "Unassigned" : "No job yet"}</span>),
    },
    {
      id: "due",
      label: "Due",
      sort: (order) => order.due_at,
      className: "whitespace-nowrap",
      cell: (order) =>
        order.due_at ? (
          <span className={cn(isOverdue(order) && "font-medium text-red-600 dark:text-red-300")}>
            {shortDate(order.due_at)}
            {isOverdue(order) && " (late)"}
          </span>
        ) : (
          <span className="text-muted-foreground">Not set</span>
        ),
    },
    ...(finance
      ? [{ id: "total", label: "Total", sort: (order: OrderRow) => numberValue(order.total), className: "text-right font-semibold tabular-nums", cell: (order: OrderRow) => money.format(numberValue(order.total)) }]
      : []),
    { id: "shipping", label: "Fulfilment", sort: (order) => order.shipping_method, cell: (order) => <span className="whitespace-nowrap text-muted-foreground">{order.shipping_method ? human(order.shipping_method) : "—"}</span> },
    { id: "shipped", label: "Shipped", sort: (order) => order.shipped_at, className: "whitespace-nowrap text-muted-foreground", cell: (order) => shortDate(order.shipped_at) ?? "—" },
    { id: "created", label: "Created", sort: (order) => order.created_at, className: "whitespace-nowrap text-muted-foreground", cell: (order) => shortDate(order.created_at) ?? "—" },
  ];

  const filters: CollectionFilter<OrderRow>[] = [
    { id: "open", label: "Open", group: "Show", icon: ClipboardList, test: isOpen },
    { id: "quotes", label: "Quotes", group: "Show", icon: FileQuestion, test: isQuote },
    { id: "awaiting-payment", label: "Awaiting payment", group: "Show", icon: Hourglass, test: awaitsPayment },
    { id: "in-production", label: "In production", group: "Show", icon: Factory, test: inProduction },
    { id: "shipped-week", label: "Shipped this week", group: "Show", icon: Truck, test: shippedThisWeek },
    ...withPresent([], presentStatuses).sort((a, b) => orderStatuses.indexOf(a) - orderStatuses.indexOf(b)).map((status) => ({ id: `status-${status}`, label: human(status), group: "Status", test: (order: OrderRow) => order.status === status })),
    ...withPresent([], presentPayments).sort((a, b) => paymentStatuses.indexOf(a) - paymentStatuses.indexOf(b)).map((status) => ({ id: `pay-${status}`, label: human(status), group: "Payment", test: (order: OrderRow) => order.payment_status === status })),
    ...withPresent([], presentProduction).sort((a, b) => productionStatuses.indexOf(a) - productionStatuses.indexOf(b)).map((status) => ({ id: `prod-${status}`, label: human(status), group: "Production", test: (order: OrderRow) => order.production_status === status })),
    { id: "overdue", label: "Overdue", icon: AlertTriangle, test: isOverdue },
    { id: "due-week", label: "Due in 7 days", icon: CalendarClock, test: (order) => withinDays(order.due_at, 7) && !DONE_STATUSES.includes(order.status) },
    { id: "no-due", label: "No due date", test: (order) => !order.due_at },
    { id: "unassigned", label: "Open, nobody assigned", icon: UserCog, test: (order) => isOpen(order) && !order.assignee_id },
    ...(finance ? [{ id: "discount", label: "Discount applied", icon: Tag, test: (order: OrderRow) => numberValue(order.discount_amount) > 0 || Boolean(order.coupon_id) }] : []),
    { id: "guest", label: "No customer account", icon: UserRound, test: (order) => !order.user_id },
    ...(office ? [{ id: "has-address", label: "Has ship-to address", icon: MapPin, test: (order: OrderRow) => Boolean(order.address) }] : []),
  ];

  const stats: CollectionStat<OrderRow>[] = [
    { id: "open", label: "Open orders", icon: ClipboardList, filter: "open", value: (shown) => count(shown, isOpen), hint: (_shown, all) => `${count(all, isOpen)} open of ${countFmt.format(all.length)}${total !== null && total > all.length ? ` (of ${countFmt.format(total)})` : ""} loaded` },
    { id: "awaiting-payment", label: "Awaiting payment", icon: Hourglass, tone: "warn", filter: "awaiting-payment", value: (shown) => count(shown, awaitsPayment), hint: () => "Unpaid, pending or part paid" },
    { id: "in-production", label: "In production", icon: Factory, filter: "in-production", value: (shown) => count(shown, inProduction), hint: (shown) => `${count(shown, (order) => !["completed", "ready", "delivered"].includes(order.production_status))} in the production queue` },
    { id: "shipped-week", label: "Shipped this week", icon: Truck, tone: "good", filter: "shipped-week", value: (shown) => count(shown, shippedThisWeek), hint: () => "From shipment records" },
    { id: "quotes", label: "Quotes", icon: FileQuestion, filter: "quotes", value: (shown) => count(shown, isQuote), hint: () => "Waiting on a price" },
    { id: "overdue", label: "Overdue", icon: AlertTriangle, tone: "bad", filter: "overdue", value: (shown) => count(shown, isOverdue), hint: () => "Past due and not done" },
    ...(finance
      ? [
          {
            id: "revenue",
            label: "Order value",
            icon: Wallet,
            tone: "good" as const,
            value: (shown: OrderRow[]) => money.format(shown.filter(isBooked).reduce((sum, order) => sum + numberValue(order.total), 0)),
            hint: () => `${money.format(paidThisWeek)} paid in the last 7 days`,
          },
        ]
      : []),
  ];

  const statusLanes = (known: string[], present: string[]) => withPresent(known, present).map((status) => ({ id: status, label: <StatusBadge status={status} /> }));
  const assigneeIds = [...new Set(rows.map((order) => order.assignee_id).filter((id): id is string => Boolean(id)))];

  const boards: CollectionBoard<OrderRow>[] = [
    {
      id: "workflow",
      label: "Workflow",
      lanes: [
        ...lanes.map((lane) => ({ id: lane.id, label: lane.label })),
        ...(rows.some((order) => laneOf(order) === OTHER_LANE) ? [{ id: OTHER_LANE, label: <span className="text-muted-foreground">Other</span>, droppable: false }] : []),
      ],
      lane: laneOf,
      onMove: (targets, laneId) => {
        const lane = lanes.find((item) => item.id === laneId);
        if (!lane) return null;
        return updateOrders(targets, { status: lane.update.status, paymentStatus: lane.update.paymentStatus, productionStatus: lane.update.productionStatus }, `Moved to ${lane.label}:`);
      },
    },
    { id: "status", label: "Order status", lanes: statusLanes(orderStatuses, presentStatuses), lane: (order) => order.status, onMove: (targets, status) => updateOrders(targets, { status }, `Set ${human(status)} on`) },
    { id: "production", label: "Production", lanes: statusLanes(productionStatuses, presentProduction), lane: (order) => order.production_status, onMove: (targets, status) => updateOrders(targets, { productionStatus: status }, `Production set to ${human(status)} on`) },
    {
      id: "payment",
      label: "Payment",
      lanes: statusLanes(paymentStatuses, presentPayments),
      lane: (order) => order.payment_status,
      onMove: finance ? (targets, status) => updateOrders(targets, { paymentStatus: status }, `Payment set to ${human(status)} on`) : undefined,
    },
    {
      id: "assignee",
      label: "Assigned to",
      lanes: [
        { id: UNASSIGNED, label: <span className="text-muted-foreground">Unassigned</span> },
        ...withPresent(staff.map((user) => user.id), assigneeIds).map((id) => ({ id, label: personName(id) ?? "Staff member" })),
      ],
      lane: (order) => order.assignee_id ?? UNASSIGNED,
      onMove: canAssign ? (targets, laneId) => assignOrders(targets, laneId === UNASSIGNED ? null : laneId) : undefined,
    },
  ];

  const dates: CollectionDate<OrderRow>[] = [
    { id: "due", label: "Due date", get: (order) => order.due_at },
    { id: "created", label: "Created", get: (order) => order.created_at },
    { id: "shipped", label: "Shipped", get: (order) => order.shipped_at },
  ];


  const actions: CollectionAction<OrderRow>[] = [
    { label: "Open", icon: PanelRightOpen, single: true, run: (targets) => setSelectedOrder(targets[0]) },
    { label: "Status", icon: CircleDot, options: orderStatuses.map((status) => ({ value: status, label: human(status) })), pick: (targets, status) => updateOrders(targets, { status }, `Set ${human(status)} on`) },
    ...(finance
      ? [{ label: "Payment", icon: CircleDollarSign, options: paymentStatuses.map((status) => ({ value: status, label: human(status) })), pick: (targets: OrderRow[], status: string) => updateOrders(targets, { paymentStatus: status }, `Payment set to ${human(status)} on`) }]
      : []),
    { label: "Production", icon: Factory, options: productionStatuses.map((status) => ({ value: status, label: human(status) })), pick: (targets, status) => updateOrders(targets, { productionStatus: status }, `Production set to ${human(status)} on`) },
    ...(canAssign
      ? [
          {
            label: "Assign",
            icon: UserCog,
            options: [{ value: UNASSIGNED, label: "Nobody (unassign)" }, ...staff.map((user) => ({ value: user.id, label: `${user.full_name || user.email || "Staff member"} · ${human(user.role)}` }))],
            pick: (targets: OrderRow[], value: string) => assignOrders(targets, value === UNASSIGNED ? null : value),
          },
        ]
      : []),
    { label: "Due date", icon: CalendarClock, when: { submit: "Set due date", mode: "date", onSubmit: (targets, iso) => updateOrders(targets, { dueAt: localDay(iso) }, `Due ${new Date(iso).toLocaleDateString()} on`) } },
    {
      label: "Add note",
      icon: NotebookPen,
      input: {
        placeholder: "Internal note for these orders",
        submit: "Add note",
        validate: (value) => (value.trim() ? null : "Write a note first."),
        onSubmit: (targets, value) => updateOrders(targets, { note: value }, "Added a note to"),
      },
    },
    {
      label: "Print work orders",
      icon: Printer,
      more: true,
      run: (targets) =>
        printOrdersAfter(async () => {
          const items = await loadOrderItems(targets.map((order) => order.id));
          const itemsFor = (orderId: string) => items.filter((item) => item.order_id === orderId);
          return targets.map((order) => ({
            number: orderNo(order),
            customer: order.customer,
            status: human(order.status),
            production: human(order.production_status),
            due: shortDate(order.due_at),
            fulfilment: order.shipping_method ? human(order.shipping_method) : null,
            shipTo: order.address,
            total: finance ? money.format(numberValue(order.total)) : null,
            items: itemsFor(order.id).map((item) => ({ name: item.products?.name || "Product", quantity: Number(item.quantity || 1) })),
            customerNotes: order.customer_notes,
            internalNotes: order.internal_notes,
            assignee: order.assignee,
          }));
        }),
    },
    {
      label: "Export CSV",
      icon: Download,
      more: true,
      run: (targets) =>
        exportCsv(
          "orders",
          targets,
          [
            ["order_number", (o) => o.order_number],
            ["customer", (o) => o.customer],
            ["company", (o) => o.company],
            ...(office
              ? ([
                  ["email", (o) => o.customer_email],
                  ["phone", (o) => o.customer_phone],
                ] as [string, (o: OrderRow) => unknown][])
              : []),
            ["status", (o) => o.status],
            ["payment_status", (o) => o.payment_status],
            ["production_status", (o) => o.production_status],
            ["assigned_to", (o) => o.assignee],
            ...(finance
              ? ([
                  ["subtotal", (o) => o.subtotal],
                  ["discount", (o) => o.discount_amount],
                  ["total", (o) => o.total],
                ] as [string, (o: OrderRow) => unknown][])
              : []),
            ["due_at", (o) => o.due_at],
            ["created_at", (o) => o.created_at],
            ["shipped_at", (o) => o.shipped_at],
            ["fulfilment", (o) => o.shipping_method],
            ...(office ? ([["ship_to", (o) => o.address]] as [string, (o: OrderRow) => unknown][]) : []),
            ["customer_notes", (o) => o.customer_notes],
            ["internal_notes", (o) => o.internal_notes],
          ],
          ["order", "orders"],
        ),
    },
    {
      label: "Cancel orders",
      icon: Ban,
      destructive: true,
      more: true,
      show: (targets) => targets.some((order) => order.status !== "cancelled"),
      confirm: {
        title: (targets) => `Cancel ${targets.length === 1 ? orderNo(targets[0]) : `${targets.length} orders`}?`,
        description: "Sets the order status to Cancelled. Payments, production jobs and history are kept; refunds are handled on the Payments page.",
        confirmLabel: "Cancel orders",
      },
      run: (targets) => updateOrders(targets.filter((order) => order.status !== "cancelled"), { status: "cancelled" }, "Cancelled"),
    },
  ];

  return (
    <AdminShell crumb={["Orders"]}>
      {() => (
        <>
          {authState === "checking" && <Card><CardContent className="p-5 text-sm text-muted-foreground">Checking admin access...</CardContent></Card>}
          {authState === "denied" && <Card className="border-red-500/30"><CardContent className="p-5"><div className="font-semibold text-red-600 dark:text-red-300">Admin access required</div><Button className="mt-4" asChild><a href="/login?redirect=/admin/orders">Go to login</a></Button></CardContent></Card>}
          {authState === "allowed" && <>
            <div className="mb-5 flex flex-col gap-3 md:flex-row md:items-end md:justify-between"><div><h1 className="text-[25px] font-semibold tracking-tight">Orders command center</h1><p className="mt-1 max-w-3xl text-sm leading-5 text-muted-foreground">Every order from quote to delivery: status, payment, production, who&apos;s on it, and where it ships. Tick orders to change them together.</p></div><div className="flex flex-wrap gap-2"><Button variant="outline" size="icon" aria-label="Refresh orders" title="Refresh" onClick={() => void refresh()} disabled={loading}><RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} /></Button>{office && <Button onClick={() => setCreateOpen(true)}><Plus className="h-4 w-4" /> Create order</Button>}{finance && <Button variant="outline" asChild><Link href="/admin/payments">Process payment</Link></Button>}</div></div>
            <CollectionView<OrderRow>
              items={rows}
              getId={(order) => order.id}
              title={(order) => `${orderNo(order)} · ${order.customer}`}
              subtitle={(order) => [office ? order.customer_email || order.customer_phone : null, order.due_at ? `Due ${shortDate(order.due_at)}` : null, order.assignee ? `On ${order.assignee}` : null].filter(Boolean).join(" · ") || (office ? "No contact on file" : "No due date")}
              media={() => <IconTile icon={Package} />}
              badge={(order) => (
                <span className="flex flex-wrap items-center gap-1">
                  <StatusBadge status={order.status} />
                  <StatusBadge status={order.payment_status} />
                </span>
              )}
              meta={(order) => (
                <span className="flex items-center gap-2">
                  {finance && <span className="font-semibold text-foreground">{money.format(numberValue(order.total))}</span>}
                  <span className="text-muted-foreground/80">{finance ? "· " : ""}{human(order.production_status)}</span>
                </span>
              )}
              columns={columns}
              defaultSort={{ id: "created", dir: "desc" }}
              searchText={(order) => [order.order_number, order.customer, order.company, office ? order.customer_email : null, office ? order.customer_phone : null, order.status, order.payment_status, order.production_status, order.assignee, order.address, order.customer_notes, order.internal_notes].filter(Boolean).join(" ")}
              filters={filters}
              stats={stats}
              boards={boards}
              dates={dates}
              map={
                office
                  ? {
                      getLocation: (order) => (order.address ? { address: order.address, label: `${orderNo(order)} · ${order.customer}${order.address_source === "customer" ? " (customer address)" : ""}` } : null),
                      color: (order) => PIN_COLORS[toneOf(order.status)],
                    }
                  : undefined
              }
              actions={actions}
              onOpen={(order) => setSelectedOrder(order)}
              toolbar={
                total !== null && (nextCursor || list.length < total) ? (
                  <span className="flex items-center gap-2 text-xs text-muted-foreground">
                    <span>
                      {countFmt.format(list.length)} of {countFmt.format(total)} loaded
                    </span>
                    {nextCursor && (
                      <>
                        <Button size="sm" variant="outline" className="h-8" disabled={loadingMore || loading} onClick={() => void loadMore(false)}>
                          {loadingMore ? "Loading…" : "Load more"}
                        </Button>
                        <Button size="sm" variant="ghost" className="h-8" disabled={loadingMore || loading} onClick={() => void loadMore(true)}>
                          Load all
                        </Button>
                      </>
                    )}
                  </span>
                ) : null
              }
              storageKey="admin-orders"
              defaultView="table"
              noun={["order", "orders"]}
              empty="No orders yet. Create one to get started."
              loading={loading}
              error={loadError}
              onRetry={() => void refresh()}
              message={message}
            />
          </>}

        <CreateOrderSheet open={createOpen} onOpenChange={setCreateOpen} data={data} onCreated={async (orderId) => { await refresh(orderId); setMessage({ text: "Order created." }); }} />
        <OrderDrawer order={selectedOrder} detail={detail} jobs={selectedOrder ? jobs.get(selectedOrder.id) ?? [] : []} finance={finance} open={Boolean(selectedOrder)} onOpenChange={(open) => !open && setSelectedOrder(null)} onRefresh={refresh} />
        </>
      )}
    </AdminShell>
  );
}

function StatusBadge({ status }: { status: string }) {
  return <Badge className={cn("border", statusTone(status))}>{human(status)}</Badge>;
}

function CreateOrderSheet({ open, onOpenChange, data, onCreated }: { open: boolean; onOpenChange: (open: boolean) => void; data: AdminDashboardData | null; onCreated: (orderId: string) => Promise<void> }) {
  const users = data?.users ?? [];
  const products = data?.products ?? [];
  const [userId, setUserId] = useState("manual");
  const [productId, setProductId] = useState("none");
  const [quantity, setQuantity] = useState("1");
  const [unitPrice, setUnitPrice] = useState("");
  const [status, setStatus] = useState("new");
  const [paymentStatus, setPaymentStatus] = useState("unpaid");
  const [productionStatus, setProductionStatus] = useState("new");
  const [company, setCompany] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [shippingMethod, setShippingMethod] = useState("pickup");
  const [customerNotes, setCustomerNotes] = useState("");
  const [internalNotes, setInternalNotes] = useState("");
  const [couponCode, setCouponCode] = useState("");
  const [couponValidating, setCouponValidating] = useState(false);
  const [couponResult, setCouponResult] = useState<{ id: string; code: string; discount_type: string; discount_value: number; discount_amount: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const selectedUser = users.find((user) => user.id === userId);
  const selectedProduct = products.find((product) => product.id === productId);

  async function validateCoupon() {
    const code = couponCode.trim().toUpperCase();
    if (!code) return;
    const subtotal = Number(quantity || 1) * Number(unitPrice || 0);
    setCouponValidating(true);
    setMessage("");
    try {
      const db = getSupabaseBrowserClient();
      const sessionResult = await db?.auth.getSession();
      const token = sessionResult?.data.session?.access_token;
      const res = await fetch("/api/checkout/validate-coupon", {
        method: "POST",
        headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ code, order_total: subtotal }),
      });
      const data = await res.json();
      if (!res.ok) { setMessage(data.error || "Invalid coupon."); setCouponResult(null); }
      else { setCouponResult({ ...data.coupon, discount_amount: data.discount_amount }); setMessage(`Coupon applied: saves ${money.format(data.discount_amount)}`); }
    } catch { setMessage("Could not validate coupon."); }
    finally { setCouponValidating(false); }
  }

  useEffect(() => {
    if (!open) return;
    setProductId(products[0]?.id || "none");
    setMessage("");
  }, [open, products]);

  useEffect(() => {
    if (!selectedUser) return;
    setCompany(selectedUser.company || "");
    setEmail(selectedUser.email || "");
    setPhone(selectedUser.phone || "");
  }, [selectedUser]);

  useEffect(() => {
    if (!selectedProduct) return;
    setUnitPrice(String(selectedProduct.sale_price || selectedProduct.base_price || 0));
  }, [selectedProduct]);

  async function create() {
    if (productId === "none") {
      setMessage("Select a product before creating the order.");
      return;
    }
    setSaving(true);
    setMessage("Creating order...");
    try {
      const order = await createAdminOrder({ userId: userId === "manual" ? undefined : userId, productId, quantity: Number(quantity || 1), unitPrice: Number(unitPrice || 0), couponCode: couponResult?.code || undefined, status, paymentStatus, productionStatus, company, customerEmail: email, customerPhone: phone, customerNotes, internalNotes, dueAt, shippingMethod });
      await onCreated(order.id);
      onOpenChange(false);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not create order.");
    } finally {
      setSaving(false);
    }
  }

  return <Sheet open={open} onOpenChange={onOpenChange}><SheetContent className="overflow-y-auto sm:max-w-[60rem]"><SheetHeader><SheetTitle>Create order</SheetTitle><SheetDescription>Add the customer, user, product, payment, artwork, production, and shipping starting point for a new order.</SheetDescription></SheetHeader><div className="mt-6 space-y-4"><div className="grid gap-3 sm:grid-cols-3"><FieldSelect label="Customer / user" value={userId} onChange={setUserId} items={[{ value: "manual", label: "Manual customer" }, ...users.map((user) => ({ value: user.id, label: `${user.full_name || user.email || user.id.slice(0, 8)} - ${human(user.role)}` }))]} /><FieldSelect label="Product" value={productId} onChange={setProductId} items={products.map((product) => ({ value: product.id, label: `${product.name} - ${product.sku}` }))} placeholder="Select product" /><div><div className="mb-1.5 text-xs font-medium text-muted-foreground">Quantity</div><Input value={quantity} onChange={(event) => setQuantity(event.target.value)} inputMode="numeric" /></div></div><div className="grid gap-3 sm:grid-cols-3"><div><div className="mb-1.5 text-xs font-medium text-muted-foreground">Unit price</div><Input value={unitPrice} onChange={(event) => setUnitPrice(event.target.value)} inputMode="decimal" /></div><FieldSelect label="Order status" value={status} onChange={setStatus} items={orderStatuses.map((item) => ({ value: item, label: human(item) }))} /><FieldSelect label="Payment status" value={paymentStatus} onChange={setPaymentStatus} items={paymentStatuses.map((item) => ({ value: item, label: human(item) }))} /></div><div className="grid gap-3 sm:grid-cols-3"><FieldSelect label="Production status" value={productionStatus} onChange={setProductionStatus} items={productionStatuses.map((item) => ({ value: item, label: human(item) }))} /><div><div className="mb-1.5 text-xs font-medium text-muted-foreground">Due date</div><DatePicker value={dueAt} onChange={setDueAt} /></div><FieldSelect label="Shipping" value={shippingMethod} onChange={setShippingMethod} items={["pickup", "local_delivery", "ship", "install"].map((item) => ({ value: item, label: human(item) }))} /></div><div className="grid gap-3 sm:grid-cols-3"><div><div className="mb-1.5 text-xs font-medium text-muted-foreground">Company</div><Input value={company} onChange={(event) => setCompany(event.target.value)} /></div><div><div className="mb-1.5 text-xs font-medium text-muted-foreground">Email</div><Input value={email} onChange={(event) => setEmail(event.target.value)} /></div><div><div className="mb-1.5 text-xs font-medium text-muted-foreground">Phone</div><Input value={phone} onChange={(event) => setPhone(event.target.value)} /></div></div><div className="grid gap-3 sm:grid-cols-2"><div><div className="mb-1.5 text-xs font-medium text-muted-foreground">Customer notes</div><Textarea value={customerNotes} onChange={(event) => setCustomerNotes(event.target.value)} /></div><div><div className="mb-1.5 text-xs font-medium text-muted-foreground">Internal notes</div><Textarea value={internalNotes} onChange={(event) => setInternalNotes(event.target.value)} /></div></div><div><div className="mb-1.5 text-xs font-medium text-muted-foreground">Coupon code</div><div className="flex gap-2">{couponResult ? (<div className="flex flex-1 items-center justify-between rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300"><span>{couponResult.code} — saves {money.format(couponResult.discount_amount)}</span><button type="button" onClick={() => { setCouponResult(null); setCouponCode(""); setMessage(""); }} className="ml-2 text-xs underline">Remove</button></div>) : (<><Input value={couponCode} onChange={(e) => setCouponCode(e.target.value.toUpperCase())} onKeyDown={(e) => e.key === "Enter" && validateCoupon()} placeholder="COUPON CODE" className="font-mono uppercase" /><Button type="button" variant="outline" onClick={validateCoupon} disabled={couponValidating || !couponCode.trim()}>{couponValidating ? "..." : "Apply"}</Button></>)}</div></div><div className="rounded-lg border bg-secondary/25 px-3 py-2 text-sm text-muted-foreground">{couponResult ? <>Estimated total: {money.format(Math.max(0, Number(quantity || 1) * Number(unitPrice || 0) - couponResult.discount_amount))} (after {couponResult.discount_type === "percentage" ? `${couponResult.discount_value}% discount` : `$${couponResult.discount_value} discount`}).</> : <>Estimated total: {money.format(Number(quantity || 1) * Number(unitPrice || 0))}.</>} A production job is created automatically for the selected product.</div>{message && <div className="rounded-lg border bg-background/35 p-3 text-sm text-muted-foreground">{message}</div>}<div className="flex gap-2"><Button className="flex-1" onClick={create} disabled={saving}>{saving ? "Creating..." : "Create order"}</Button><Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button></div></div></SheetContent></Sheet>;
}

function OrderDrawer({ order, detail, jobs, finance, open, onOpenChange, onRefresh }: { order: Order | null; detail: OrderDetail | null; jobs: OrderJob[]; finance: boolean; open: boolean; onOpenChange: (open: boolean) => void; onRefresh: (orderId?: string) => Promise<void> }) {
  const [status, setStatus] = useState("new");
  const [paymentStatus, setPaymentStatus] = useState("unpaid");
  const [productionStatus, setProductionStatus] = useState("new");
  const [dueAt, setDueAt] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  // Loaded for this order when the drawer opens (see loadOrderDetail).
  const items = detail?.items ?? [];
  const payments = detail?.payments ?? [];
  const messages = detail?.messages ?? [];
  const artwork = detail?.artwork ?? [];
  const proofs = detail?.proofs ?? [];

  useEffect(() => { setStatus(order?.status || "new"); setPaymentStatus(order?.payment_status || "unpaid"); setProductionStatus(order?.production_status || "new"); setDueAt(order?.due_at ? new Date(order.due_at).toISOString().slice(0, 10) : ""); setNotes(order?.internal_notes || ""); setMessage(""); }, [order]);

  async function saveOrder() {
    if (!order) return;
    setSaving(true);
    setMessage("Saving order...");
    try {
      await updateAdminOrder({ orderId: order.id, status, paymentStatus, productionStatus, internalNotes: notes, dueAt });
      setMessage("Order saved.");
      await onRefresh(order.id);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save order.");
    } finally {
      setSaving(false);
    }
  }

  return <Sheet open={open} onOpenChange={onOpenChange}><SheetContent className="overflow-y-auto sm:max-w-[60rem]"><SheetHeader><SheetTitle>#{order?.order_number || "Order"}</SheetTitle><SheetDescription>{order?.users?.full_name || order?.company || "Guest customer"} - {order?.customer_email}</SheetDescription></SheetHeader>{order && <div className="mt-6 space-y-5"><div className="grid gap-3 sm:grid-cols-3"><FieldSelect label="Order status" value={status} onChange={setStatus} items={orderStatuses.map((item) => ({ value: item, label: human(item) }))} /><FieldSelect label="Payment status" value={paymentStatus} onChange={setPaymentStatus} disabled={!finance} items={paymentStatuses.map((item) => ({ value: item, label: human(item) }))} /><FieldSelect label="Production" value={productionStatus} onChange={setProductionStatus} items={productionStatuses.map((item) => ({ value: item, label: human(item) }))} /></div><div className="grid gap-3 sm:grid-cols-3"><div><div className="mb-1.5 text-xs font-medium text-muted-foreground">Due date</div><DatePicker value={dueAt} onChange={setDueAt} /></div>{finance && <><LinkedMeta label="Total" value={money.format(numberValue(order.total))} subvalue={numberValue(order.discount_amount) > 0 ? `Subtotal ${money.format(numberValue(order.subtotal))} — Discount -${money.format(numberValue(order.discount_amount))}` : "Order total"} /><Button asChild variant="outline" className="h-full min-h-[62px]"><Link href="/admin/payments">Process payment</Link></Button></>}</div><div><div className="mb-1.5 text-xs font-medium text-muted-foreground">Internal notes</div><Textarea value={notes} onChange={(event) => setNotes(event.target.value)} /></div>{message && <div className="rounded-lg border bg-background/35 p-3 text-sm text-muted-foreground">{message}</div>}<Button onClick={saveOrder} disabled={saving}>{saving ? "Saving..." : "Save order"}</Button><div className="grid gap-4 xl:grid-cols-2"><Section title="Products" count={items.length}>{items.map((item) => <Row key={item.id} title={item.products?.name || "Unassigned product"} detail={`${item.products?.category || "Catalog"} - Qty ${item.quantity}`} value={finance ? money.format(numberValue(item.line_total)) : `Qty ${item.quantity}`} />)}</Section>{finance && <Section title="Payments" count={payments.length}>{payments.map((payment) => <Row key={payment.id} title={`${human(payment.provider)} ${human(payment.status)}`} detail={payment.payment_link_url || payment.notes || "Payment record"} value={money.format(numberValue(payment.amount))} />)}</Section>}<Section title="Artwork and proofs" count={artwork.length + proofs.length}>{artwork.map((file) => <Row key={file.id} title={file.filename} detail={human(file.review_status)} value={fileSize(file.file_size_bytes)} />)}{proofs.map((proof) => <Row key={proof.id} title={`Proof v${proof.revision_number || 1}`} detail={human(proof.status)} value={proof.customer_approved_at ? "Approved" : "Open"} />)}</Section><Section title="Production / shipping" count={jobs.length}>{jobs.map((job) => <Row key={job.id} title={job.station || "Production"} detail={human(job.status)} value={job.due_at ? new Date(job.due_at).toLocaleDateString() : "No due"} />)}</Section><Section title="Messages and notes" count={messages.length}>{messages.map((item) => <Row key={item.id} title={item.subject || human(item.channel)} detail={item.body || human(item.direction)} value={human(item.channel)} />)}</Section></div></div>}</SheetContent></Sheet>;
}

function FieldSelect({ label, value, onChange, items, placeholder, disabled }: { label: string; value: string; onChange: (value: string) => void; items: { value: string; label: string }[]; placeholder?: string; disabled?: boolean }) {
  return <div><div className="mb-1.5 text-xs font-medium text-muted-foreground">{label}</div><Select value={value} onValueChange={onChange} disabled={disabled}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{placeholder && <SelectItem value="none">{placeholder}</SelectItem>}{items.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectContent></Select></div>;
}

function LinkedMeta({ label, value, subvalue }: { label: string; value: string; subvalue?: string }) {
  return <div className="rounded-lg border bg-secondary/25 px-3 py-2"><div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</div><div className="mt-1 break-words text-sm font-medium">{value}</div>{subvalue && <div className="mt-1 break-words text-xs text-muted-foreground">{subvalue}</div>}</div>;
}

function Section({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  return <div><div className="mb-2 flex items-center justify-between"><h3 className="text-sm font-semibold">{title}</h3><Badge variant="outline">{count}</Badge></div><div className="space-y-2">{count ? children : <div className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">No records yet.</div>}</div></div>;
}

function Row({ title, detail, value }: { title: string; detail: string; value: string }) {
  return <div className="flex items-center justify-between gap-3 rounded-lg border bg-background/35 p-3"><div className="min-w-0"><div className="truncate text-sm font-medium">{title}</div><div className="truncate text-xs text-muted-foreground">{detail}</div></div><Badge variant="outline">{value}</Badge></div>;
}

function fileSize(value: number | string | null | undefined) {
  const bytes = Number(value || 0);
  if (!bytes) return "Unknown";
  if (bytes > 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
