"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronRight, ExternalLink, FileText, Package, Search } from "lucide-react";

import {
  ORDER_DATE_FILTERS,
  ORDER_STATUS_FILTERS,
  filterOrders,
  orderProgress,
  orderRef,
  type OrderDateFilter,
  type OrderStatusFilter,
} from "@/lib/customer-dashboard/orders";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ReorderButton } from "@/components/dashboard/customer-reorder";
import {
  CustomerShell,
  EmptyState,
  PageHeader,
  StatusBadge,
  amount,
  fmtDate,
  useCustomerPage,
} from "@/components/dashboard/customer-shell";

export function CustomerOrders() {
  const { data, getToken, shellProps } = useCustomerPage("Orders");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<OrderStatusFilter>("all");
  const [date, setDate] = useState<OrderDateFilter>("all");

  // Deep links: /dashboard/customer/orders?status=active
  useEffect(() => {
    const s = new URLSearchParams(window.location.search).get("status");
    if (s && ORDER_STATUS_FILTERS.some((f) => f.value === s)) setStatus(s as OrderStatusFilter);
  }, []);

  const orders = data?.orders ?? [];
  const orderItems = data?.orderItems ?? [];
  const payments = data?.payments ?? [];

  const itemsByOrder = useMemo(() => {
    const map = new Map<string, typeof orderItems>();
    for (const item of orderItems) map.set(item.order_id, [...(map.get(item.order_id) ?? []), item]);
    return map;
  }, [orderItems]);

  const visible = useMemo(
    () => filterOrders(orders, {
      status,
      date,
      query,
      extraText: (o) => (itemsByOrder.get(o.id) ?? []).map((i) => `${i.products?.name ?? ""} ${i.products?.category ?? ""}`).join(" "),
    }),
    [orders, status, date, query, itemsByOrder],
  );

  const filtered = status !== "all" || date !== "all" || query.trim() !== "";

  return (
    <CustomerShell {...shellProps} searchQuery={query} onSearchChange={setQuery} searchPlaceholder="Search orders, products, status...">
      {data && (
        <>
          <PageHeader
            title="Orders"
            description="Track production, approve proofs, download invoices, and reorder past jobs."
            actions={<Button variant="outline" asChild><a href="/shop">Start a new order</a></Button>}
          />

          <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative md:hidden">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input className="pl-9" placeholder="Search orders..." value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search orders" />
            </div>
            <Select value={status} onValueChange={(v) => setStatus(v as OrderStatusFilter)}>
              <SelectTrigger className="sm:w-48" aria-label="Filter by status"><SelectValue /></SelectTrigger>
              <SelectContent>
                {ORDER_STATUS_FILTERS.map((f) => <SelectItem key={f.value} value={f.value}>{f.label}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={date} onValueChange={(v) => setDate(v as OrderDateFilter)}>
              <SelectTrigger className="sm:w-44" aria-label="Filter by date"><SelectValue /></SelectTrigger>
              <SelectContent>
                {ORDER_DATE_FILTERS.map((f) => <SelectItem key={f.value} value={f.value}>{f.label}</SelectItem>)}
              </SelectContent>
            </Select>
            <div className="text-xs text-muted-foreground sm:ml-auto">
              {visible.length} of {orders.length} order{orders.length === 1 ? "" : "s"}
              {filtered && (
                <button type="button" className="ml-2 text-primary hover:underline" onClick={() => { setStatus("all"); setDate("all"); setQuery(""); }}>Clear filters</button>
              )}
            </div>
          </div>

          <div className="space-y-3">
            {visible.map((order) => {
              const items = itemsByOrder.get(order.id) ?? [];
              const progress = orderProgress(order);
              const due = payments.find((p) => p.order_id === order.id && p.payment_link_url && !["paid", "refunded", "canceled", "failed"].includes(String(p.status)));
              const href = `/dashboard/customer/orders/${order.id}`;
              const isQuote = progress.state === "quote";
              return (
                <Card key={order.id} className="transition-colors hover:border-primary/30">
                  <CardContent className="p-4">
                    <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                      <a href={href} className="min-w-0 flex-1 group">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-sm font-semibold group-hover:text-primary">{orderRef(order)}</span>
                          <StatusBadge value={order.status} />
                          {order.payment_status && order.payment_status !== "unpaid" && <StatusBadge value={order.payment_status} />}
                        </div>
                        <div className="mt-1 text-xs text-muted-foreground">
                          Placed {fmtDate(order.created_at)}
                          {order.due_at && <> · Est. ready {fmtDate(order.due_at)}</>}
                        </div>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {items.slice(0, 3).map((item) => (
                            <span key={item.id} className="inline-flex items-center gap-1 rounded-md border bg-background/60 px-2 py-0.5 text-xs">
                              <Package className="h-3 w-3 text-muted-foreground" />
                              {item.products?.name || "Item"} <span className="text-muted-foreground">×{item.quantity ?? 1}</span>
                            </span>
                          ))}
                          {items.length > 3 && <span className="text-xs text-muted-foreground">+{items.length - 3} more</span>}
                        </div>
                      </a>
                      <div className="flex shrink-0 items-center gap-3 md:flex-col md:items-end">
                        <div className="text-lg font-semibold">{amount(order.total)}</div>
                        <a href={href} className="inline-flex items-center text-xs text-primary hover:underline md:order-last">
                          Details <ChevronRight className="h-3 w-3" />
                        </a>
                      </div>
                    </div>

                    {progress.state !== "cancelled" && (
                      <div className="mt-3">
                        <div className="mb-1 flex justify-between text-[11px] text-muted-foreground">
                          <span>{progress.label}</span>
                          <span>{progress.percent}%</span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={progress.percent} aria-valuemin={0} aria-valuemax={100} aria-label={`${orderRef(order)} progress`}>
                          <div className={cn("h-full rounded-full", progress.state === "done" ? "bg-emerald-500" : "bg-primary")} style={{ width: `${progress.percent}%` }} />
                        </div>
                      </div>
                    )}

                    <div className="mt-3 flex flex-wrap gap-2 border-t pt-3">
                      {due && (
                        <Button size="sm" asChild>
                          <a href={due.payment_link_url!} target="_blank" rel="noreferrer">Pay {amount(due.balance_due ?? due.amount)} <ExternalLink className="h-3 w-3" /></a>
                        </Button>
                      )}
                      {isQuote ? (
                        <Button size="sm" variant="outline" asChild>
                          <a href={`/api/quotes/${order.id}/document`} target="_blank" rel="noreferrer"><FileText className="h-3.5 w-3.5" />View quote</a>
                        </Button>
                      ) : (
                        <ReorderButton orderId={order.id} orderRef={orderRef(order)} getToken={getToken} />
                      )}
                      <Button size="sm" variant="ghost" asChild><a href={href}>Track order</a></Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
            {!visible.length && (
              <EmptyState text={orders.length ? "No orders match these filters." : "You haven't placed any orders yet. Browse the shop or start a design to get going."} />
            )}
          </div>
        </>
      )}
    </CustomerShell>
  );
}
