"use client";

import { useMemo, useState } from "react";
import { AlertCircle, CreditCard, ExternalLink, FileText, Printer, Receipt, ShieldCheck } from "lucide-react";

import { orderRef } from "@/lib/customer-dashboard/orders";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  CustomerShell,
  EmptyState,
  PageHeader,
  StatusBadge,
  amount,
  fmtDate,
  human,
  useCustomerPage,
  type CustomerPayment,
} from "@/components/dashboard/customer-shell";

const CLOSED = ["paid", "refunded", "canceled", "cancelled", "failed", "partially_refunded"];
const SETTLED = ["paid", "partially_paid", "refunded", "partially_refunded"];

/** What's still owed on an invoice: balance_due when set, else the amount. */
function owed(p: CustomerPayment) {
  const bal = Number(p.balance_due);
  return Number.isFinite(bal) && p.balance_due !== null && p.balance_due !== undefined ? bal : Number(p.amount || 0);
}

function docHref(p: CustomerPayment, kind: "invoice" | "receipt", print = false) {
  const q = new URLSearchParams();
  if (kind === "receipt") q.set("kind", "receipt");
  if (print) q.set("autoprint", "1");
  const qs = q.toString();
  return `/api/payments/${p.id}/document${qs ? `?${qs}` : ""}`;
}

export function CustomerPayments() {
  const { data, shellProps } = useCustomerPage("Payments");
  const [year, setYear] = useState("all");

  const payments = useMemo(() => data?.payments ?? [], [data]);
  const orders = useMemo(() => new Map((data?.orders ?? []).map((o) => [o.id, o])), [data]);

  const outstanding = payments.filter((p) => !CLOSED.includes(String(p.status)) && owed(p) > 0);
  const failed = payments.filter((p) => String(p.status) === "failed");
  const settled = payments.filter((p) => SETTLED.includes(String(p.status)));
  const paidTotal = settled.filter((p) => p.status !== "refunded").reduce((s, p) => s + (p.status === "partially_paid" ? Number(p.amount || 0) - owed(p) : Number(p.amount || 0)), 0);
  const outstandingTotal = outstanding.reduce((s, p) => s + owed(p), 0);

  const years = useMemo(() => {
    const set = new Set<string>();
    for (const p of payments) {
      const d = p.received_at || p.created_at;
      if (d) set.add(String(new Date(d).getFullYear()));
    }
    return [...set].sort().reverse();
  }, [payments]);

  const history = payments.filter((p) => {
    if (year === "all") return true;
    const d = p.received_at || p.created_at;
    return d ? String(new Date(d).getFullYear()) === year : false;
  });

  const orderLabel = (p: CustomerPayment) => {
    const o = p.order_id ? orders.get(p.order_id) : undefined;
    return o ? orderRef(o) : null;
  };

  return (
    <CustomerShell {...shellProps}>
      {data && (
        <>
          <PageHeader title="Payments" description="Outstanding invoices, payment history and receipts for your orders." />

          <section className="mb-5 grid gap-3 sm:grid-cols-3">
            <Stat label="Outstanding" value={amount(outstandingTotal)} hint={`${outstanding.length} open invoice${outstanding.length === 1 ? "" : "s"}`} warn={outstandingTotal > 0} />
            <Stat label="Paid to date" value={amount(paidTotal)} hint={`${settled.length} payment${settled.length === 1 ? "" : "s"}`} />
            <Stat label="Orders" value={String(data.orders.length)} hint="All time" />
          </section>

          {failed.length > 0 && (
            <div role="alert" className="mb-4 flex items-start gap-3 rounded-lg border border-red-500/30 bg-red-500/5 p-3 text-sm">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
              <div>
                <div className="font-semibold text-red-600 dark:text-red-300">A payment didn&apos;t go through</div>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {failed.map((p) => `${p.invoice_number || orderLabel(p) || "Payment"} (${amount(p.amount)})`).join(" · ")}. Try again with the pay link, or{" "}
                  <a className="underline" href="/dashboard/customer/messages">message us</a>.
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {failed.filter((p) => p.payment_link_url).map((p) => (
                    <Button key={p.id} size="sm" variant="destructive" className="h-7 text-xs" asChild>
                      <a href={p.payment_link_url!} target="_blank" rel="noreferrer">Retry payment <ExternalLink className="h-3 w-3" /></a>
                    </Button>
                  ))}
                </div>
              </div>
            </div>
          )}

          <Card className="mb-4">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base"><CreditCard className="h-4 w-4 text-primary" />Outstanding invoices</CardTitle>
            </CardHeader>
            <CardContent>
              {outstanding.length ? (
                <div className="grid gap-3 md:grid-cols-2">
                  {outstanding.map((p) => {
                    const partial = owed(p) > 0 && owed(p) < Number(p.amount || 0);
                    const overdue = p.invoice_due_at && new Date(p.invoice_due_at).getTime() < Date.now();
                    return (
                      <div key={p.id} className="space-y-3 rounded-lg border border-amber-500/30 bg-amber-500/5 p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="font-medium">{p.invoice_number || "Invoice"}</div>
                            <div className="mt-0.5 text-xs text-muted-foreground">
                              {orderLabel(p) && p.order_id ? <a className="hover:underline" href={`/dashboard/customer/orders/${p.order_id}`}>{orderLabel(p)}</a> : "Invoice"}
                              {p.invoice_due_at && <> · <span className={overdue ? "font-medium text-red-600 dark:text-red-300" : ""}>{overdue ? "Overdue since" : "Due"} {fmtDate(p.invoice_due_at)}</span></>}
                            </div>
                            {partial && <div className="mt-1 text-xs text-muted-foreground">Total {amount(p.amount)} · {amount(owed(p))} remaining</div>}
                          </div>
                          <div className="shrink-0 text-right">
                            <div className="text-lg font-semibold">{amount(owed(p))}</div>
                            <StatusBadge value={p.status} />
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {p.payment_link_url ? (
                            <Button size="sm" className="h-8 flex-1 text-xs" asChild>
                              <a href={p.payment_link_url} target="_blank" rel="noreferrer">Pay now <ExternalLink className="h-3 w-3" /></a>
                            </Button>
                          ) : (
                            <Button size="sm" variant="outline" className="h-8 flex-1 text-xs" asChild>
                              <a href={`/dashboard/customer/messages?${new URLSearchParams({ subject: `Payment for ${p.invoice_number || "my invoice"}`, ...(p.order_id ? { orderId: p.order_id } : {}) }).toString()}`}>Ask for a pay link</a>
                            </Button>
                          )}
                          <Button size="sm" variant="outline" className="h-8 text-xs" asChild>
                            <a href={docHref(p, "invoice")} target="_blank" rel="noreferrer"><FileText className="h-3.5 w-3.5" />View invoice</a>
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <EmptyState text="You're all paid up. Nothing is due." />
              )}
            </CardContent>
          </Card>

          <Card className="mb-4">
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <CardTitle className="flex items-center gap-2 text-base"><Receipt className="h-4 w-4 text-primary" />Payment history</CardTitle>
                  <CardDescription>Every invoice and payment. Open a receipt to print or save it as a PDF.</CardDescription>
                </div>
                {years.length > 1 && (
                  <Select value={year} onValueChange={setYear}>
                    <SelectTrigger className="w-32" aria-label="Filter by year"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All years</SelectItem>
                      {years.map((y) => <SelectItem key={y} value={y}>{y}</SelectItem>)}
                    </SelectContent>
                  </Select>
                )}
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {history.length ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-4">Date</TableHead>
                      <TableHead>Invoice / order</TableHead>
                      <TableHead className="hidden sm:table-cell">Method</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                      <TableHead className="pr-4 text-right"><span className="sr-only">Documents</span></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {history.map((p) => {
                      const isReceipt = SETTLED.includes(String(p.status));
                      return (
                        <TableRow key={p.id}>
                          <TableCell className="pl-4 text-sm">{fmtDate(p.received_at || p.created_at)}</TableCell>
                          <TableCell className="text-sm">
                            <div className="font-medium">{p.invoice_number || (isReceipt ? "Payment" : "Invoice")}</div>
                            {orderLabel(p) && p.order_id && <a className="font-mono text-xs text-muted-foreground hover:underline" href={`/dashboard/customer/orders/${p.order_id}`}>{orderLabel(p)}</a>}
                          </TableCell>
                          <TableCell className="hidden text-sm text-muted-foreground sm:table-cell">{human(p.method || p.provider)}</TableCell>
                          <TableCell><StatusBadge value={p.status} /></TableCell>
                          <TableCell className="text-right font-semibold">{amount(p.amount)}</TableCell>
                          <TableCell className="pr-4 text-right">
                            <div className="flex justify-end gap-1">
                              <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" asChild>
                                <a href={docHref(p, isReceipt ? "receipt" : "invoice")} target="_blank" rel="noreferrer" title={isReceipt ? "View receipt" : "View invoice"}>
                                  {isReceipt ? <Receipt className="h-3.5 w-3.5" /> : <FileText className="h-3.5 w-3.5" />}
                                  <span className="hidden md:inline">{isReceipt ? "Receipt" : "Invoice"}</span>
                                </a>
                              </Button>
                              <Button size="sm" variant="ghost" className="h-7 w-7 p-0" asChild>
                                <a href={docHref(p, isReceipt ? "receipt" : "invoice", true)} target="_blank" rel="noreferrer" title="Print or save as PDF" aria-label="Print or save as PDF">
                                  <Printer className="h-3.5 w-3.5" />
                                </a>
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              ) : (
                <div className="p-4"><EmptyState text={payments.length ? "No payments in this year." : "No invoices or payments yet."} /></div>
              )}
            </CardContent>
          </Card>

          <div className="flex items-start gap-2 rounded-lg border bg-card/60 p-3 text-xs text-muted-foreground">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <p>
              Card payments are handled by Square on its secure checkout page (card, Apple Pay, Google Pay and Cash App Pay). Ctrl+P never sees or stores
              your card details, so there are no saved cards to manage here; each pay link asks for payment details when you use it.
            </p>
          </div>
        </>
      )}
    </CustomerShell>
  );
}

function Stat({ label, value, hint, warn }: { label: string; value: string; hint: string; warn?: boolean }) {
  return (
    <Card className={warn ? "border-amber-500/40" : undefined}>
      <CardContent className="p-4">
        <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</div>
        <div className="mt-2 text-[22px] font-semibold leading-none">{value}</div>
        <div className="mt-2 text-[11px] text-muted-foreground">{hint}</div>
      </CardContent>
    </Card>
  );
}
