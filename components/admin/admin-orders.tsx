"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Ban, CalendarClock, CircleDollarSign, CircleDot, Download, Factory, MapPin, Package, PanelRightOpen, Plus, RefreshCw, Tag, UserRound } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";

import { createAdminOrder, getCurrentAdminProfile, loadAdminDashboardData, updateAdminOrder } from "@/lib/admin/admin-api";
import type { AdminDashboardData, Order } from "@/lib/admin/types";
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
} from "@/components/admin/collection/collection-view";
import { IconTile } from "@/components/admin/collection/kit";
import { dateOnly, exportCsv, isPast, loadOrderExtras, localDay, orderAddress, runEach, withinDays } from "@/components/admin/orders/collection-helpers";
import { AdminShell } from "@/components/admin/shell/admin-shell";
import { StatCards } from "@/components/admin/shell/stat-cards";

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
};

type OrderPatch = { status?: string; paymentStatus?: string; productionStatus?: string; dueAt?: string };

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

export function AdminOrders() {
  const [authState, setAuthState] = useState<"checking" | "allowed" | "denied">("checking");
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [extras, setExtras] = useState<Awaited<ReturnType<typeof loadOrderExtras>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [message, setMessage] = useState<CollectionMessage | null>(null);

  const refresh = useCallback(async (openOrderId?: string) => {
    setLoading(true);
    try {
      const next = await loadAdminDashboardData();
      setData(next);
      setLoadError(null);
      if (openOrderId) setSelectedOrder(next.orders.find((order) => order.id === openOrderId) ?? null);
      setExtras(await loadOrderExtras(next.orders.map((order) => order.id)));
    } catch (error) {
      setLoadError(errorText(error));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    async function boot() {
      const profile = await getCurrentAdminProfile();
      if (!profile && process.env.NEXT_PUBLIC_SUPABASE_URL) {
        setAuthState("denied");
        return;
      }
      setAuthState("allowed");
      await refresh();
    }
    boot();
  }, [refresh]);

  const orders = useMemo(() => data?.orders ?? [], [data]);
  const payments = data?.payments ?? [];
  const artworkFiles = data?.artworkFiles ?? [];
  const proofs = data?.proofs ?? [];

  const rows: OrderRow[] = useMemo(
    () =>
      orders.map((order) => {
        const extra = extras?.orders.get(order.id);
        const ship = extras ? orderAddress(extra, extras.userAddresses, order.user_id) : null;
        return {
          ...order,
          created_at: extra?.created_at ?? null,
          shipping_method: extra?.shipping_method ?? null,
          address: ship?.address ?? null,
          address_source: ship?.source ?? null,
          customer: customerName(order),
        };
      }),
    [orders, extras],
  );

  const patchLocal = (ids: string[], patch: Partial<Order>) =>
    setData((current) => (current ? { ...current, orders: current.orders.map((order) => (ids.includes(order.id) ? { ...order, ...patch } : order)) } : current));

  // One PATCH per order (the API takes one at a time), then reload.
  const updateOrders = async (targets: OrderRow[], patch: OrderPatch, verb: string) => {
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
            internalNotes: order.internal_notes || "",
            dueAt: patch.dueAt ?? dateOnly(order.due_at),
          }),
        { verb, noun: ["order", "orders"], label: orderNo },
      );
    } finally {
      void refresh();
    }
  };

  const openPaymentOrders = orders.filter((order) => ["unpaid", "pending", "partially_paid"].includes(order.payment_status)).length;
  const activeProduction = orders.filter((order) => !["completed", "ready", "delivered"].includes(order.production_status)).length;
  const revenue = payments.filter((payment) => payment.status === "paid").reduce((sum, payment) => sum + numberValue(payment.amount), 0);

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
          <div className="truncate text-xs text-muted-foreground">{order.customer_email || order.customer_phone}</div>
        </div>
      ),
    },
    { id: "status", label: "Status", sort: (order) => orderStatuses.indexOf(order.status), cell: (order) => <StatusBadge status={order.status} /> },
    { id: "payment", label: "Payment", sort: (order) => paymentStatuses.indexOf(order.payment_status), cell: (order) => <StatusBadge status={order.payment_status} /> },
    { id: "production", label: "Production", sort: (order) => productionStatuses.indexOf(order.production_status), cell: (order) => <span className="whitespace-nowrap">{human(order.production_status)}</span> },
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
    { id: "total", label: "Total", sort: (order) => numberValue(order.total), className: "text-right font-semibold tabular-nums", cell: (order) => money.format(numberValue(order.total)) },
    { id: "shipping", label: "Fulfilment", sort: (order) => order.shipping_method, cell: (order) => <span className="whitespace-nowrap text-muted-foreground">{order.shipping_method ? human(order.shipping_method) : "—"}</span> },
    { id: "created", label: "Created", sort: (order) => order.created_at, className: "whitespace-nowrap text-muted-foreground", cell: (order) => shortDate(order.created_at) ?? "—" },
  ];

  const filters: CollectionFilter<OrderRow>[] = [
    ...withPresent([], presentStatuses).sort((a, b) => orderStatuses.indexOf(a) - orderStatuses.indexOf(b)).map((status) => ({ id: `status-${status}`, label: human(status), group: "Status", test: (order: OrderRow) => order.status === status })),
    ...withPresent([], presentPayments).sort((a, b) => paymentStatuses.indexOf(a) - paymentStatuses.indexOf(b)).map((status) => ({ id: `pay-${status}`, label: human(status), group: "Payment", test: (order: OrderRow) => order.payment_status === status })),
    ...withPresent([], presentProduction).sort((a, b) => productionStatuses.indexOf(a) - productionStatuses.indexOf(b)).map((status) => ({ id: `prod-${status}`, label: human(status), group: "Production", test: (order: OrderRow) => order.production_status === status })),
    { id: "overdue", label: "Overdue", icon: AlertTriangle, test: isOverdue },
    { id: "due-week", label: "Due in 7 days", icon: CalendarClock, test: (order) => withinDays(order.due_at, 7) && !DONE_STATUSES.includes(order.status) },
    { id: "no-due", label: "No due date", test: (order) => !order.due_at },
    { id: "discount", label: "Discount applied", icon: Tag, test: (order) => numberValue(order.discount_amount) > 0 || Boolean(order.coupon_id) },
    { id: "guest", label: "No customer account", icon: UserRound, test: (order) => !order.user_id },
    { id: "has-address", label: "Has ship-to address", icon: MapPin, test: (order) => Boolean(order.address) },
  ];

  const statusLanes = (known: string[], present: string[]) => withPresent(known, present).map((status) => ({ id: status, label: <StatusBadge status={status} /> }));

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
    { id: "payment", label: "Payment", lanes: statusLanes(paymentStatuses, presentPayments), lane: (order) => order.payment_status, onMove: (targets, status) => updateOrders(targets, { paymentStatus: status }, `Payment set to ${human(status)} on`) },
  ];

  const dates: CollectionDate<OrderRow>[] = [
    { id: "due", label: "Due date", get: (order) => order.due_at },
    { id: "created", label: "Created", get: (order) => order.created_at },
  ];

  const actions: CollectionAction<OrderRow>[] = [
    { label: "Open", icon: PanelRightOpen, single: true, run: (targets) => setSelectedOrder(targets[0]) },
    { label: "Status", icon: CircleDot, options: orderStatuses.map((status) => ({ value: status, label: human(status) })), pick: (targets, status) => updateOrders(targets, { status }, `Set ${human(status)} on`) },
    { label: "Payment", icon: CircleDollarSign, options: paymentStatuses.map((status) => ({ value: status, label: human(status) })), pick: (targets, status) => updateOrders(targets, { paymentStatus: status }, `Payment set to ${human(status)} on`) },
    { label: "Production", icon: Factory, options: productionStatuses.map((status) => ({ value: status, label: human(status) })), pick: (targets, status) => updateOrders(targets, { productionStatus: status }, `Production set to ${human(status)} on`) },
    { label: "Due date", icon: CalendarClock, when: { submit: "Set due date", mode: "date", onSubmit: (targets, iso) => updateOrders(targets, { dueAt: localDay(iso) }, `Due ${new Date(iso).toLocaleDateString()} on`) } },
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
            ["email", (o) => o.customer_email],
            ["phone", (o) => o.customer_phone],
            ["status", (o) => o.status],
            ["payment_status", (o) => o.payment_status],
            ["production_status", (o) => o.production_status],
            ["subtotal", (o) => o.subtotal],
            ["discount", (o) => o.discount_amount],
            ["total", (o) => o.total],
            ["due_at", (o) => o.due_at],
            ["created_at", (o) => o.created_at],
            ["fulfilment", (o) => o.shipping_method],
            ["ship_to", (o) => o.address],
            ["customer_notes", (o) => o.customer_notes],
            ["internal_notes", (o) => o.internal_notes],
          ],
          ["order", "orders"],
        ),
    },
  ];

  return (
    <AdminShell crumb={["Orders"]}>
      {() => (
        <>
          {authState === "checking" && <Card><CardContent className="p-5 text-sm text-muted-foreground">Checking admin access...</CardContent></Card>}
          {authState === "denied" && <Card className="border-red-500/30"><CardContent className="p-5"><div className="font-semibold text-red-600 dark:text-red-300">Admin access required</div><Button className="mt-4" asChild><a href="/login?redirect=/admin/orders">Go to login</a></Button></CardContent></Card>}
          {authState === "allowed" && <>
            <div className="mb-5 flex flex-col gap-3 md:flex-row md:items-end md:justify-between"><div><h1 className="text-[25px] font-semibold tracking-tight">Orders command center</h1><p className="mt-1 max-w-3xl text-sm leading-5 text-muted-foreground">Bird&apos;s-eye order management across customers, users, products, artwork, payments, production, shipping, messages, and completion.</p></div><div className="flex flex-wrap gap-2"><Button variant="outline" size="icon" aria-label="Refresh orders" title="Refresh" onClick={() => void refresh()} disabled={loading}><RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} /></Button><Button onClick={() => setCreateOpen(true)}><Plus className="h-4 w-4" /> Create order</Button><Button variant="outline" asChild><Link href="/admin/payments">Process payment</Link></Button></div></div>
            <StatCards pageKey="orders" gridClassName="md:grid-cols-2 xl:grid-cols-5" items={[{ label: "Orders", value: String(orders.length), hint: "Most recent orders loaded" }, { label: "Open payment", value: String(openPaymentOrders), hint: "Needs billing follow-up" }, { label: "Production", value: String(activeProduction), hint: "Active operational queue" }, { label: "Revenue", value: money.format(revenue), hint: "Paid records loaded" }, { label: "Artwork", value: String(artworkFiles.length + proofs.length), hint: "Files and proofs" }]} />
            <CollectionView<OrderRow>
              items={rows}
              getId={(order) => order.id}
              title={(order) => `${orderNo(order)} · ${order.customer}`}
              subtitle={(order) => [order.customer_email || order.customer_phone, order.due_at ? `Due ${shortDate(order.due_at)}` : null].filter(Boolean).join(" · ") || "No contact on file"}
              media={() => <IconTile icon={Package} />}
              badge={(order) => (
                <span className="flex flex-wrap items-center gap-1">
                  <StatusBadge status={order.status} />
                  <StatusBadge status={order.payment_status} />
                </span>
              )}
              meta={(order) => (
                <span className="flex items-center gap-2">
                  <span className="font-semibold text-foreground">{money.format(numberValue(order.total))}</span>
                  <span className="text-muted-foreground/80">· {human(order.production_status)}</span>
                </span>
              )}
              columns={columns}
              defaultSort={{ id: "created", dir: "desc" }}
              searchText={(order) => [order.order_number, order.customer, order.company, order.customer_email, order.customer_phone, order.status, order.payment_status, order.production_status, order.address, order.customer_notes, order.internal_notes].filter(Boolean).join(" ")}
              filters={filters}
              boards={boards}
              dates={dates}
              map={{
                getLocation: (order) => (order.address ? { address: order.address, label: `${orderNo(order)} · ${order.customer}${order.address_source === "customer" ? " (customer address)" : ""}` } : null),
                color: (order) => PIN_COLORS[toneOf(order.status)],
              }}
              actions={actions}
              onOpen={(order) => setSelectedOrder(order)}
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
        <OrderDrawer order={selectedOrder} data={data} open={Boolean(selectedOrder)} onOpenChange={(open) => !open && setSelectedOrder(null)} onRefresh={refresh} />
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

function OrderDrawer({ order, data, open, onOpenChange, onRefresh }: { order: Order | null; data: AdminDashboardData | null; open: boolean; onOpenChange: (open: boolean) => void; onRefresh: (orderId?: string) => Promise<void> }) {
  const [status, setStatus] = useState("new");
  const [paymentStatus, setPaymentStatus] = useState("unpaid");
  const [productionStatus, setProductionStatus] = useState("new");
  const [dueAt, setDueAt] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const items = (data?.orderItems ?? []).filter((item) => item.order_id === order?.id);
  const payments = (data?.payments ?? []).filter((payment) => payment.order_id === order?.id);
  const messages = (data?.messages ?? []).filter((item) => item.order_id === order?.id);
  const jobs = (data?.productionJobs ?? []).filter((job) => job.order_id === order?.id);
  const artwork = (data?.artworkFiles ?? []).filter((file) => file.order_id === order?.id || items.some((item) => item.id === file.order_item_id));
  const proofs = (data?.proofs ?? []).filter((proof) => items.some((item) => item.id === proof.order_item_id));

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

  return <Sheet open={open} onOpenChange={onOpenChange}><SheetContent className="overflow-y-auto sm:max-w-[60rem]"><SheetHeader><SheetTitle>#{order?.order_number || "Order"}</SheetTitle><SheetDescription>{order?.users?.full_name || order?.company || "Guest customer"} - {order?.customer_email}</SheetDescription></SheetHeader>{order && <div className="mt-6 space-y-5"><div className="grid gap-3 sm:grid-cols-3"><FieldSelect label="Order status" value={status} onChange={setStatus} items={orderStatuses.map((item) => ({ value: item, label: human(item) }))} /><FieldSelect label="Payment status" value={paymentStatus} onChange={setPaymentStatus} items={paymentStatuses.map((item) => ({ value: item, label: human(item) }))} /><FieldSelect label="Production" value={productionStatus} onChange={setProductionStatus} items={productionStatuses.map((item) => ({ value: item, label: human(item) }))} /></div><div className="grid gap-3 sm:grid-cols-3"><div><div className="mb-1.5 text-xs font-medium text-muted-foreground">Due date</div><DatePicker value={dueAt} onChange={setDueAt} /></div><LinkedMeta label="Total" value={money.format(numberValue(order.total))} subvalue={numberValue(order.discount_amount) > 0 ? `Subtotal ${money.format(numberValue(order.subtotal))} — Discount -${money.format(numberValue(order.discount_amount))}` : "Order total"} /><Button asChild variant="outline" className="h-full min-h-[62px]"><Link href="/admin/payments">Process payment</Link></Button></div><div><div className="mb-1.5 text-xs font-medium text-muted-foreground">Internal notes</div><Textarea value={notes} onChange={(event) => setNotes(event.target.value)} /></div>{message && <div className="rounded-lg border bg-background/35 p-3 text-sm text-muted-foreground">{message}</div>}<Button onClick={saveOrder} disabled={saving}>{saving ? "Saving..." : "Save order"}</Button><div className="grid gap-4 xl:grid-cols-2"><Section title="Products" count={items.length}>{items.map((item) => <Row key={item.id} title={item.products?.name || "Unassigned product"} detail={`${item.products?.category || "Catalog"} - Qty ${item.quantity}`} value={money.format(numberValue(item.line_total))} />)}</Section><Section title="Payments" count={payments.length}>{payments.map((payment) => <Row key={payment.id} title={`${human(payment.provider)} ${human(payment.status)}`} detail={payment.payment_link_url || payment.notes || "Payment record"} value={money.format(numberValue(payment.amount))} />)}</Section><Section title="Artwork and proofs" count={artwork.length + proofs.length}>{artwork.map((file) => <Row key={file.id} title={file.filename} detail={human(file.review_status)} value={fileSize(file.file_size_bytes)} />)}{proofs.map((proof) => <Row key={proof.id} title={`Proof v${proof.revision_number || 1}`} detail={human(proof.status)} value={proof.customer_approved_at ? "Approved" : "Open"} />)}</Section><Section title="Production / shipping" count={jobs.length}>{jobs.map((job) => <Row key={job.id} title={job.station || "Production"} detail={human(job.status)} value={job.due_at ? new Date(job.due_at).toLocaleDateString() : "No due"} />)}</Section><Section title="Messages and notes" count={messages.length}>{messages.map((item) => <Row key={item.id} title={item.subject || human(item.channel)} detail={item.body || human(item.direction)} value={human(item.channel)} />)}</Section></div></div>}</SheetContent></Sheet>;
}

function FieldSelect({ label, value, onChange, items, placeholder }: { label: string; value: string; onChange: (value: string) => void; items: { value: string; label: string }[]; placeholder?: string }) {
  return <div><div className="mb-1.5 text-xs font-medium text-muted-foreground">{label}</div><Select value={value} onValueChange={onChange}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{placeholder && <SelectItem value="none">{placeholder}</SelectItem>}{items.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectContent></Select></div>;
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
