"use client";

import {
  AlertTriangle, Box, CalendarClock, CreditCard, ExternalLink, FileQuestion, MessageSquare, PenTool, Truck, Upload,
} from "lucide-react";

import { isActiveOrder, orderProgress, orderRef } from "@/lib/customer-dashboard/orders";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ReorderButton } from "@/components/dashboard/customer-reorder";
import {
  CustomerShell,
  DesignPreview,
  EmptyState,
  StatusBadge,
  amount,
  fmtDate,
  fmtDateTime,
  human,
  useCustomerPage,
} from "@/components/dashboard/customer-shell";

const OPEN_PAYMENT = (s: string | null | undefined) => !["paid", "refunded", "canceled", "cancelled", "failed", "partially_refunded"].includes(String(s ?? ""));

export function CustomerDashboard() {
  const { data, bookings, getToken, shellProps } = useCustomerPage("Overview");
  const messages = shellProps.messages;

  const orders = data?.orders ?? [];
  const orderItems = data?.orderItems ?? [];
  const payments = data?.payments ?? [];
  const proofs = data?.proofs ?? [];
  const shipments = data?.shipments ?? [];
  const designDrafts = data?.designDrafts ?? [];

  const activeOrders = orders.filter(isActiveOrder);
  const lastOrder = orders.find((o) => ["active", "done"].includes(orderProgress(o).state));
  const outstanding = payments.filter((p) => OPEN_PAYMENT(p.status) && Number(p.balance_due ?? p.amount ?? 0) > 0);
  const outstandingTotal = outstanding.reduce((s, p) => s + Number(p.balance_due ?? p.amount ?? 0), 0);
  const recentPayments = payments.slice(0, 5);
  const proofQueue = proofs.filter((p) => !p.customer_approved_at && (!p.status || p.status === "proof_sent"));
  const itemOrder = new Map(orderItems.map((i) => [i.id, i.order_id]));
  const unread = messages.filter((m) => !m.read_at && m.direction === "outbound");
  const upcomingBookings = bookings.filter((b) => new Date(b.start_time) >= new Date());
  const activeShipments = shipments.filter((s) => !s.delivered_at && !["delivered", "cancelled"].includes(String(s.status || "")));

  const itemsByOrder = new Map<string, typeof orderItems>();
  for (const i of orderItems) itemsByOrder.set(i.order_id, [...(itemsByOrder.get(i.order_id) ?? []), i]);

  return (
    <CustomerShell {...shellProps}>
      {data && (
        <>
          <section className="mb-5">
            <h1 className="text-[25px] font-semibold tracking-tight">
              Welcome back{data.profile.full_name ? `, ${data.profile.full_name.split(" ")[0]}` : ""}
            </h1>
            <p className="mt-1 text-sm leading-5 text-muted-foreground">Your orders, payments, designs and proofs in one place.</p>
          </section>

          {/* Quick actions */}
          <section className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5" aria-label="Quick actions">
            <QuickAction href="/designer.html" icon={<PenTool className="h-4 w-4" />} label="Start a design" />
            <QuickAction href="/dashboard/customer/artwork" icon={<Upload className="h-4 w-4" />} label="Upload artwork" />
            <QuickAction href="/contact" icon={<FileQuestion className="h-4 w-4" />} label="Get a quote" />
            <QuickAction href="/dashboard/customer/messages" icon={<MessageSquare className="h-4 w-4" />} label="Contact us" />
            {lastOrder ? (
              <div className="col-span-2 sm:col-span-1">
                <ReorderButton
                  orderId={lastOrder.id}
                  orderRef={orderRef(lastOrder)}
                  getToken={getToken}
                  size="default"
                  label={`Reorder ${orderRef(lastOrder)}`}
                  fullWidth
                  className="h-auto w-full justify-start gap-2 py-3 text-sm"
                />
              </div>
            ) : (
              <QuickAction href="/shop" icon={<Box className="h-4 w-4" />} label="Shop products" />
            )}
          </section>

          {/* Needs attention */}
          {(proofQueue.length > 0 || outstanding.length > 0) && (
            <section className="mb-5 space-y-2" aria-label="Needs your attention">
              {proofQueue.length > 0 && (
                <Attention
                  text={`${proofQueue.length} proof${proofQueue.length === 1 ? "" : "s"} waiting for your approval`}
                  href={(() => { const oid = itemOrder.get(proofQueue[0].order_item_id); return oid ? `/dashboard/customer/orders/${oid}` : "/dashboard/customer/artwork"; })()}
                  cta="Review proof"
                />
              )}
              {outstanding.length > 0 && (
                <Attention text={`${amount(outstandingTotal)} due on ${outstanding.length} invoice${outstanding.length === 1 ? "" : "s"}`} href="/dashboard/customer/payments" cta="Pay now" />
              )}
            </section>
          )}

          <section className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Active orders" value={String(activeOrders.length)} hint={`${orders.length} total`} href="/dashboard/customer/orders?status=active" />
            <StatCard label="Balance due" value={amount(outstandingTotal)} hint={`${outstanding.length} open invoice${outstanding.length === 1 ? "" : "s"}`} href="/dashboard/customer/payments" />
            <StatCard label="Saved designs" value={String(designDrafts.length)} hint="In your library" href="/dashboard/customer/designs" />
            <StatCard label="Unread messages" value={String(unread.length)} hint="From the Ctrl+P team" href="/dashboard/customer/messages" />
          </section>

          <section className="grid gap-4 xl:grid-cols-2">
            <Card className="xl:col-span-2">
              <PreviewHeader icon={<Box className="h-4 w-4 text-primary" />} title="Active orders" href="/dashboard/customer/orders" />
              <CardContent className="space-y-2">
                {activeOrders.slice(0, 4).map((order) => {
                  const p = orderProgress(order);
                  const items = itemsByOrder.get(order.id) ?? [];
                  return (
                    <a key={order.id} href={`/dashboard/customer/orders/${order.id}`} className="block rounded-lg border bg-background/35 px-3 py-2.5 text-sm hover:border-primary/30">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-mono font-medium">{orderRef(order)}</span>
                          <span className="ml-2 text-xs text-muted-foreground">
                            {items.slice(0, 2).map((i) => i.products?.name || "Item").join(", ")}{items.length > 2 ? ` +${items.length - 2}` : ""}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <StatusBadge value={order.status} />
                          <span className="font-semibold">{amount(order.total)}</span>
                        </div>
                      </div>
                      <div className="mt-2 flex items-center gap-3">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={p.percent} aria-valuemin={0} aria-valuemax={100} aria-label={`${orderRef(order)} progress`}>
                          <div className="h-full rounded-full bg-primary" style={{ width: `${p.percent}%` }} />
                        </div>
                        <span className="w-28 shrink-0 text-right text-[11px] text-muted-foreground">{p.label}</span>
                      </div>
                    </a>
                  );
                })}
                {!activeOrders.length && <EmptyState text={orders.length ? "No orders in progress right now." : "No orders yet. Start a design or browse the shop."} />}
              </CardContent>
            </Card>

            <Card>
              <PreviewHeader icon={<CreditCard className="h-4 w-4 text-primary" />} title="Recent payments" href="/dashboard/customer/payments" />
              <CardContent className="space-y-2">
                {recentPayments.map((p) => {
                  const open = OPEN_PAYMENT(p.status);
                  return (
                    <div key={p.id} className={cn("flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-sm", open ? "border-amber-500/30 bg-amber-500/5" : "bg-background/35")}>
                      <div className="min-w-0">
                        <div className="truncate font-medium">{p.invoice_number || (open ? "Invoice" : "Payment")}</div>
                        <div className="text-xs text-muted-foreground">
                          {open ? (p.invoice_due_at ? `Due ${fmtDate(p.invoice_due_at)}` : `Issued ${fmtDate(p.created_at)}`) : `Paid ${fmtDate(p.received_at || p.created_at)}`}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="font-semibold">{amount(p.amount)}</span>
                        {open && p.payment_link_url ? (
                          <Button size="sm" className="h-7 text-xs" asChild>
                            <a href={p.payment_link_url} target="_blank" rel="noreferrer">Pay <ExternalLink className="h-3 w-3" /></a>
                          </Button>
                        ) : (
                          <StatusBadge value={p.status} />
                        )}
                      </div>
                    </div>
                  );
                })}
                {!recentPayments.length && <EmptyState text="No payments yet." />}
              </CardContent>
            </Card>

            <Card>
              <PreviewHeader icon={<PenTool className="h-4 w-4 text-primary" />} title="Saved designs" href="/dashboard/customer/designs" />
              <CardContent>
                {designDrafts.length ? (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-2 2xl:grid-cols-4">
                    {designDrafts.slice(0, 4).map((d) => (
                      <a key={d.id} href={`/designer.html?draft=${d.id}`} className="group overflow-hidden rounded-lg border hover:border-primary/40" title="Open in designer">
                        <DesignPreview draft={d} className="aspect-[4/3] w-full" />
                        <div className="truncate px-2 py-1.5 text-xs font-medium group-hover:text-primary">{d.title || "Untitled design"}</div>
                      </a>
                    ))}
                  </div>
                ) : (
                  <EmptyState text="No saved designs yet. Designs you save in the designer appear here." />
                )}
              </CardContent>
            </Card>

            <Card>
              <PreviewHeader icon={<MessageSquare className="h-4 w-4 text-primary" />} title="Recent messages" href="/dashboard/customer/messages" />
              <CardContent className="space-y-2">
                {messages.slice(0, 3).map((msg) => (
                  <div key={msg.id} className={cn("rounded-lg border bg-background/35 p-3 text-sm", !msg.read_at && msg.direction === "outbound" && "border-primary/20 bg-primary/5")}>
                    <div className="truncate font-medium">{msg.subject || (msg.direction === "outbound" ? "From Ctrl+P" : "Your message")}</div>
                    <div className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">{msg.body || "No body."}</div>
                    <div className="mt-1 text-[10px] text-muted-foreground">{fmtDate(msg.created_at)}</div>
                  </div>
                ))}
                {!messages.length && <EmptyState text="No messages yet." />}
              </CardContent>
            </Card>

            <Card>
              <PreviewHeader icon={<Truck className="h-4 w-4 text-primary" />} title="Shipments & appointments" href="/dashboard/customer/shipping" />
              <CardContent className="space-y-2">
                {activeShipments.slice(0, 3).map((s) => (
                  <div key={s.id} className="flex items-center justify-between gap-3 rounded-lg border bg-background/35 px-3 py-2.5 text-sm">
                    <div className="min-w-0">
                      <div className="font-medium">{s.carrier ? human(s.carrier) : "Shipment"}</div>
                      {s.tracking_number && <div className="font-mono text-xs text-muted-foreground">{s.tracking_number}</div>}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <StatusBadge value={s.status || "pending"} />
                      {s.tracking_url && <a href={s.tracking_url} target="_blank" rel="noreferrer" className="text-primary" aria-label="Track package"><ExternalLink className="h-3.5 w-3.5" /></a>}
                    </div>
                  </div>
                ))}
                {upcomingBookings.slice(0, 2).map((b) => (
                  <a key={b.id} href="/dashboard/customer/bookings" className="flex items-center justify-between gap-3 rounded-lg border bg-background/35 px-3 py-2.5 text-sm hover:border-primary/30">
                    <div className="flex min-w-0 items-center gap-2">
                      <CalendarClock className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <div className="min-w-0">
                        <div className="truncate font-medium">{b.title || "Appointment"}</div>
                        <div className="text-xs text-muted-foreground">{fmtDateTime(b.start_time)}</div>
                      </div>
                    </div>
                    <StatusBadge value={b.status || "scheduled"} />
                  </a>
                ))}
                {!activeShipments.length && !upcomingBookings.length && <EmptyState text="Nothing shipping and no upcoming appointments." />}
              </CardContent>
            </Card>
          </section>
        </>
      )}
    </CustomerShell>
  );
}

function QuickAction({ href, icon, label }: { href: string; icon: React.ReactNode; label: string }) {
  return (
    <a href={href} className="flex items-center gap-2 rounded-lg border bg-card px-3 py-3 text-sm font-medium transition-colors hover:border-primary/40 hover:bg-accent/40">
      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-primary/15 text-foreground">{icon}</span>
      {label}
    </a>
  );
}

function Attention({ text, href, cta }: { text: string; href: string; cta: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-sm">
      <span className="flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-amber-600" />{text}</span>
      <Button size="sm" asChild><a href={href}>{cta}</a></Button>
    </div>
  );
}

function StatCard({ label, value, hint, href }: { label: string; value: string; hint: string; href: string }) {
  return (
    <a href={href} className="block">
      <Card className="transition-colors hover:border-primary/30">
        <CardContent className="p-4">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</div>
          <div className="mt-2 text-[22px] font-semibold leading-none">{value}</div>
          <div className="mt-2 text-[11px] text-muted-foreground">{hint}</div>
        </CardContent>
      </Card>
    </a>
  );
}

function PreviewHeader({ icon, title, href }: { icon: React.ReactNode; title: string; href: string }) {
  return (
    <CardHeader className="pb-3">
      <div className="flex items-center justify-between">
        <CardTitle className="flex items-center gap-2 text-base">{icon}{title}</CardTitle>
        <a href={href} className="text-xs text-primary hover:underline">View all →</a>
      </div>
    </CardHeader>
  );
}
