"use client";

import { useEffect, useMemo, useState } from "react";
import { CalendarClock, CalendarOff, CheckCircle2, Copy, Download, Hash, Pencil, Plus, Power, RefreshCw, Tag, Trash2, TrendingUp } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";

import { getCurrentAdminProfile } from "@/lib/admin/admin-api";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import {
  CollectionView,
  useCollectionData,
  type CollectionAction,
  type CollectionBoard,
  type CollectionColumn,
  type CollectionDate,
  type CollectionFilter,
  type CollectionMessage,
  type CollectionStat,
} from "@/components/admin/collection/collection-view";
import { DetailList, IconTile } from "@/components/admin/collection/kit";
import { exportCsv, runEach, withinDays } from "@/components/admin/orders/collection-helpers";
import { AdminShell } from "@/components/admin/shell/admin-shell";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

type CouponOrder = {
  id: string;
  order_number: string | null;
  status: string;
  payment_status: string;
  total: number | string | null;
  discount_amount: number | string | null;
  customer_email: string | null;
  created_at: string;
};

type Coupon = {
  id: string;
  code: string;
  description: string | null;
  discount_type: string;
  discount_value: number | string;
  min_order_total: number | string | null;
  max_uses: number | null;
  uses_count: number;
  expires_at: string | null;
  active: boolean;
  created_at: string;
};

async function getAdminToken() {
  const db = getSupabaseBrowserClient();
  const session = await db?.auth.getSession();
  return session?.data.session?.access_token || "";
}

async function apiFetch(path: string, options?: RequestInit) {
  const token = await getAdminToken();
  const res = await fetch(path, {
    ...options,
    headers: { "content-type": "application/json", authorization: `Bearer ${token}`, ...(options?.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Request failed");
  return data;
}

function human(value: string | null | undefined) {
  return String(value || "").replace(/_/g, " ").replace(/\b\w/g, (l) => l.toUpperCase());
}

function CouponForm({
  initial,
  onSave,
  onCancel,
}: {
  initial?: Partial<Coupon>;
  onSave: (data: Partial<Coupon>) => Promise<void>;
  onCancel: () => void;
}) {
  const [code, setCode] = useState(initial?.code || "");
  const [description, setDescription] = useState(initial?.description || "");
  const [discountType, setDiscountType] = useState(initial?.discount_type || "percentage");
  const [discountValue, setDiscountValue] = useState(String(initial?.discount_value || ""));
  const [minOrderTotal, setMinOrderTotal] = useState(String(initial?.min_order_total || ""));
  const [maxUses, setMaxUses] = useState(String(initial?.max_uses || ""));
  const [expiresAt, setExpiresAt] = useState(initial?.expires_at ? new Date(initial.expires_at).toISOString().slice(0, 10) : "");
  const [active, setActive] = useState(initial?.active !== false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit() {
    if (!code.trim()) { setError("Code is required."); return; }
    if (!discountValue || Number(discountValue) <= 0) { setError("Discount value must be greater than zero."); return; }
    setSaving(true);
    setError("");
    try {
      await onSave({
        code: code.trim().toUpperCase(),
        description: description.trim() || undefined,
        discount_type: discountType,
        discount_value: Number(discountValue),
        min_order_total: minOrderTotal ? Number(minOrderTotal) : null,
        max_uses: maxUses ? Number(maxUses) : null,
        expires_at: expiresAt ? new Date(`${expiresAt}T23:59:59`).toISOString() : null,
        active,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save coupon.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <div className="mb-1.5 text-xs font-medium text-muted-foreground">Code *</div>
          <Input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="SUMMER20" className="font-mono uppercase" disabled={!!initial?.id} />
        </div>
        <div>
          <div className="mb-1.5 text-xs font-medium text-muted-foreground">Status</div>
          <Select value={active ? "active" : "inactive"} onValueChange={(v) => setActive(v === "active")}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="inactive">Inactive</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="sm:col-span-2">
          <div className="mb-1.5 text-xs font-medium text-muted-foreground">Description</div>
          <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Optional internal note" />
        </div>
        <div>
          <div className="mb-1.5 text-xs font-medium text-muted-foreground">Discount type</div>
          <Select value={discountType} onValueChange={setDiscountType}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="percentage">Percentage (%)</SelectItem>
              <SelectItem value="fixed">Fixed amount ($)</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <div className="mb-1.5 text-xs font-medium text-muted-foreground">
            Discount value {discountType === "percentage" ? "(%)" : "($)"}
          </div>
          <Input value={discountValue} onChange={(e) => setDiscountValue(e.target.value)} inputMode="decimal" placeholder={discountType === "percentage" ? "20" : "10.00"} />
        </div>
        <div>
          <div className="mb-1.5 text-xs font-medium text-muted-foreground">Minimum order ($)</div>
          <Input value={minOrderTotal} onChange={(e) => setMinOrderTotal(e.target.value)} inputMode="decimal" placeholder="Optional" />
        </div>
        <div>
          <div className="mb-1.5 text-xs font-medium text-muted-foreground">Max uses</div>
          <Input value={maxUses} onChange={(e) => setMaxUses(e.target.value)} inputMode="numeric" placeholder="Unlimited" />
        </div>
        <div>
          <div className="mb-1.5 text-xs font-medium text-muted-foreground">Expiry date</div>
          <DatePicker value={expiresAt} onChange={setExpiresAt} />
        </div>
      </div>
      {error && <div className="rounded-lg border bg-background/35 p-3 text-sm text-destructive">{error}</div>}
      <div className="flex gap-2">
        <Button className="flex-1" onClick={submit} disabled={saving}>{saving ? "Saving..." : initial?.id ? "Update coupon" : "Create coupon"}</Button>
        <Button variant="outline" onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}

type CouponState = "active" | "inactive" | "expired" | "exhausted";
type CouponRow = Coupon & { state: CouponState };

const STATES: { id: CouponState; label: string; tone: string }[] = [
  { id: "active", label: "Active", tone: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" },
  { id: "inactive", label: "Inactive", tone: "border-border bg-secondary text-muted-foreground" },
  { id: "expired", label: "Expired", tone: "border-red-500/20 bg-red-500/10 text-red-700 dark:text-red-300" },
  { id: "exhausted", label: "Used up", tone: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300" },
];

const isExpired = (coupon: Coupon) => Boolean(coupon.expires_at) && new Date(coupon.expires_at as string) < new Date();
const isExhausted = (coupon: Coupon) => coupon.max_uses !== null && coupon.uses_count >= coupon.max_uses;
function stateOf(coupon: Coupon): CouponState {
  if (isExpired(coupon)) return "expired";
  if (isExhausted(coupon)) return "exhausted";
  return coupon.active ? "active" : "inactive";
}
/** Coupons run to the end of the chosen day (like the editor's expiry date). */
function endOfLocalDay(iso: string) {
  const day = new Date(iso);
  day.setHours(23, 59, 59, 0);
  return day.toISOString();
}
const discountText = (coupon: Coupon) => (coupon.discount_type === "percentage" ? `${coupon.discount_value}% off` : `${money.format(Number(coupon.discount_value))} off`);

function StateBadge({ state }: { state: CouponState }) {
  const meta = STATES.find((item) => item.id === state) ?? STATES[1];
  return <Badge className={cn("border text-[11px]", meta.tone)}>{meta.label}</Badge>;
}

export function AdminCoupons() {
  const [authState, setAuthState] = useState<"checking" | "allowed" | "denied">("checking");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingCoupon, setEditingCoupon] = useState<Coupon | null>(null);
  const [message, setMessage] = useState<CollectionMessage | null>(null);
  const [couponOrders, setCouponOrders] = useState<Record<string, CouponOrder[]>>({});
  const [couponOrdersLoading, setCouponOrdersLoading] = useState<Record<string, boolean>>({});

  const data = useCollectionData<Coupon>(async () => {
    if (authState !== "allowed") return [];
    const response = await apiFetch("/api/admin/coupons");
    return (response.coupons ?? []) as Coupon[];
  }, [authState]);
  const coupons = data.items;
  const rows: CouponRow[] = useMemo(() => coupons.map((coupon) => ({ ...coupon, state: stateOf(coupon) })), [coupons]);

  async function loadCouponOrders(couponId: string) {
    if (couponOrders[couponId] || couponOrdersLoading[couponId]) return;
    setCouponOrdersLoading((prev) => ({ ...prev, [couponId]: true }));
    try {
      const response = await apiFetch(`/api/admin/coupons/${couponId}/orders`);
      setCouponOrders((prev) => ({ ...prev, [couponId]: response.orders ?? [] }));
    } catch {
      setCouponOrders((prev) => ({ ...prev, [couponId]: [] }));
    } finally {
      setCouponOrdersLoading((prev) => ({ ...prev, [couponId]: false }));
    }
  }

  useEffect(() => {
    async function boot() {
      const profile = await getCurrentAdminProfile();
      if (!profile && process.env.NEXT_PUBLIC_SUPABASE_URL) {
        setAuthState("denied");
        return;
      }
      setAuthState("allowed");
    }
    boot();
  }, []);

  function openEditor(coupon: Coupon | null) {
    setEditingCoupon(coupon);
    setSheetOpen(true);
  }

  async function handleSave(couponData: Partial<Coupon>) {
    if (editingCoupon?.id) {
      await apiFetch("/api/admin/coupons", {
        method: "PATCH",
        body: JSON.stringify({ id: editingCoupon.id, ...couponData }),
      });
      setMessage({ text: "Coupon updated." });
    } else {
      await apiFetch("/api/admin/coupons", {
        method: "POST",
        body: JSON.stringify(couponData),
      });
      setMessage({ text: "Coupon created." });
    }
    setSheetOpen(false);
    setEditingCoupon(null);
    await data.reload();
  }

  const deleteCoupons = async (targets: Coupon[]) => {
    try {
      return await runEach(targets, (coupon) => apiFetch(`/api/admin/coupons?id=${coupon.id}`, { method: "DELETE" }), { verb: "Deleted", noun: ["coupon", "coupons"], label: (coupon) => coupon.code });
    } finally {
      await data.reload();
    }
  };

  async function handleDelete(coupon: Coupon) {
    if (!confirm(`Delete coupon "${coupon.code}"? This cannot be undone.`)) return;
    setMessage(await deleteCoupons([coupon]));
  }

  const setActive = async (targets: CouponRow[], active: boolean) => {
    const ids = targets.map((coupon) => coupon.id);
    data.setItems((list) => list.map((coupon) => (ids.includes(coupon.id) ? { ...coupon, active } : coupon)));
    try {
      const result = await runEach(
        targets,
        (coupon) => apiFetch("/api/admin/coupons", { method: "PATCH", body: JSON.stringify({ id: coupon.id, active }) }),
        { verb: active ? "Activated" : "Deactivated", noun: ["coupon", "coupons"], label: (coupon) => coupon.code },
      );
      const stuck = active ? targets.filter((coupon) => isExpired(coupon) || isExhausted(coupon)).length : 0;
      return stuck ? { ...result, text: `${result.text} ${stuck} still can't be used (expired or used up); edit the expiry date or max uses.` } : result;
    } finally {
      await data.reload();
    }
  };

  async function toggleActive(coupon: CouponRow) {
    setMessage(await setActive([coupon], !coupon.active));
  }

  // One field for many coupons (expiry, max uses): the PATCH route takes one coupon per call.
  const patchCoupons = async (targets: CouponRow[], patch: Partial<Coupon>, verb: string) => {
    try {
      return await runEach(targets, (coupon) => apiFetch("/api/admin/coupons", { method: "PATCH", body: JSON.stringify({ id: coupon.id, ...patch }) }), { verb, noun: ["coupon", "coupons"], label: (coupon) => coupon.code });
    } finally {
      await data.reload();
    }
  };

  const columns: CollectionColumn<CouponRow>[] = [
    {
      id: "code",
      label: "Code",
      sort: (coupon) => coupon.code,
      cell: (coupon) => (
        <div>
          <div className="font-mono text-sm font-semibold">{coupon.code}</div>
          {coupon.description && <div className="text-xs text-muted-foreground">{coupon.description}</div>}
        </div>
      ),
    },
    { id: "discount", label: "Discount", sort: (coupon) => Number(coupon.discount_value), cell: (coupon) => <Badge variant="outline">{discountText(coupon)}</Badge> },
    { id: "minimum", label: "Restrictions", sort: (coupon) => Number(coupon.min_order_total || 0), className: "text-xs text-muted-foreground", cell: (coupon) => (coupon.min_order_total ? `Min ${money.format(Number(coupon.min_order_total))}` : "No minimum") },
    {
      id: "uses",
      label: "Uses",
      sort: (coupon) => coupon.uses_count,
      className: "text-sm",
      cell: (coupon) => (
        <span className="whitespace-nowrap">
          {coupon.uses_count}{coupon.max_uses !== null ? ` / ${coupon.max_uses}` : ""}
          {isExhausted(coupon) && <Badge className="ml-2 border-red-500/20 bg-red-500/10 text-[10px] text-red-700 dark:text-red-300">Exhausted</Badge>}
        </span>
      ),
    },
    {
      id: "expires",
      label: "Expires",
      sort: (coupon) => coupon.expires_at,
      className: "text-sm whitespace-nowrap",
      cell: (coupon) =>
        coupon.expires_at ? (
          <span className={cn(isExpired(coupon) && "text-destructive")}>
            {new Date(coupon.expires_at).toLocaleDateString()}
            {isExpired(coupon) && " (expired)"}
          </span>
        ) : (
          "Never"
        ),
    },
    {
      id: "status",
      label: "Status",
      sort: (coupon) => STATES.findIndex((state) => state.id === coupon.state),
      cell: (coupon) => (
        <button
          onClick={(e) => { e.stopPropagation(); void toggleActive(coupon); }}
          title={coupon.active ? "Click to deactivate" : "Click to activate"}
          className={cn("rounded-full border px-2 py-0.5 text-xs font-medium transition-colors", coupon.active ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20" : "border-border bg-secondary text-muted-foreground hover:bg-accent")}
        >
          {coupon.active ? "Active" : "Inactive"}
        </button>
      ),
    },
    { id: "created", label: "Created", sort: (coupon) => coupon.created_at, className: "whitespace-nowrap text-muted-foreground", cell: (coupon) => new Date(coupon.created_at).toLocaleDateString() },
    {
      id: "actions",
      label: "Actions",
      hideLabel: true,
      className: "text-right",
      cell: (coupon) => (
        <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          <button aria-label={`Edit ${coupon.code}`} onClick={() => openEditor(coupon)} className="grid h-7 w-7 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"><Pencil className="h-3.5 w-3.5" /></button>
          <button aria-label={`Delete ${coupon.code}`} onClick={() => void handleDelete(coupon)} className="grid h-7 w-7 place-items-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive"><Trash2 className="h-3.5 w-3.5" /></button>
        </div>
      ),
    },
  ];

  const filters: CollectionFilter<CouponRow>[] = [
    ...STATES.map((state) => ({ id: `state-${state.id}`, label: state.label, group: "Status", test: (coupon: CouponRow) => coupon.state === state.id })),
    { id: "type-percentage", label: "Percentage", group: "Type", test: (coupon) => coupon.discount_type === "percentage" },
    { id: "type-fixed", label: "Fixed amount", group: "Type", test: (coupon) => coupon.discount_type !== "percentage" },
    { id: "expiring", label: "Expires in 30 days", icon: CalendarClock, test: (coupon) => !isExpired(coupon) && withinDays(coupon.expires_at, 30) },
    { id: "never-expires", label: "Never expires", test: (coupon) => !coupon.expires_at },
    { id: "minimum", label: "Has minimum order", test: (coupon) => Number(coupon.min_order_total || 0) > 0 },
    { id: "unused", label: "Never used", test: (coupon) => !coupon.uses_count },
  ];

  const boards: CollectionBoard<CouponRow>[] = [
    {
      id: "state",
      label: "Status",
      lanes: STATES.map((state) => ({ id: state.id, label: <StateBadge state={state.id} />, droppable: state.id === "active" || state.id === "inactive" })),
      lane: (coupon) => coupon.state,
      onMove: (targets, lane) => setActive(targets, lane === "active"),
    },
    {
      id: "type",
      label: "Discount type",
      lanes: [
        { id: "percentage", label: "Percentage" },
        { id: "fixed", label: "Fixed amount" },
      ],
      lane: (coupon) => (coupon.discount_type === "percentage" ? "percentage" : "fixed"),
    },
  ];

  const dates: CollectionDate<CouponRow>[] = [
    { id: "expires", label: "Expires", get: (coupon) => coupon.expires_at },
    { id: "created", label: "Created", get: (coupon) => coupon.created_at },
  ];

  const stats: CollectionStat<CouponRow>[] = [
    { id: "active", label: "Active", icon: CheckCircle2, tone: "good", filter: "state-active", value: (shown) => shown.filter((c) => c.state === "active").length, hint: (_shown, all) => `${all.length} coupons in all` },
    { id: "expiring", label: "Expiring in 30 days", icon: CalendarClock, tone: "warn", filter: "expiring", value: (shown) => shown.filter((c) => !isExpired(c) && withinDays(c.expires_at, 30)).length },
    { id: "expired", label: "Expired", icon: CalendarOff, tone: "bad", filter: "state-expired", value: (shown) => shown.filter((c) => c.state === "expired").length },
    { id: "used-up", label: "Used up", icon: Hash, filter: "state-exhausted", value: (shown) => shown.filter((c) => c.state === "exhausted").length, hint: () => "Reached max uses" },
    { id: "uses", label: "Total uses", icon: TrendingUp, value: (shown) => shown.reduce((sum, c) => sum + (c.uses_count || 0), 0), hint: (shown) => `${shown.filter((c) => !c.uses_count).length} never used` },
  ];

  const actions: CollectionAction<CouponRow>[] = [
    { label: "Edit", icon: Pencil, single: true, run: (targets) => openEditor(targets[0]) },
    {
      label: "Status",
      icon: Power,
      options: [
        { value: "active", label: "Activate" },
        { value: "inactive", label: "Deactivate" },
      ],
      pick: (targets, value) => setActive(targets, value === "active"),
    },
    {
      label: "Set expiry",
      icon: CalendarClock,
      when: { submit: "Set expiry", mode: "date", future: true, onSubmit: (targets, iso) => patchCoupons(targets, { expires_at: endOfLocalDay(iso) }, "Set expiry on") },
    },
    {
      label: "Max uses",
      icon: Hash,
      more: true,
      input: {
        placeholder: "Blank = unlimited",
        submit: "Set max uses",
        type: "number",
        min: 0,
        step: 1,
        validate: (value) => (!value.trim() || (Number.isInteger(Number(value)) && Number(value) > 0) ? null : "A whole number above zero, or blank for unlimited."),
        onSubmit: (targets, value) => patchCoupons(targets, { max_uses: value.trim() ? Number(value) : null }, value.trim() ? `Set max uses to ${value} on` : "Removed the use limit on"),
      },
    },
    {
      label: "Never expire",
      icon: CalendarOff,
      more: true,
      show: (targets) => targets.some((c) => c.expires_at),
      run: (targets) => patchCoupons(targets.filter((c) => c.expires_at), { expires_at: null }, "Removed the expiry on"),
    },
    {
      label: "Copy codes",
      icon: Copy,
      more: true,
      run: async (targets) => {
        await navigator.clipboard.writeText(targets.map((c) => c.code).join(", "));
        return `Copied ${targets.length} code${targets.length === 1 ? "" : "s"}.`;
      },
    },
    {
      label: "Export CSV",
      icon: Download,
      run: (targets) =>
        exportCsv(
          "coupons",
          targets,
          [
            ["code", (c) => c.code],
            ["description", (c) => c.description],
            ["discount_type", (c) => c.discount_type],
            ["discount_value", (c) => c.discount_value],
            ["min_order_total", (c) => c.min_order_total],
            ["max_uses", (c) => c.max_uses],
            ["uses_count", (c) => c.uses_count],
            ["expires_at", (c) => c.expires_at],
            ["active", (c) => c.active],
            ["status", (c) => c.state],
            ["created_at", (c) => c.created_at],
          ],
          ["coupon", "coupons"],
        ),
    },
    {
      label: "Delete",
      icon: Trash2,
      destructive: true,
      confirm: {
        title: (targets) => `Delete ${targets.length === 1 ? `coupon “${targets[0].code}”` : `${targets.length} coupons`}?`,
        description: "This cannot be undone. Orders that already used a coupon keep their discount.",
        confirmLabel: "Delete",
      },
      run: (targets) => deleteCoupons(targets),
    },
  ];

  return (
    <AdminShell crumb={["Coupons"]}>
      {() => (
        <>
          {authState === "checking" && <Card><CardContent className="p-5 text-sm text-muted-foreground">Checking admin access...</CardContent></Card>}
          {authState === "denied" && <Card className="border-red-500/30"><CardContent className="p-5"><div className="font-semibold text-red-600 dark:text-red-300">Admin access required</div><Button className="mt-4" asChild><a href="/login?redirect=/admin/coupons">Go to login</a></Button></CardContent></Card>}

          {authState === "allowed" && (
            <>
              <div className="mb-5 flex items-end justify-between gap-3">
                <div>
                  <h1 className="text-[25px] font-semibold tracking-tight">Coupon codes</h1>
                  <p className="mt-1 text-sm text-muted-foreground">Create and manage discount coupons for customers and manual orders.</p>
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" size="icon" aria-label="Refresh coupons" title="Refresh" onClick={() => void data.reload()} disabled={data.loading}>
                    <RefreshCw className={cn("h-4 w-4", data.loading && "animate-spin")} />
                  </Button>
                  <Button onClick={() => openEditor(null)}>
                    <Plus className="h-4 w-4" />Create coupon
                  </Button>
                </div>
              </div>


              <CollectionView<CouponRow>
                {...data.collection}
                items={rows}
                getId={(coupon) => coupon.id}
                title={(coupon) => coupon.code}
                subtitle={(coupon) => [discountText(coupon), coupon.description].filter(Boolean).join(" · ")}
                media={() => <IconTile icon={Tag} />}
                badge={(coupon) => <StateBadge state={coupon.state} />}
                meta={(coupon) => `${coupon.uses_count}${coupon.max_uses !== null ? ` / ${coupon.max_uses}` : ""} uses · ${coupon.expires_at ? `expires ${new Date(coupon.expires_at).toLocaleDateString()}` : "never expires"}`}
                columns={columns}
                defaultSort={{ id: "created", dir: "desc" }}
                searchText={(coupon) => [coupon.code, coupon.description, coupon.discount_type, coupon.state].filter(Boolean).join(" ")}
                filters={filters}
                stats={stats}
                boards={boards}
                dates={dates}
                actions={actions}
                preview={(coupon) => <CouponPreview coupon={coupon} orders={couponOrders[coupon.id]} loading={Boolean(couponOrdersLoading[coupon.id])} onLoad={() => void loadCouponOrders(coupon.id)} />}
                previewActions={(coupon, close) => (
                  <>
                    <Button variant="outline" size="sm" onClick={() => void toggleActive(coupon)}>
                      <Power className="h-4 w-4" /> {coupon.active ? "Deactivate" : "Activate"}
                    </Button>
                    <Button variant="outline" size="sm" className="text-destructive hover:text-destructive" onClick={() => { close(); void handleDelete(coupon); }}>
                      <Trash2 className="h-4 w-4" /> Delete
                    </Button>
                    <Button size="sm" onClick={() => { close(); openEditor(coupon); }}>
                      <Pencil className="h-4 w-4" /> Edit
                    </Button>
                  </>
                )}
                storageKey="admin-coupons"
                defaultView="table"
                noun={["coupon", "coupons"]}
                empty="No coupons yet. Create one to get started."
                message={message}
              />
            </>
          )}

        <Sheet open={sheetOpen} onOpenChange={(open) => { setSheetOpen(open); if (!open) setEditingCoupon(null); }}>
          <SheetContent className="overflow-y-auto sm:max-w-[480px]">
            <SheetHeader>
              <SheetTitle>{editingCoupon ? `Edit: ${editingCoupon.code}` : "Create coupon"}</SheetTitle>
              <SheetDescription>
                {editingCoupon ? "Update the coupon settings below." : "Add a new discount coupon for customers and manual orders."}
              </SheetDescription>
            </SheetHeader>
            <div className="mt-6">
              <CouponForm
                key={editingCoupon?.id ?? "new"}
                initial={editingCoupon || undefined}
                onSave={handleSave}
                onCancel={() => { setSheetOpen(false); setEditingCoupon(null); }}
              />
            </div>
          </SheetContent>
        </Sheet>
        </>
      )}
    </AdminShell>
  );
}

/** The coupon's settings and the orders that used it (loaded when the preview opens). */
function CouponPreview({ coupon, orders, loading, onLoad }: { coupon: CouponRow; orders: CouponOrder[] | undefined; loading: boolean; onLoad: () => void }) {
  useEffect(() => {
    if (!orders) onLoad();
    // Load once per coupon opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coupon.id]);

  return (
    <div className="space-y-4">
      <DetailList
        rows={[
          ["Code", <span key="code" className="font-mono font-semibold">{coupon.code}</span>],
          ["Status", <StateBadge key="state" state={coupon.state} />],
          ["Discount", discountText(coupon)],
          ["Minimum order", coupon.min_order_total ? money.format(Number(coupon.min_order_total)) : "No minimum"],
          ["Uses", `${coupon.uses_count}${coupon.max_uses !== null ? ` of ${coupon.max_uses}` : " (unlimited)"}`],
          ["Expires", coupon.expires_at ? new Date(coupon.expires_at).toLocaleDateString() : "Never"],
          ["Description", coupon.description || null],
          ["Created", new Date(coupon.created_at).toLocaleDateString()],
        ]}
      />
      <div>
        <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Orders using this coupon</div>
        {loading || !orders ? (
          <div className="text-sm text-muted-foreground">Loading orders...</div>
        ) : orders.length ? (
          <div className="space-y-1.5">
            {orders.map((order) => (
              <div key={order.id} className="flex items-center justify-between gap-3 rounded-lg border bg-background/60 px-3 py-2 text-sm">
                <div className="font-mono text-xs font-medium">#{order.order_number || order.id.slice(0, 8)}</div>
                <div className="min-w-0 flex-1 truncate text-muted-foreground">{order.customer_email || "Guest"}</div>
                <div className="text-xs text-emerald-600 dark:text-emerald-400">-{money.format(Number(order.discount_amount || 0))}</div>
                <Badge className={cn("border text-xs", order.payment_status === "paid" ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "border-border bg-secondary text-secondary-foreground")}>{human(order.payment_status)}</Badge>
                <div className="font-semibold">{money.format(Number(order.total || 0))}</div>
              </div>
            ))}
            <div className="pt-1 text-xs text-muted-foreground">
              Total discount given: {money.format(orders.reduce((s, o) => s + Number(o.discount_amount || 0), 0))}
              &nbsp;&bull;&nbsp;Revenue from these orders: {money.format(orders.filter((o) => o.payment_status === "paid").reduce((s, o) => s + Number(o.total || 0), 0))}
            </div>
          </div>
        ) : (
          <div className="text-sm text-muted-foreground">No orders have used this coupon yet.</div>
        )}
      </div>
    </div>
  );
}
