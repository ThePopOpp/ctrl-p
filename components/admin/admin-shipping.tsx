"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Calculator, CalendarClock, CheckCircle2, CircleDot, Download, ExternalLink, MapPin, PackageCheck, PanelRightOpen, Plus, RefreshCw, ScanBarcode, Send, Truck, TriangleAlert } from "lucide-react";

import { getCurrentAdminProfile, loadAdminDashboardData, previewShippingRate, saveAdminShipment } from "@/lib/admin/admin-api";
import type { AdminDashboardData, Order, Shipment } from "@/lib/admin/types";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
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
import { dateOnly, exportCsv, isPast, loadOrderExtras, localDay, orderAddress, runEach } from "@/components/admin/orders/collection-helpers";
import { AdminShell } from "@/components/admin/shell/admin-shell";

const shipmentStatuses = ["label_created", "ready_to_ship", "shipped", "in_transit", "out_for_delivery", "delivered", "exception", "returned"];
const carriers = ["ups", "usps", "other"];
const MOVING = ["shipped", "in_transit", "out_for_delivery"];

type ShipmentRow = Shipment & {
  order: Order | null;
  orderNumber: string;
  customer: string;
  /** Destination: the order's shipping address, else the customer's saved address. */
  address: string | null;
  address_source: "shipping" | "customer" | null;
};

function human(value: string | null | undefined) {
  return String(value || "unknown").replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatDate(value: string | null | undefined) {
  if (!value) return "Not set";
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(new Date(value));
}

function dateInput(value: string | null | undefined) {
  return value ? new Date(value).toISOString().slice(0, 10) : "";
}

function statusTone(status: string | null | undefined) {
  if (["delivered"].includes(status || "")) return "border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
  if (["shipped", "in_transit", "out_for_delivery", "ready_to_ship"].includes(status || "")) return "border-primary/20 bg-primary/15 text-lime-800 dark:text-lime-200";
  if (["exception", "returned"].includes(status || "")) return "border-red-500/20 bg-red-500/10 text-red-700 dark:text-red-300";
  return "border-border bg-secondary text-secondary-foreground";
}

function pinColor(status: string | null | undefined) {
  if (status === "delivered") return "#10b981";
  if (["exception", "returned"].includes(status || "")) return "#ef4444";
  if (MOVING.includes(status || "")) return undefined;
  return "#64748b";
}

const isLate = (shipment: Shipment) => isPast(shipment.estimated_delivery_at) && shipment.status !== "delivered" && shipment.status !== "returned";

export function AdminShipping() {
  const [authState, setAuthState] = useState<"checking" | "allowed" | "denied">("checking");
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [extras, setExtras] = useState<Awaited<ReturnType<typeof loadOrderExtras>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [quoteOpen, setQuoteOpen] = useState(false);
  const [selectedShipment, setSelectedShipment] = useState<Shipment | null>(null);
  const [message, setMessage] = useState<CollectionMessage | null>(null);

  const refresh = useCallback(async (openShipmentId?: string) => {
    setLoading(true);
    try {
      const next = await loadAdminDashboardData();
      setData(next);
      setLoadError(null);
      if (openShipmentId) setSelectedShipment(next.shipments.find((shipment) => shipment.id === openShipmentId) ?? null);
      setExtras(await loadOrderExtras(next.shipments.map((shipment) => shipment.order_id)));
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
  const shipments = useMemo(() => data?.shipments ?? [], [data]);
  const payments = data?.payments ?? [];
  const products = data?.products ?? [];
  const artworkFiles = data?.artworkFiles ?? [];
  const proofs = data?.proofs ?? [];
  const productionJobs = data?.productionJobs ?? [];

  const rows: ShipmentRow[] = useMemo(
    () =>
      shipments.map((shipment) => {
        const order = orders.find((item) => item.id === shipment.order_id) ?? null;
        const extra = extras?.orders.get(shipment.order_id);
        const ship = extras ? orderAddress(extra, extras.userAddresses, order?.user_id) : null;
        return {
          ...shipment,
          order,
          orderNumber: `#${order?.order_number || extra?.order_number || shipment.order_id.slice(0, 8)}`,
          customer: order?.users?.full_name || order?.company || order?.customer_email || extra?.company || extra?.customer_email || "Customer not linked",
          address: ship?.address ?? null,
          address_source: ship?.source ?? null,
        };
      }),
    [shipments, orders, extras],
  );

  const readyOrders = orders.filter((order) => ["ready", "completed"].includes(order.production_status) || ["ready_to_ship", "ready_for_pickup"].includes(order.status));

  const patchLocal = (ids: string[], patch: Partial<Shipment>) =>
    setData((current) => (current ? { ...current, shipments: current.shipments.map((shipment) => (ids.includes(shipment.id) ? { ...shipment, ...patch } : shipment)) } : current));

  // The shipping API saves the whole record, so send every field back unchanged except the patch.
  const saveShipments = async (targets: ShipmentRow[], patch: { status?: string; carrier?: string; estimated_delivery_at?: string }, verb: string, notify?: { email: boolean }) => {
    patchLocal(targets.map((shipment) => shipment.id), patch);
    const today = localDay(new Date().toISOString());
    try {
      return await runEach(
        targets,
        (shipment) => {
          const status = patch.status ?? shipment.status ?? "label_created";
          const carrierChanged = Boolean(patch.carrier && patch.carrier !== shipment.carrier);
          return saveAdminShipment({
            shipmentId: shipment.id,
            orderId: shipment.order_id,
            carrier: patch.carrier ?? shipment.carrier ?? "other",
            trackingNumber: shipment.tracking_number ?? "",
            // A new carrier gets its own tracking link.
            trackingUrl: carrierChanged ? "" : shipment.tracking_url ?? "",
            status,
            shippedAt: dateOnly(shipment.shipped_at) || (MOVING.includes(status) || status === "delivered" ? today : ""),
            estimatedDeliveryAt: dateOnly(patch.estimated_delivery_at ?? shipment.estimated_delivery_at),
            deliveredAt: dateOnly(shipment.delivered_at),
            notifyEmail: Boolean(notify?.email),
            notifySms: false,
          });
        },
        { verb, noun: ["shipment", "shipments"], label: (shipment) => shipment.tracking_number || shipment.orderNumber },
      );
    } finally {
      void refresh();
    }
  };

  const presentStatuses = [...new Set(shipments.map((shipment) => shipment.status || "unknown"))];
  const presentCarriers = [...new Set(shipments.map((shipment) => shipment.carrier || "other"))];

  const columns: CollectionColumn<ShipmentRow>[] = [
    {
      id: "tracking",
      label: "Tracking",
      sort: (shipment) => shipment.tracking_number,
      cell: (shipment) => (
        <div>
          <div className="font-mono text-xs">{shipment.tracking_number || "No tracking"}</div>
          <div className="text-xs text-muted-foreground">{shipment.tracking_url ? "Tracking link ready" : "No link"}</div>
        </div>
      ),
    },
    {
      id: "order",
      label: "Order / customer",
      sort: (shipment) => shipment.customer.toLowerCase(),
      className: "min-w-[12rem]",
      cell: (shipment) => (
        <div className="min-w-0">
          <div className="font-mono text-xs">{shipment.orderNumber}</div>
          <div className="truncate text-xs text-muted-foreground">{shipment.customer}</div>
        </div>
      ),
    },
    { id: "carrier", label: "Carrier", sort: (shipment) => shipment.carrier, cell: (shipment) => human(shipment.carrier) },
    { id: "status", label: "Status", sort: (shipment) => shipmentStatuses.indexOf(shipment.status || ""), cell: (shipment) => <StatusBadge status={shipment.status} /> },
    {
      id: "eta",
      label: "ETA",
      sort: (shipment) => shipment.estimated_delivery_at,
      className: "whitespace-nowrap",
      cell: (shipment) => <span className={cn(isLate(shipment) && "font-medium text-red-600 dark:text-red-300")}>{formatDate(shipment.estimated_delivery_at)}{isLate(shipment) && " (late)"}</span>,
    },
    { id: "shipped", label: "Shipped", sort: (shipment) => shipment.shipped_at, className: "whitespace-nowrap", cell: (shipment) => formatDate(shipment.shipped_at) },
    { id: "delivered", label: "Delivered", sort: (shipment) => shipment.delivered_at, className: "whitespace-nowrap text-muted-foreground", cell: (shipment) => (shipment.delivered_at ? formatDate(shipment.delivered_at) : "—") },
    { id: "destination", label: "Destination", sort: (shipment) => shipment.address, cell: (shipment) => <span className="line-clamp-1 text-xs text-muted-foreground">{shipment.address || "—"}</span> },
  ];

  const filters: CollectionFilter<ShipmentRow>[] = [
    ...presentStatuses.sort((a, b) => shipmentStatuses.indexOf(a) - shipmentStatuses.indexOf(b)).map((status) => ({ id: `status-${status}`, label: human(status), group: "Status", test: (shipment: ShipmentRow) => (shipment.status || "unknown") === status })),
    ...presentCarriers.map((carrier) => ({ id: `carrier-${carrier}`, label: human(carrier), group: "Carrier", test: (shipment: ShipmentRow) => (shipment.carrier || "other") === carrier })),
    { id: "late", label: "Past ETA", icon: AlertTriangle, test: isLate },
    { id: "exception", label: "Exception / returned", icon: TriangleAlert, test: (shipment) => ["exception", "returned"].includes(shipment.status || "") },
    { id: "no-tracking", label: "Missing tracking", test: (shipment) => !shipment.tracking_number },
    { id: "has-destination", label: "Has destination", icon: MapPin, test: (shipment) => Boolean(shipment.address) },
    { id: "moving", label: "On the way", icon: Truck, test: (shipment) => MOVING.includes(shipment.status || "") },
  ];

  const stats: CollectionStat<ShipmentRow>[] = [
    { id: "ready", label: "Ready to ship", icon: PackageCheck, value: () => readyOrders.length, hint: () => "Orders ready, not all tracked yet" },
    { id: "moving", label: "On the way", icon: Truck, filter: "moving", value: (shown) => shown.filter((s) => MOVING.includes(s.status || "")).length, hint: (_shown, all) => `${all.length} shipments in all` },
    { id: "delivered", label: "Delivered", icon: CheckCircle2, tone: "good", filter: "status-delivered", value: (shown) => shown.filter((s) => s.status === "delivered").length },
    { id: "late", label: "Past ETA", icon: AlertTriangle, tone: "warn", filter: "late", value: (shown) => shown.filter(isLate).length, hint: () => "Not delivered by the estimate" },
    { id: "exceptions", label: "Exceptions", icon: TriangleAlert, tone: "bad", filter: "exception", value: (shown) => shown.filter((s) => ["exception", "returned"].includes(s.status || "")).length, hint: () => "Needs follow-up" },
    { id: "no-tracking", label: "Missing tracking", icon: ScanBarcode, filter: "no-tracking", value: (shown) => shown.filter((s) => !s.tracking_number).length },
  ];

  const boards: CollectionBoard<ShipmentRow>[] = [
    {
      id: "status",
      label: "Status",
      lanes: [...shipmentStatuses, ...presentStatuses.filter((status) => !shipmentStatuses.includes(status))].map((status) => ({ id: status, label: <StatusBadge status={status} />, droppable: shipmentStatuses.includes(status) })),
      lane: (shipment) => shipment.status || "unknown",
      onMove: (targets, status) => saveShipments(targets, { status }, `Moved to ${human(status)}:`),
    },
    {
      id: "carrier",
      label: "Carrier",
      lanes: [...carriers, ...presentCarriers.filter((carrier) => !carriers.includes(carrier))].map((carrier) => ({ id: carrier, label: human(carrier), droppable: carriers.includes(carrier) })),
      lane: (shipment) => shipment.carrier || "other",
      onMove: (targets, carrier) => saveShipments(targets, { carrier }, `Carrier set to ${human(carrier)} on`),
    },
  ];

  const dates: CollectionDate<ShipmentRow>[] = [
    { id: "shipped", label: "Ship date", get: (shipment) => shipment.shipped_at },
    { id: "eta", label: "Estimated delivery", get: (shipment) => shipment.estimated_delivery_at },
    { id: "delivered", label: "Delivered", get: (shipment) => shipment.delivered_at },
    { id: "created", label: "Created", get: (shipment) => shipment.created_at },
  ];

  const actions: CollectionAction<ShipmentRow>[] = [
    { label: "Open", icon: PanelRightOpen, single: true, run: (targets) => setSelectedShipment(targets[0]) },
    {
      label: "Track",
      icon: ExternalLink,
      single: true,
      disabled: (targets) => (targets[0] && !targets[0].tracking_url ? "No tracking link yet" : null),
      run: (targets) => {
        if (targets[0]?.tracking_url) window.open(targets[0].tracking_url, "_blank", "noopener,noreferrer");
      },
    },
    { label: "Status", icon: CircleDot, options: shipmentStatuses.map((status) => ({ value: status, label: human(status) })), pick: (targets, status) => saveShipments(targets, { status }, `Moved to ${human(status)}:`) },
    { label: "Carrier", icon: Truck, options: carriers.map((carrier) => ({ value: carrier, label: human(carrier) })), pick: (targets, carrier) => saveShipments(targets, { carrier }, `Carrier set to ${human(carrier)} on`) },
    {
      label: "ETA",
      icon: CalendarClock,
      more: true,
      show: (targets) => targets.some((s) => s.status !== "delivered" && s.status !== "returned"),
      when: { submit: "Set ETA", mode: "date", onSubmit: (targets, iso) => saveShipments(targets.filter((s) => s.status !== "delivered" && s.status !== "returned"), { estimated_delivery_at: localDay(iso) }, "Set the ETA on") },
    },
    {
      label: "Email tracking",
      icon: Send,
      more: true,
      disabled: (targets) => (targets.some((s) => s.tracking_number) ? false : "Add a tracking number first."),
      confirm: {
        title: (targets) => `Email tracking for ${targets.filter((s) => s.tracking_number).length === 1 ? "1 shipment" : `${targets.filter((s) => s.tracking_number).length} shipments`}?`,
        description: "Each customer on the order gets the carrier and tracking link by email. Shipments without a tracking number are skipped.",
        confirmLabel: "Send",
      },
      run: (targets) => saveShipments(targets.filter((s) => s.tracking_number), {}, "Emailed tracking for", { email: true }),
    },
    {
      label: "Export CSV",
      icon: Download,
      more: true,
      run: (targets) =>
        exportCsv(
          "shipments",
          targets,
          [
            ["order_number", (s) => s.orderNumber],
            ["customer", (s) => s.customer],
            ["carrier", (s) => s.carrier],
            ["tracking_number", (s) => s.tracking_number],
            ["tracking_url", (s) => s.tracking_url],
            ["status", (s) => s.status],
            ["shipped_at", (s) => s.shipped_at],
            ["estimated_delivery_at", (s) => s.estimated_delivery_at],
            ["delivered_at", (s) => s.delivered_at],
            ["destination", (s) => s.address],
            ["created_at", (s) => s.created_at],
          ],
          ["shipment", "shipments"],
        ),
    },
  ];

  return (
    <AdminShell crumb={["Shipping"]}>
      {() => (
        <>
          {authState === "checking" && <Card><CardContent className="p-5 text-sm text-muted-foreground">Checking admin access...</CardContent></Card>}
          {authState === "denied" && <Card className="border-red-500/30"><CardContent className="p-5"><div className="font-semibold text-red-600 dark:text-red-300">Admin access required</div><Button className="mt-4" asChild><a href="/login?redirect=/admin/shipments">Go to login</a></Button></CardContent></Card>}
          {authState === "allowed" && <>
            <div className="mb-5 flex flex-col gap-3 md:flex-row md:items-end md:justify-between"><div><h1 className="text-[25px] font-semibold tracking-tight">Shipping command center</h1><p className="mt-1 max-w-3xl text-sm leading-5 text-muted-foreground">Create USPS and UPS shipping records, quote rates, add tracking, and notify customers while keeping orders, payments, products, artwork, proofs, and production connected.</p></div><div className="flex gap-2"><Button variant="outline" size="icon" aria-label="Refresh shipments" title="Refresh" onClick={() => void refresh()} disabled={loading}><RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} /></Button><Button onClick={() => setCreateOpen(true)}><Plus className="h-4 w-4" /> Add tracking</Button><Button variant="outline" onClick={() => setQuoteOpen(true)}><Calculator className="h-4 w-4" /> Shipping quote</Button></div></div>
            <div className="mb-4">
              <CollectionView<ShipmentRow>
                items={rows}
                getId={(shipment) => shipment.id}
                title={(shipment) => `${shipment.orderNumber} · ${shipment.customer}`}
                subtitle={(shipment) => `${human(shipment.carrier)} · ${shipment.tracking_number || "No tracking"}`}
                media={() => <IconTile icon={Truck} />}
                badge={(shipment) => <StatusBadge status={shipment.status} />}
                meta={(shipment) => (shipment.status === "delivered" ? `Delivered ${formatDate(shipment.delivered_at)}` : `ETA ${formatDate(shipment.estimated_delivery_at)}`)}
                columns={columns}
                sorts={[{ id: "created", label: "Created", get: (shipment) => shipment.created_at }]}
                defaultSort={{ id: "created", dir: "desc" }}
                searchText={(shipment) => [shipment.carrier, shipment.tracking_number, shipment.status, shipment.orderNumber, shipment.customer, shipment.order?.customer_email, shipment.order?.company, shipment.address].filter(Boolean).join(" ")}
                filters={filters}
                stats={stats}
                boards={boards}
                dates={dates}
                map={{
                  getLocation: (shipment) => (shipment.address ? { address: shipment.address, label: `${shipment.orderNumber} · ${human(shipment.status)}${shipment.address_source === "customer" ? " (customer address)" : ""}` } : null),
                  color: (shipment) => pinColor(shipment.status),
                }}
                actions={actions}
                onOpen={(shipment) => setSelectedShipment(shipment)}
                storageKey="admin-shipping"
                defaultView="table"
                noun={["shipment", "shipments"]}
                empty="No shipments yet. Add tracking to an order to get started."
                loading={loading}
                error={loadError}
                onRetry={() => void refresh()}
                message={message}
              />
            </div>
            <section className="grid gap-4 md:grid-cols-2">
              <Card><CardHeader className="pb-3"><CardTitle className="text-base">Connected operations</CardTitle></CardHeader><CardContent className="space-y-2"><MiniRow title="Products" detail="Shipping uses product weight and dimensions next" value={String(products.length)} /><MiniRow title="Artwork/proofs" detail="Proofed orders move to shipping" value={String(artworkFiles.length + proofs.length)} /><MiniRow title="Production" detail="Ready jobs become shipment candidates" value={String(productionJobs.length)} /><MiniRow title="Payments" detail="Paid orders are safest to ship" value={String(payments.length)} /></CardContent></Card>
              <Card><CardHeader className="pb-3"><CardTitle className="text-base">Carrier setup</CardTitle><CardDescription>Use env vars for live prices</CardDescription></CardHeader><CardContent className="space-y-2"><MiniRow title="UPS" detail="UPS_CLIENT_ID, UPS_CLIENT_SECRET, UPS_ACCOUNT_NUMBER" value="Ready" /><MiniRow title="USPS" detail="USPS_CLIENT_ID, USPS_CLIENT_SECRET" value="Ready" /></CardContent></Card>
            </section>
          </>}

        <ShipmentSheet open={createOpen || Boolean(selectedShipment)} onOpenChange={(open) => { if (!open) { setCreateOpen(false); setSelectedShipment(null); } }} shipment={selectedShipment} data={data} onSaved={async (id) => { await refresh(id); setMessage({ text: "Tracking saved." }); }} />
        <RateSheet open={quoteOpen} onOpenChange={setQuoteOpen} />
        </>
      )}
    </AdminShell>
  );
}

function StatusBadge({ status }: { status: string | null | undefined }) {
  return <Badge className={cn("border", statusTone(status))}>{human(status)}</Badge>;
}

function ShipmentSheet({ open, onOpenChange, shipment, data, onSaved }: { open: boolean; onOpenChange: (open: boolean) => void; shipment: Shipment | null; data: AdminDashboardData | null; onSaved: (id?: string) => Promise<void> }) {
  const orders = data?.orders ?? [];
  const [orderId, setOrderId] = useState("none");
  const [carrier, setCarrier] = useState("ups");
  const [trackingNumber, setTrackingNumber] = useState("");
  const [trackingUrl, setTrackingUrl] = useState("");
  const [status, setStatus] = useState("label_created");
  const [shippedAt, setShippedAt] = useState("");
  const [eta, setEta] = useState("");
  const [deliveredAt, setDeliveredAt] = useState("");
  const [notifyEmail, setNotifyEmail] = useState(true);
  const [notifySms, setNotifySms] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!open) return;
    setOrderId(shipment?.order_id || orders[0]?.id || "none");
    setCarrier(shipment?.carrier || "ups");
    setTrackingNumber(shipment?.tracking_number || "");
    setTrackingUrl(shipment?.tracking_url || "");
    setStatus(shipment?.status || "label_created");
    setShippedAt(dateInput(shipment?.shipped_at));
    setEta(dateInput(shipment?.estimated_delivery_at));
    setDeliveredAt(dateInput(shipment?.delivered_at));
    setMessage("");
  }, [open, orders, shipment]);

  const selectedOrder = orders.find((order) => order.id === orderId);

  async function save() {
    if (orderId === "none") {
      setMessage("Select an order before saving tracking.");
      return;
    }
    setSaving(true);
    setMessage("Saving shipment...");
    try {
      const next = await saveAdminShipment({ shipmentId: shipment?.id, orderId, carrier, trackingNumber, trackingUrl, status, shippedAt, estimatedDeliveryAt: eta, deliveredAt, notifyEmail, notifySms });
      await onSaved(next.id);
      onOpenChange(false);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save shipment.");
    } finally {
      setSaving(false);
    }
  }

  return <Sheet open={open} onOpenChange={onOpenChange}><SheetContent className="overflow-y-auto sm:max-w-[60rem]"><SheetHeader><SheetTitle>{shipment ? "Update tracking" : "Add tracking"}</SheetTitle><SheetDescription>Connect tracking to the customer, order, products, payments, production, artwork, and messages.</SheetDescription></SheetHeader><div className="mt-6 space-y-4"><div className="grid gap-3 sm:grid-cols-3"><FieldSelect label="Order" value={orderId} onChange={setOrderId} items={orders.map((order) => ({ value: order.id, label: `#${order.order_number || order.id.slice(0, 8)} - ${order.users?.full_name || order.customer_email || "Customer"}` }))} placeholder="Select order" /><FieldSelect label="Carrier" value={carrier} onChange={setCarrier} items={carriers.map((item) => ({ value: item, label: human(item) }))} /><FieldSelect label="Status" value={status} onChange={setStatus} items={shipmentStatuses.map((item) => ({ value: item, label: human(item) }))} /></div><div className="grid gap-3 sm:grid-cols-2"><div><div className="mb-1.5 text-xs font-medium text-muted-foreground">Tracking number</div><Input value={trackingNumber} onChange={(event) => setTrackingNumber(event.target.value)} /></div><div><div className="mb-1.5 text-xs font-medium text-muted-foreground">Tracking URL</div><Input value={trackingUrl} onChange={(event) => setTrackingUrl(event.target.value)} placeholder="Auto-created for UPS/USPS if blank" /></div></div><div className="grid gap-3 sm:grid-cols-3"><div><div className="mb-1.5 text-xs font-medium text-muted-foreground">Shipped date</div><DatePicker value={shippedAt} onChange={setShippedAt} /></div><div><div className="mb-1.5 text-xs font-medium text-muted-foreground">Estimated delivery</div><DatePicker value={eta} onChange={setEta} /></div><div><div className="mb-1.5 text-xs font-medium text-muted-foreground">Delivered date</div><DatePicker value={deliveredAt} onChange={setDeliveredAt} /></div></div><div className="grid gap-3 sm:grid-cols-2"><LinkedMeta label="Customer" value={selectedOrder?.users?.full_name || selectedOrder?.company || selectedOrder?.customer_email || "Not selected"} subvalue={selectedOrder?.customer_phone || selectedOrder?.customer_email || undefined} /><LinkedMeta label="Payment / production" value={selectedOrder ? `${human(selectedOrder.payment_status)} / ${human(selectedOrder.production_status)}` : "Not selected"} subvalue="Shipping update syncs order status" /></div><div className="flex flex-wrap gap-2"><Button type="button" variant={notifyEmail ? "default" : "outline"} onClick={() => setNotifyEmail(!notifyEmail)}><Send className="h-4 w-4" /> Email tracking</Button><Button type="button" variant={notifySms ? "default" : "outline"} onClick={() => setNotifySms(!notifySms)}><Send className="h-4 w-4" /> SMS tracking</Button></div>{message && <div className="rounded-lg border bg-background/35 p-3 text-sm text-muted-foreground">{message}</div>}<div className="flex gap-2"><Button className="flex-1" onClick={save} disabled={saving}>{saving ? "Saving..." : "Save tracking"}</Button><Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button></div></div></SheetContent></Sheet>;
}

function RateSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [carrier, setCarrier] = useState("ups");
  const [service, setService] = useState("Ground");
  const [weight, setWeight] = useState("2");
  const [length, setLength] = useState("12");
  const [width, setWidth] = useState("9");
  const [height, setHeight] = useState("3");
  const [fromZip, setFromZip] = useState("85226");
  const [toZip, setToZip] = useState("");
  const [quote, setQuote] = useState("");
  const [loading, setLoading] = useState(false);

  async function quoteRate() {
    setLoading(true);
    setQuote("Quoting shipping...");
    try {
      const result = await previewShippingRate({ carrier, service, weightLbs: Number(weight), lengthIn: Number(length), widthIn: Number(width), heightIn: Number(height), postalCodeFrom: fromZip, postalCodeTo: toZip });
      setQuote(`${result.rate.carrier.toUpperCase()} ${result.rate.service}: $${result.rate.amount.toFixed(2)} ${result.rate.currency}, about ${result.rate.estimatedDays} days. ${result.rate.note}`);
    } catch (error) {
      setQuote(error instanceof Error ? error.message : "Could not quote shipping.");
    } finally {
      setLoading(false);
    }
  }

  return <Sheet open={open} onOpenChange={onOpenChange}><SheetContent className="overflow-y-auto sm:max-w-[60rem]"><SheetHeader><SheetTitle>Shipping quote</SheetTitle><SheetDescription>Estimate UPS or USPS pricing. Add carrier API credentials for live rates in the next integration step.</SheetDescription></SheetHeader><div className="mt-6 space-y-4"><div className="grid gap-3 sm:grid-cols-2"><FieldSelect label="Carrier" value={carrier} onChange={setCarrier} items={["ups", "usps"].map((item) => ({ value: item, label: human(item) }))} /><div><div className="mb-1.5 text-xs font-medium text-muted-foreground">Service</div><Input value={service} onChange={(event) => setService(event.target.value)} /></div></div><div className="grid gap-3 sm:grid-cols-4"><div><div className="mb-1.5 text-xs font-medium text-muted-foreground">Weight lbs</div><Input value={weight} onChange={(event) => setWeight(event.target.value)} /></div><div><div className="mb-1.5 text-xs font-medium text-muted-foreground">Length</div><Input value={length} onChange={(event) => setLength(event.target.value)} /></div><div><div className="mb-1.5 text-xs font-medium text-muted-foreground">Width</div><Input value={width} onChange={(event) => setWidth(event.target.value)} /></div><div><div className="mb-1.5 text-xs font-medium text-muted-foreground">Height</div><Input value={height} onChange={(event) => setHeight(event.target.value)} /></div></div><div className="grid gap-3 sm:grid-cols-2"><div><div className="mb-1.5 text-xs font-medium text-muted-foreground">From ZIP</div><Input value={fromZip} onChange={(event) => setFromZip(event.target.value)} /></div><div><div className="mb-1.5 text-xs font-medium text-muted-foreground">To ZIP</div><Input value={toZip} onChange={(event) => setToZip(event.target.value)} /></div></div>{quote && <div className="rounded-lg border bg-background/35 p-3 text-sm text-muted-foreground">{quote}</div>}<div className="flex gap-2"><Button onClick={quoteRate} disabled={loading}><Calculator className="h-4 w-4" /> {loading ? "Quoting..." : "Quote shipping"}</Button><Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button></div></div></SheetContent></Sheet>;
}

function MiniRow({ title, detail, value }: { title: string; detail: string; value: string }) {
  return <div className="flex items-center justify-between gap-3 rounded-lg border bg-background/35 p-3"><div className="min-w-0"><div className="truncate text-sm font-medium">{title}</div><div className="truncate text-xs text-muted-foreground">{detail}</div></div><Badge variant="outline">{value}</Badge></div>;
}

function FieldSelect({ label, value, onChange, items, placeholder }: { label: string; value: string; onChange: (value: string) => void; items: { value: string; label: string }[]; placeholder?: string }) {
  return <div><div className="mb-1.5 text-xs font-medium text-muted-foreground">{label}</div><Select value={value} onValueChange={onChange}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{placeholder && <SelectItem value="none">{placeholder}</SelectItem>}{items.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectContent></Select></div>;
}

function LinkedMeta({ label, value, subvalue }: { label: string; value: string; subvalue?: string }) {
  return <div className="rounded-lg border bg-secondary/25 px-3 py-2"><div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</div><div className="mt-1 break-words text-sm font-medium">{value}</div>{subvalue && <div className="mt-1 break-words text-xs text-muted-foreground">{subvalue}</div>}</div>;
}
