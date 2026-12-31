"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Box, CreditCard, FileCheck2, MessageSquare, PenTool, RefreshCw, Truck, Upload, Undo2, type LucideIcon,
} from "lucide-react";

import { buildActivityTimeline, groupByDay, type ActivityKind, type ActivitySources } from "@/lib/customer-dashboard/activity";
import { cn } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import {
  CustomerShell,
  EmptyState,
  PageHeader,
  customerFetch,
  useCustomerPage,
} from "@/components/dashboard/customer-shell";

const KIND_META: Record<ActivityKind, { label: string; icon: LucideIcon }> = {
  order: { label: "Orders", icon: Box },
  status: { label: "Order updates", icon: RefreshCw },
  payment: { label: "Payments", icon: CreditCard },
  refund: { label: "Refunds", icon: Undo2 },
  proof: { label: "Proofs", icon: FileCheck2 },
  message: { label: "Messages", icon: MessageSquare },
  design: { label: "Designs", icon: PenTool },
  artwork: { label: "Artwork", icon: Upload },
  shipment: { label: "Shipping", icon: Truck },
};

const FILTERS: { value: "all" | ActivityKind[]; label: string }[] = [
  { value: "all", label: "Everything" },
  { value: ["order", "status", "shipment"], label: "Orders" },
  { value: ["payment", "refund"], label: "Payments" },
  { value: ["proof", "artwork", "design"], label: "Designs & proofs" },
  { value: ["message"], label: "Messages" },
];

const dayFmt = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
const timeFmt = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });

export function CustomerHistory() {
  const { data, getToken, shellProps } = useCustomerPage("History");
  const [extra, setExtra] = useState<Pick<ActivitySources, "statusHistory" | "refunds"> | null>(null);
  const [extraFailed, setExtraFailed] = useState(false);
  const [filter, setFilter] = useState(0);

  useEffect(() => {
    if (!data) return;
    customerFetch<Pick<ActivitySources, "statusHistory" | "refunds">>(getToken, "/api/dashboard/customer/activity")
      .then(setExtra)
      .catch(() => setExtraFailed(true));
  }, [data, getToken]);

  const events = useMemo(() => {
    if (!data) return [];
    return buildActivityTimeline({
      orders: data.orders,
      orderItems: data.orderItems,
      payments: data.payments,
      proofs: data.proofs as ActivitySources["proofs"],
      messages: shellProps.messages,
      designDrafts: data.designDrafts,
      artworkFiles: data.artworkFiles,
      shipments: data.shipments,
      statusHistory: extra?.statusHistory ?? [],
      refunds: extra?.refunds ?? [],
    }, 500);
  }, [data, extra, shellProps.messages]);

  const active = FILTERS[filter].value;
  const visible = active === "all" ? events : events.filter((e) => active.includes(e.kind));
  const days = groupByDay(visible);

  return (
    <CustomerShell {...shellProps}>
      {data && (
        <>
          <PageHeader title="History" description="Everything that's happened on your account: orders, payments, proofs, designs and messages." />

          <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Filter history">
            {FILTERS.map((f, i) => (
              <button
                key={f.label}
                type="button"
                role="tab"
                aria-selected={filter === i}
                onClick={() => setFilter(i)}
                className={cn(
                  "h-8 rounded-full border px-3 text-xs transition-colors",
                  filter === i ? "border-primary bg-primary/15 font-medium text-foreground" : "text-muted-foreground hover:bg-accent",
                )}
              >
                {f.label}
              </button>
            ))}
          </div>

          {extraFailed && <p className="mb-3 text-xs text-muted-foreground">Order status updates couldn&apos;t be loaded; showing everything else.</p>}

          {days.length ? (
            <div className="space-y-5">
              {days.map(({ day, events: dayEvents }) => (
                <section key={day}>
                  <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{dayFmt.format(new Date(dayEvents[0].at))}</h2>
                  <Card>
                    <CardContent className="divide-y p-0">
                      {dayEvents.map((e) => {
                        const meta = KIND_META[e.kind];
                        const Icon = meta.icon;
                        const body = (
                          <div className="flex items-start gap-3 px-4 py-3">
                            <div className={cn(
                              "mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full",
                              e.tone === "success" ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300"
                                : e.tone === "danger" ? "bg-red-500/15 text-red-600 dark:text-red-300"
                                : e.tone === "warning" ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                                : "bg-primary/15 text-foreground",
                            )}>
                              <Icon className="h-4 w-4" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-sm font-medium">{e.title}</div>
                              {e.detail && <div className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{e.detail}</div>}
                            </div>
                            <div className="shrink-0 text-xs text-muted-foreground">{timeFmt.format(new Date(e.at))}</div>
                          </div>
                        );
                        return e.href
                          ? <a key={e.id} href={e.href} className="block hover:bg-accent/40">{body}</a>
                          : <div key={e.id}>{body}</div>;
                      })}
                    </CardContent>
                  </Card>
                </section>
              ))}
            </div>
          ) : (
            <EmptyState text={events.length ? "Nothing of this kind yet." : "No activity yet. Your orders, payments and designs will show up here."} />
          )}
        </>
      )}
    </CustomerShell>
  );
}
