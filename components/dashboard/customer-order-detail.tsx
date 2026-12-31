"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft, Check, CheckCircle2, CreditCard, ExternalLink, FileText, MessageSquare, Package, PenTool, Printer, Receipt, Truck,
} from "lucide-react";

import { buildActivityTimeline } from "@/lib/customer-dashboard/activity";
import { ORDER_STAGES, orderProgress, orderRef } from "@/lib/customer-dashboard/orders";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { ReorderButton } from "@/components/dashboard/customer-reorder";
import {
  CustomerShell,
  DesignPreview,
  EmptyState,
  ErrorBanner,
  SkeletonRows,
  StatusBadge,
  amount,
  customerFetch,
  fmtDate,
  fmtDateTime,
  human,
  useCustomerPage,
} from "@/components/dashboard/customer-shell";

type Money = number | string | null;

type DetailOrder = {
  id: string;
  order_number: string | null;
  status: string;
  production_status: string | null;
  payment_status: string | null;
  subtotal: Money;
  shipping_cost: Money;
  turnaround_fee: Money;
  tax: Money;
  discount_amount: Money;
  total: Money;
  company: string | null;
  customer_email: string | null;
  customer_phone: string | null;
  customer_notes: string | null;
  shipping_method: string | null;
  shipping_address: unknown;
  billing_address: unknown;
  turnaround: string | null;
  due_at: string | null;
  created_at: string | null;
};

type DetailItem = {
  id: string;
  product_id: string | null;
  quantity: number | null;
  unit_price: Money;
  line_total: Money;
  options: Record<string, unknown> | null;
  design_draft_id: string | null;
  artwork_file_id: string | null;
  proof_required: boolean;
  products: { id: string; name: string | null; slug: string | null; category: string | null; image_url?: string | null } | null;
};

type DetailProof = {
  id: string;
  order_item_id: string;
  proof_url: string | null;
  revision_number: number | null;
  status: string | null;
  customer_comments: string | null;
  admin_comments: string | null;
  sent_at: string | null;
  customer_approved_at: string | null;
  rejected_at: string | null;
  created_at: string | null;
};

type OrderDetail = {
  order: DetailOrder;
  items: DetailItem[];
  statusHistory: Array<{ id: string; order_id: string; previous_status: string | null; new_status: string | null; new_production_status: string | null; note: string | null; created_at: string | null }>;
  payments: Array<{ id: string; order_id: string | null; amount: Money; balance_due: Money; status: string; provider: string | null; method: string | null; invoice_number: string | null; invoice_due_at: string | null; payment_link_url: string | null; received_at: string | null; created_at: string | null }>;
  refunds: Array<{ id: string; order_id: string | null; amount: Money; reason: string | null; status: string | null; created_at: string | null }>;
  shipments: Array<{ id: string; order_id: string; carrier: string | null; tracking_number: string | null; tracking_url: string | null; status: string | null; shipped_at: string | null; estimated_delivery_at: string | null; delivered_at: string | null; created_at: string | null }>;
  artwork: Array<{ id: string; order_item_id: string | null; filename: string; mime_type: string | null; thumbnail_url: string | null; review_status: string | null; created_at: string | null }>;
  proofs: DetailProof[];
  designDrafts: Array<{ id: string; title: string | null; status: string | null; preview_svg: string | null; preview_image_url: string | null; product_label: string | null }>;
};

const OPEN_PAYMENT = (status: string) => !["paid", "refunded", "canceled", "failed", "partially_refunded"].includes(status);

function formatAddress(value: unknown): string[] {
  if (!value || typeof value !== "object") return [];
  const a = value as Record<string, unknown>;
  const s = (k: string) => (typeof a[k] === "string" ? (a[k] as string).trim() : "");
  const name = s("full_name") || s("name") || [s("first_name"), s("last_name")].filter(Boolean).join(" ");
  const cityLine = [s("city"), [s("state"), s("zip") || s("postal_code")].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  return [name, s("company"), s("line1") || s("address1") || s("address_line1"), s("line2") || s("address2") || s("address_line2"), cityLine, s("country") && s("country") !== "US" ? s("country") : ""].filter(Boolean);
}

export function CustomerOrderDetail({ orderId }: { orderId: string }) {
  const { data, getToken, shellProps } = useCustomerPage("Order");
  const [detail, setDetail] = useState<OrderDetail | null>(null);
  const [loadError, setLoadError] = useState("");

  const load = useCallback(async () => {
    setLoadError("");
    try {
      setDetail(await customerFetch<OrderDetail>(getToken, `/api/dashboard/customer/orders/${orderId}`));
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Could not load this order.");
    }
  }, [getToken, orderId]);

  useEffect(() => {
    if (data) load();
  }, [data, load]);

  const draftById = useMemo(() => new Map((detail?.designDrafts ?? []).map((d) => [d.id, d])), [detail]);
  const artworkByItem = useMemo(() => {
    const map = new Map<string, OrderDetail["artwork"]>();
    for (const a of detail?.artwork ?? []) if (a.order_item_id) map.set(a.order_item_id, [...(map.get(a.order_item_id) ?? []), a]);
    return map;
  }, [detail]);

  const timeline = useMemo(() => {
    if (!detail) return [];
    return buildActivityTimeline({
      orders: [detail.order],
      orderItems: detail.items.map((i) => ({ id: i.id, order_id: detail.order.id })),
      statusHistory: detail.statusHistory,
      payments: detail.payments,
      refunds: detail.refunds,
      proofs: detail.proofs,
      shipments: detail.shipments,
    }).reverse();
  }, [detail]);

  const order = detail?.order;
  const ref = order ? orderRef(order) : "";
  const progress = order ? orderProgress(order) : null;
  const openPayments = (detail?.payments ?? []).filter((p) => OPEN_PAYMENT(String(p.status)));
  const shipTo = formatAddress(order?.shipping_address);
  const billTo = formatAddress(order?.billing_address);

  function messageHref(subject: string) {
    return `/dashboard/customer/messages?${new URLSearchParams({ orderId, subject }).toString()}`;
  }

  return (
    <CustomerShell {...shellProps}>
      <div className="mb-4 print:hidden">
        <a href="/dashboard/customer/orders" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-3.5 w-3.5" /> All orders
        </a>
      </div>

      {loadError && <ErrorBanner text={loadError} onRetry={load} />}
      {!detail && !loadError && <SkeletonRows rows={5} />}

      {detail && order && progress && (
        <div className="space-y-4">
          <section className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-mono text-[22px] font-semibold tracking-tight">{ref}</h1>
                <StatusBadge value={order.status} />
                {order.payment_status && <StatusBadge value={order.payment_status} />}
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                Placed {fmtDateTime(order.created_at)}
                {order.due_at && <> · Estimated ready {fmtDate(order.due_at)}</>}
                {order.turnaround && order.turnaround !== "standard" && <> · {human(order.turnaround)} turnaround</>}
              </p>
            </div>
            <div className="flex flex-wrap gap-2 print:hidden">
              {openPayments.filter((p) => p.payment_link_url).slice(0, 1).map((p) => (
                <Button key={p.id} asChild>
                  <a href={p.payment_link_url!} target="_blank" rel="noreferrer"><CreditCard className="h-4 w-4" />Pay {amount(p.balance_due ?? p.amount)}</a>
                </Button>
              ))}
              {progress.state === "quote" ? (
                <Button variant="outline" asChild>
                  <a href={`/api/quotes/${order.id}/document`} target="_blank" rel="noreferrer"><FileText className="h-4 w-4" />View quote</a>
                </Button>
              ) : (
                <ReorderButton orderId={order.id} orderRef={ref} getToken={getToken} size="default" />
              )}
              <Button variant="outline" onClick={() => window.print()}><Printer className="h-4 w-4" />Print</Button>
              <Button variant="outline" asChild>
                <a href={messageHref(`Question about order ${ref}`)}><MessageSquare className="h-4 w-4" />Message us</a>
              </Button>
            </div>
          </section>

          {/* Progress tracker */}
          <Card>
            <CardContent className="p-4">
              {progress.state === "cancelled" ? (
                <p className="text-sm text-red-600 dark:text-red-300">This order was {progress.label.toLowerCase()}.</p>
              ) : progress.state === "quote" ? (
                <p className="text-sm text-muted-foreground">This is a quote request. We&apos;ll send you a price; once you accept and pay, it moves into production.</p>
              ) : (
                <ol className="grid grid-cols-3 gap-y-3 sm:grid-cols-6" aria-label="Order progress">
                  {ORDER_STAGES.map((label, i) => {
                    const done = i < progress.stage || progress.state === "done";
                    const current = i === progress.stage && progress.state !== "done";
                    return (
                      <li key={label} className="flex flex-col items-center gap-1.5 text-center" aria-current={current ? "step" : undefined}>
                        <div className={cn(
                          "grid h-7 w-7 place-items-center rounded-full border-2 text-[11px] font-semibold",
                          done && "border-emerald-500 bg-emerald-500 text-white",
                          current && "border-primary bg-primary/15 text-foreground",
                          !done && !current && "border-muted-foreground/30 text-muted-foreground",
                        )}>
                          {done ? <Check className="h-3.5 w-3.5" /> : i + 1}
                        </div>
                        <span className={cn("text-[11px] leading-tight", current ? "font-semibold" : "text-muted-foreground")}>{label}</span>
                      </li>
                    );
                  })}
                </ol>
              )}
            </CardContent>
          </Card>

          <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
            <div className="space-y-4">
              {/* Items */}
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2 text-base"><Package className="h-4 w-4 text-primary" />Items</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {detail.items.map((item) => {
                    const opts = item.options ?? {};
                    const summary = typeof opts.summary === "string" ? opts.summary : "";
                    const project = typeof opts.project_name === "string" ? opts.project_name : "";
                    const mockup = typeof opts.mockup_url === "string" ? opts.mockup_url : "";
                    const draft = item.design_draft_id ? draftById.get(item.design_draft_id) : undefined;
                    const files = artworkByItem.get(item.id) ?? [];
                    const proofs = detail.proofs.filter((p) => p.order_item_id === item.id);
                    const kind = typeof opts.kind === "string" ? opts.kind : "";
                    const name = item.products?.name || (kind === "wall_install" ? "Wall installation" : "Item");
                    return (
                      <div key={item.id} className="rounded-lg border bg-background/40 p-3">
                        <div className="flex gap-3">
                          {draft ? (
                            <DesignPreview draft={draft} className="h-20 w-20 shrink-0 rounded-md border" />
                          ) : mockup || item.products?.image_url || files[0]?.thumbnail_url ? (
                            <img src={mockup || item.products?.image_url || files[0]?.thumbnail_url || ""} alt="" className="h-20 w-20 shrink-0 rounded-md border object-cover" />
                          ) : (
                            <div className="grid h-20 w-20 shrink-0 place-items-center rounded-md border bg-muted/40"><Package className="h-6 w-6 text-muted-foreground/50" /></div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="min-w-0">
                                {item.products?.slug ? (
                                  <a href={`/shop/${item.products.slug}`} className="font-medium hover:text-primary">{name}</a>
                                ) : (
                                  <div className="font-medium">{name}</div>
                                )}
                                {summary && <div className="text-xs text-muted-foreground">{summary}</div>}
                                {project && <div className="text-xs text-muted-foreground">Project: {project}</div>}
                              </div>
                              <div className="text-right text-sm">
                                <div className="font-semibold">{amount(item.line_total ?? Number(item.unit_price || 0) * Number(item.quantity || 1))}</div>
                                <div className="text-xs text-muted-foreground">{item.quantity ?? 1} × {amount(item.unit_price)}</div>
                              </div>
                            </div>
                            <div className="mt-2 flex flex-wrap gap-1.5 print:hidden">
                              {draft && (
                                <Button size="sm" variant="outline" className="h-7 text-xs" asChild>
                                  <a href={`/designer.html?draft=${draft.id}`}><PenTool className="h-3 w-3" />{draft.title || "Design"}</a>
                                </Button>
                              )}
                              {files.map((f) => (
                                <Badge key={f.id} variant="outline" className="font-normal" title={human(f.review_status)}>
                                  <FileText className="mr-1 h-3 w-3" />{f.filename}
                                </Badge>
                              ))}
                              {item.proof_required && !proofs.length && <span className="text-xs text-muted-foreground">Proof coming before print</span>}
                            </div>
                          </div>
                        </div>
                        {proofs.length > 0 && (
                          <div className="mt-3 space-y-2 border-t pt-3">
                            {proofs.map((proof) => <ProofRow key={proof.id} proof={proof} getToken={getToken} onChange={load} />)}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {!detail.items.length && <EmptyState text="No items on this order." />}

                  <div className="ml-auto max-w-xs space-y-1 border-t pt-3 text-sm">
                    <Line label="Subtotal" value={order.subtotal} />
                    {Number(order.shipping_cost || 0) > 0 && <Line label="Shipping" value={order.shipping_cost} />}
                    {Number(order.turnaround_fee || 0) > 0 && <Line label="Rush fee" value={order.turnaround_fee} />}
                    {Number(order.tax || 0) > 0 && <Line label="Tax" value={order.tax} />}
                    {Number(order.discount_amount || 0) > 0 && <Line label="Discount" value={-Number(order.discount_amount)} className="text-emerald-600 dark:text-emerald-400" />}
                    <Line label="Total" value={order.total} className="pt-1 text-base font-semibold" />
                  </div>
                </CardContent>
              </Card>

              {/* Timeline */}
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">Timeline</CardTitle>
                  <CardDescription>Every step of this order, oldest first.</CardDescription>
                </CardHeader>
                <CardContent>
                  <ol className="relative space-y-3 border-l pl-5">
                    {timeline.map((e) => (
                      <li key={e.id} className="relative">
                        <span className={cn(
                          "absolute -left-[26px] top-1 h-3 w-3 rounded-full border-2 border-background",
                          e.tone === "success" ? "bg-emerald-500" : e.tone === "danger" ? "bg-red-500" : e.tone === "warning" ? "bg-amber-500" : "bg-primary",
                        )} />
                        <div className="text-sm font-medium">{e.title}</div>
                        <div className="text-xs text-muted-foreground">{fmtDateTime(e.at)}{e.detail && <> · {e.detail}</>}</div>
                      </li>
                    ))}
                    {!timeline.length && <li className="text-sm text-muted-foreground">No activity yet.</li>}
                  </ol>
                </CardContent>
              </Card>
            </div>

            <div className="space-y-4">
              {/* Shipping */}
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2 text-base"><Truck className="h-4 w-4 text-primary" />Delivery</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 text-sm">
                  <div className="flex justify-between gap-3"><span className="text-muted-foreground">Method</span><span>{order.shipping_method ? human(order.shipping_method) : "Not set"}</span></div>
                  {shipTo.length > 0 && (
                    <div>
                      <div className="text-xs text-muted-foreground">Ship to</div>
                      {shipTo.map((l) => <div key={l}>{l}</div>)}
                    </div>
                  )}
                  {detail.shipments.map((s) => (
                    <div key={s.id} className="rounded-lg border bg-background/40 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium">{s.carrier ? human(s.carrier) : "Shipment"}</span>
                        <StatusBadge value={s.status || (s.delivered_at ? "delivered" : s.shipped_at ? "shipped" : "pending")} />
                      </div>
                      {s.tracking_number && <div className="mt-1 font-mono text-xs">{s.tracking_number}</div>}
                      <div className="mt-1 text-xs text-muted-foreground">
                        {s.delivered_at ? <>Delivered {fmtDate(s.delivered_at)}</> : s.shipped_at ? <>Shipped {fmtDate(s.shipped_at)}</> : "Not shipped yet"}
                        {!s.delivered_at && s.estimated_delivery_at && <> · ETA {fmtDate(s.estimated_delivery_at)}</>}
                      </div>
                      {s.tracking_url && (
                        <Button size="sm" variant="outline" className="mt-2 h-7 text-xs print:hidden" asChild>
                          <a href={s.tracking_url} target="_blank" rel="noreferrer">Track package <ExternalLink className="h-3 w-3" /></a>
                        </Button>
                      )}
                    </div>
                  ))}
                  {!detail.shipments.length && <p className="text-xs text-muted-foreground">Tracking appears here once your order ships.</p>}
                </CardContent>
              </Card>

              {/* Payments */}
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2 text-base"><Receipt className="h-4 w-4 text-primary" />Payments</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  {detail.payments.map((p) => {
                    const paid = ["paid", "partially_paid", "refunded", "partially_refunded"].includes(String(p.status));
                    return (
                      <div key={p.id} className="rounded-lg border bg-background/40 p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium">{p.invoice_number || (paid ? "Payment" : "Invoice")}</span>
                          <span className="font-semibold">{amount(p.amount)}</span>
                        </div>
                        <div className="mt-1 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                          <span>{paid ? `Paid ${fmtDate(p.received_at || p.created_at)}` : p.invoice_due_at ? `Due ${fmtDate(p.invoice_due_at)}` : `Issued ${fmtDate(p.created_at)}`}</span>
                          <StatusBadge value={p.status} />
                        </div>
                        <div className="mt-2 flex flex-wrap gap-1.5 print:hidden">
                          {!paid && p.payment_link_url && OPEN_PAYMENT(String(p.status)) && (
                            <Button size="sm" className="h-7 text-xs" asChild>
                              <a href={p.payment_link_url} target="_blank" rel="noreferrer">Pay now <ExternalLink className="h-3 w-3" /></a>
                            </Button>
                          )}
                          <Button size="sm" variant="outline" className="h-7 text-xs" asChild>
                            <a href={`/api/payments/${p.id}/document${paid ? "?kind=receipt" : ""}`} target="_blank" rel="noreferrer">
                              <FileText className="h-3 w-3" />{paid ? "Receipt" : "Invoice"}
                            </a>
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                  {detail.refunds.map((r) => (
                    <div key={r.id} className="flex items-center justify-between rounded-lg border border-dashed p-3 text-xs">
                      <span>Refund {r.status ? `(${human(r.status)})` : ""} · {fmtDate(r.created_at)}</span>
                      <span className="font-semibold">-{amount(r.amount)}</span>
                    </div>
                  ))}
                  {!detail.payments.length && <p className="text-xs text-muted-foreground">No payments recorded yet.</p>}
                  {billTo.length > 0 && (
                    <div className="pt-1">
                      <div className="text-xs text-muted-foreground">Bill to</div>
                      {billTo.map((l) => <div key={l}>{l}</div>)}
                    </div>
                  )}
                </CardContent>
              </Card>

              {order.customer_notes && (
                <Card>
                  <CardHeader className="pb-2"><CardTitle className="text-base">Your notes</CardTitle></CardHeader>
                  <CardContent className="whitespace-pre-wrap text-sm text-muted-foreground">{order.customer_notes}</CardContent>
                </Card>
              )}
            </div>
          </div>
        </div>
      )}
    </CustomerShell>
  );
}

function Line({ label, value, className }: { label: string; value: Money; className?: string }) {
  return (
    <div className={cn("flex justify-between gap-3", className)}>
      <span className="text-muted-foreground">{label}</span>
      <span>{amount(value)}</span>
    </div>
  );
}

function ProofRow({ proof, getToken, onChange }: { proof: DetailProof; getToken: () => Promise<string | null>; onChange: () => void }) {
  const [mode, setMode] = useState<"idle" | "revise">("idle");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const approved = !!proof.customer_approved_at || proof.status === "approved";
  const closed = approved || ["rejected", "needs_changes"].includes(String(proof.status || ""));

  async function respond(action: "approve" | "revision") {
    if (action === "revision" && !comment.trim()) {
      setError("Tell us what to change.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await customerFetch(getToken, `/api/dashboard/customer/proofs/${proof.id}/respond`, {
        method: "POST",
        body: JSON.stringify({ action, comment: comment.trim() || undefined }),
      });
      setMode("idle");
      onChange();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not send your response.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={cn("rounded-md border p-2.5 text-sm", !closed && "border-amber-500/40 bg-amber-500/5")}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {approved ? <CheckCircle2 className="h-4 w-4 text-emerald-500" /> : <FileText className="h-4 w-4 text-amber-600" />}
          <span className="font-medium">Proof v{proof.revision_number || 1}</span>
          <span className="text-xs text-muted-foreground">sent {fmtDate(proof.sent_at || proof.created_at)}</span>
          {proof.status && <StatusBadge value={proof.status} />}
        </div>
        <div className="flex flex-wrap gap-1.5 print:hidden">
          {proof.proof_url && (
            <Button size="sm" variant="outline" className="h-7 text-xs" asChild>
              <a href={proof.proof_url} target="_blank" rel="noreferrer">View proof <ExternalLink className="h-3 w-3" /></a>
            </Button>
          )}
          {!closed && (
            <>
              <Button size="sm" className="h-7 text-xs" disabled={busy} onClick={() => respond("approve")}>Approve</Button>
              <Button size="sm" variant="outline" className="h-7 text-xs" disabled={busy} onClick={() => setMode(mode === "revise" ? "idle" : "revise")}>Request changes</Button>
            </>
          )}
        </div>
      </div>
      {proof.admin_comments && <p className="mt-1.5 text-xs text-muted-foreground">From us: {proof.admin_comments}</p>}
      {proof.customer_comments && <p className="mt-1 text-xs text-muted-foreground">You said: {proof.customer_comments}</p>}
      {mode === "revise" && !closed && (
        <div className="mt-2 space-y-2">
          <Textarea value={comment} onChange={(e) => setComment(e.target.value)} placeholder="What should we change?" rows={3} aria-label="Revision notes" />
          <Button size="sm" disabled={busy} onClick={() => respond("revision")}>Send revision request</Button>
        </div>
      )}
      {error && <p className="mt-1.5 text-xs text-red-600 dark:text-red-300">{error}</p>}
    </div>
  );
}
