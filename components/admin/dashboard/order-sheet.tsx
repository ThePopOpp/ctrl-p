"use client";

import { useEffect, useState, type ReactNode } from "react";

import { markMessageRead, updateProductionJobStatus } from "@/lib/admin/admin-api";
import type { AdminDashboardData, Order } from "@/lib/admin/types";
import { num as numberValue } from "@/lib/admin/dashboard/metrics";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { human, money, StatusBadge } from "./kit";

// The order detail sheet the command center opens from Recent orders (moved
// here unchanged from admin-dashboard.tsx).

const productionStatuses = [
  "new",
  "file_check",
  "design_needed",
  "proof_pending",
  "proof_approved",
  "print_ready",
  "printing",
  "finishing",
  "install_scheduled",
  "ready",
  "completed",
  "on_hold",
];

export function OrderSheet({
  data,
  order,
  open,
  onOpenChange,
  onRefresh,
}: {
  data: AdminDashboardData | null;
  order: Order | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRefresh: (openOrderId?: string) => Promise<void>;
}) {
  const [selectedJobId, setSelectedJobId] = useState<string>("");
  const [selectedStatus, setSelectedStatus] = useState<string>("new");
  const [actionMessage, setActionMessage] = useState<string>("");
  const [saving, setSaving] = useState(false);
  const items = (data?.orderItems ?? []).filter((item) => item.order_id === order?.id);
  const jobs = (data?.productionJobs ?? []).filter((job) => job.order_id === order?.id);
  const payments = (data?.payments ?? []).filter((payment) => payment.order_id === order?.id);
  const messages = (data?.messages ?? []).filter((message) => message.order_id === order?.id);

  useEffect(() => {
    const firstJob = jobs[0];
    setSelectedJobId(firstJob?.id ?? "");
    setSelectedStatus(firstJob?.status ?? "new");
    setActionMessage("");
  }, [order?.id, jobs]);

  async function saveProductionStatus() {
    if (!order || !selectedJobId) return;
    setSaving(true);
    setActionMessage("Saving production status...");
    try {
      await updateProductionJobStatus(selectedJobId, selectedStatus, order.id);
      setActionMessage("Production status saved.");
      await onRefresh(order.id);
    } catch (error) {
      setActionMessage(error instanceof Error ? error.message : "Could not save production status.");
    } finally {
      setSaving(false);
    }
  }

  async function handleMarkRead(messageId: string) {
    if (!order) return;
    setSaving(true);
    setActionMessage("Marking message read...");
    try {
      await markMessageRead(messageId, order.id);
      setActionMessage("Message marked read.");
      await onRefresh(order.id);
    } catch (error) {
      setActionMessage(error instanceof Error ? error.message : "Could not mark message read.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="overflow-y-auto sm:max-w-[60rem]">
        <SheetHeader>
          <SheetTitle>#{order?.order_number || "Order"}</SheetTitle>
          <SheetDescription>{order?.users?.full_name || order?.company || "Guest customer"} - {order?.customer_email}</SheetDescription>
        </SheetHeader>

        {order && (
          <div className="mt-6 space-y-6">
            <div className="grid grid-cols-2 gap-3">
              <SummaryTile label="Order status"><StatusBadge status={order.status} /></SummaryTile>
              <SummaryTile label="Payment"><StatusBadge status={order.payment_status} /></SummaryTile>
              <SummaryTile label="Production"><span className="font-semibold">{human(order.production_status)}</span></SummaryTile>
              <SummaryTile label="Total"><span className="font-semibold">{money.format(numberValue(order.total))}</span></SummaryTile>
            </div>

            <Section title="Line items" count={items.length}>
              {items.map((item) => (
                <div key={item.id} className="flex items-center justify-between rounded-lg border p-3">
                  <div>
                    <div className="font-medium">{item.products?.name || "Unassigned product"}</div>
                    <div className="text-xs text-muted-foreground">{item.products?.category || "Catalog"} - Qty {item.quantity}</div>
                  </div>
                  <div className="font-semibold">{money.format(numberValue(item.line_total))}</div>
                </div>
              ))}
            </Section>

            <Section title="Production jobs" count={jobs.length}>
              {jobs.map((job) => (
                <div key={job.id} className="rounded-lg border p-3">
                  <div className="flex items-center justify-between">
                    <div className="font-medium">{job.order_items?.products?.name || human(job.status)}</div>
                    <StatusBadge status={job.status} />
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground">{job.station || "No station assigned"}</div>
                </div>
              ))}
            </Section>

            {jobs.length > 0 && (
              <div>
                <h3 className="mb-2 text-sm font-semibold">Update production</h3>
                <div className="rounded-lg border bg-secondary/30 p-3">
                  <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                    <Select
                      value={selectedJobId}
                      onValueChange={(value) => {
                        const job = jobs.find((item) => item.id === value);
                        setSelectedJobId(value);
                        setSelectedStatus(job?.status ?? "new");
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Production job" />
                      </SelectTrigger>
                      <SelectContent>
                        {jobs.map((job) => (
                          <SelectItem key={job.id} value={job.id}>
                            {job.order_items?.products?.name || human(job.status)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    <Select value={selectedStatus} onValueChange={setSelectedStatus}>
                      <SelectTrigger>
                        <SelectValue placeholder="Status" />
                      </SelectTrigger>
                      <SelectContent>
                        {productionStatuses.map((status) => (
                          <SelectItem key={status} value={status}>
                            {human(status)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    <Button type="button" disabled={saving} onClick={saveProductionStatus}>
                      Save
                    </Button>
                  </div>
                  {actionMessage && <div className="mt-2 text-xs text-muted-foreground">{actionMessage}</div>}
                </div>
              </div>
            )}

            <Section title="Payments and unread messages" count={payments.length + messages.length}>
              {payments.map((payment) => (
                <div key={payment.id} className="rounded-lg border p-3">
                  <div className="font-medium">Payment {human(payment.status)}</div>
                  <div className="text-xs text-muted-foreground">{money.format(numberValue(payment.amount))} - {payment.provider || "manual"}</div>
                </div>
              ))}
              {messages.map((message) => (
                <div key={message.id} className="rounded-lg border p-3">
                  <div className="font-medium">{message.subject || "Unread message"}</div>
                  <div className="text-xs text-muted-foreground">{human(message.channel)} - {human(message.direction)}</div>
                  <Button className="mt-2" size="sm" variant="outline" disabled={saving} onClick={() => handleMarkRead(message.id)}>
                    Mark read
                  </Button>
                </div>
              ))}
            </Section>

            <div>
              <h3 className="mb-2 text-sm font-semibold">Notes</h3>
              <div className="rounded-lg border bg-secondary/40 p-3 text-sm text-muted-foreground">
                {order.internal_notes || order.customer_notes || "No notes yet."}
              </div>
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

function SummaryTile({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="rounded-lg border bg-secondary/30 p-3">
      <div className="mb-2 text-xs font-semibold uppercase text-muted-foreground">{label}</div>
      {children}
    </div>
  );
}

function Section({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-sm font-semibold">{title}</h3>
        <Badge variant="outline">{count}</Badge>
      </div>
      <div className="space-y-2">
        {count ? children : <div className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">No records yet.</div>}
      </div>
      <Separator className="mt-4" />
    </div>
  );
}
