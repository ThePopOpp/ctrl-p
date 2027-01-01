"use client";

import { useEffect, useMemo, useState } from "react";
import { CalendarCheck, CalendarDays, CheckCircle2, CircleDot, Copy, DollarSign, Download, EyeOff, Hammer, Hourglass, LayoutTemplate, Pencil, Repeat, Save, XCircle } from "lucide-react";

import { getCurrentAdminProfile } from "@/lib/admin/admin-api";
import { FINANCE_ROLES, roleIn } from "@/lib/rbac/roles";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { DEFAULT_PRICING_RULES } from "@/lib/wall-studio/pricing";
import { WS_CATEGORIES, WS_CATEGORY_LABEL, WS_STYLES, type WsCategory } from "@/lib/wall-studio/types";
import {
  CollectionView,
  type CollectionAction,
  type CollectionColumn,
  type CollectionFilter,
  type CollectionStat,
} from "@/components/admin/collection/collection-view";
import { DetailList, IconTile } from "@/components/admin/collection/kit";
import { bulkMessage, exportCsv, forEachRow } from "@/components/admin/production/csv";
import { AdminShell } from "@/components/admin/shell/admin-shell";
import { WallStudioPriceCalculator } from "@/components/admin/wall-studio-price-calculator";

type Design = {
  id: string;
  slug: string;
  name: string;
  category: WsCategory;
  price_per_sqft: number | string;
  install_rate_per_sqft: number | string;
  accent_hex: string;
  blend_mode: string;
  repeat_pattern: boolean;
  active: boolean;
  style?: string | null;
  description?: string | null;
};

type RuleRow = { key: string; value: unknown; updated_at: string };

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

const RULE_FIELDS: { key: string; label: string; kind: "money" | "pct" | "number" | "int"; suffix?: string }[] = [
  { key: "min_sqft", label: "Minimum billed sq ft / panel", kind: "number" },
  { key: "height_ladder_threshold", label: "Ladder height threshold (ft)", kind: "number" },
  { key: "height_ladder_pct", label: "Ladder surcharge", kind: "pct" },
  { key: "height_lift_threshold", label: "Lift height threshold (ft)", kind: "number" },
  { key: "height_lift_pct", label: "Lift surcharge", kind: "pct" },
  { key: "height_lift_flat", label: "Lift flat fee", kind: "money" },
  { key: "exterior_pct", label: "Exterior surcharge", kind: "pct" },
  { key: "textured_pct", label: "Textured surface surcharge", kind: "pct" },
  { key: "repair_pct", label: "Needs-repair surcharge", kind: "pct" },
  { key: "repair_flat", label: "Needs-repair flat fee", kind: "money" },
  { key: "removal_per_sqft", label: "Removal", kind: "money", suffix: "/sq ft" },
  { key: "cleaning_per_sqft", label: "Cleaning & prep", kind: "money", suffix: "/sq ft" },
  { key: "obstacle_each", label: "Obstacle (each)", kind: "money" },
  { key: "access_flat", label: "Difficult access", kind: "money" },
  { key: "travel_free_miles", label: "Free travel radius (mi)", kind: "number" },
  { key: "travel_per_mile", label: "Travel beyond radius", kind: "money", suffix: "/mi" },
  { key: "rush_pct", label: "Rush surcharge", kind: "pct" },
  { key: "rush_window_days", label: "Rush window (days)", kind: "int" },
  { key: "service_floor", label: "Minimum service call", kind: "money" },
];

const BASE_RATE_CATS: WsCategory[] = WS_CATEGORIES.map((c) => c.value);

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


function toDisplay(kind: string, value: unknown): string {
  const n = Number(value ?? 0);
  return kind === "pct" ? String(Math.round(n * 1000) / 10) : String(n);
}
function fromDisplay(kind: string, str: string): number {
  const n = Number(str) || 0;
  if (kind === "pct") return n / 100;
  if (kind === "int") return Math.round(n);
  return n;
}

// Prices (per-sq-ft rates and pricing rules) are FINANCE_ROLES only; the API enforces it too.
const PRICES_ONLY = "Only admins can change Wall Studio prices.";

function DesignForm({ initial, onSave, onCancel, canEditPrice }: { initial: Design; onSave: (d: Partial<Design>) => Promise<void>; onCancel: () => void; canEditPrice: boolean }) {
  const [name, setName] = useState(initial.name);
  const [price, setPrice] = useState(String(initial.price_per_sqft));
  const [accent, setAccent] = useState(initial.accent_hex);
  const [blend, setBlend] = useState(initial.blend_mode);
  const [repeat, setRepeat] = useState(initial.repeat_pattern);
  const [active, setActive] = useState(initial.active);
  const [style, setStyle] = useState(initial.style ?? "");
  const [description, setDescription] = useState(initial.description ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit() {
    if (!(Number(price) >= 0)) { setError("Price must be a non-negative number."); return; }
    setSaving(true);
    setError("");
    try {
      await onSave({ name: name.trim(), ...(canEditPrice ? { price_per_sqft: Number(price) } : {}), accent_hex: accent, blend_mode: blend, repeat_pattern: repeat, active, style: style || null, description: description.trim() || null });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save design.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <div className="mb-1.5 text-xs font-medium text-muted-foreground">Name</div>
        <Input value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div>
        <div className="mb-1.5 text-xs font-medium text-muted-foreground">Description</div>
        <Input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={240} placeholder="One line shown on the design card" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <div className="mb-1.5 text-xs font-medium text-muted-foreground">Style</div>
          <Select value={style || "none"} onValueChange={(v) => setStyle(v === "none" ? "" : v)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">No style tag</SelectItem>
              {WS_STYLES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div>
          <div className="mb-1.5 text-xs font-medium text-muted-foreground">Price / sq ft ($)</div>
          <Input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" disabled={!canEditPrice} title={canEditPrice ? undefined : PRICES_ONLY} />
        </div>
        <div>
          <div className="mb-1.5 text-xs font-medium text-muted-foreground">Accent color</div>
          <Input type="color" value={accent} onChange={(e) => setAccent(e.target.value)} className="h-9 p-1" />
        </div>
        <div>
          <div className="mb-1.5 text-xs font-medium text-muted-foreground">Blend mode</div>
          <Select value={blend} onValueChange={setBlend}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="multiply">Multiply (shaded)</SelectItem>
              <SelectItem value="normal">Normal (flat)</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <div className="mb-1.5 text-xs font-medium text-muted-foreground">Pattern</div>
          <Select value={repeat ? "repeat" : "mural"} onValueChange={(v) => setRepeat(v === "repeat")}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="repeat">Repeating tile</SelectItem>
              <SelectItem value="mural">Mural (cover)</SelectItem>
            </SelectContent>
          </Select>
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
      </div>
      {error && <div className="rounded-lg border bg-background/35 p-3 text-sm text-destructive">{error}</div>}
      <div className="flex gap-2">
        <Button className="flex-1" onClick={submit} disabled={saving}>{saving ? "Saving..." : "Save design"}</Button>
        <Button variant="outline" onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}

// ─── Install requests (ws_bookings) ───────────────────────────────────────────

type InstallRequest = {
  id: string;
  ref: string;
  user_id: string | null;
  order_id: string | null;
  name: string;
  phone: string;
  email: string | null;
  address: string;
  project_type: string;
  notes: string | null;
  preferred_date: string;
  time_window: string;
  status: "requested" | "confirmed" | "completed" | "cancelled";
  created_at: string | null;
};

const REQUEST_STATUSES: InstallRequest["status"][] = ["requested", "confirmed", "completed", "cancelled"];
const REQUEST_NOUN: [string, string] = ["install request", "install requests"];
const DESIGN_NOUN: [string, string] = ["design", "designs"];
const CATEGORIES = Object.keys(WS_CATEGORY_LABEL) as WsCategory[];

const humanize = (value: string) => value.replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
const todayKey = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};
const fmtDay = (value: string | null) => (value ? new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" }).format(new Date(`${value.slice(0, 10)}T12:00:00`)) : "—");

function requestTone(status: string) {
  if (status === "confirmed") return "border-primary/20 bg-primary/15 text-lime-800 dark:text-lime-200";
  if (status === "completed") return "border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
  if (status === "cancelled") return "border-red-500/20 bg-red-500/10 text-red-700 dark:text-red-300";
  return "border-amber-500/20 bg-amber-500/10 text-amber-700 dark:text-amber-300";
}

function RequestBadge({ status }: { status: string }) {
  return <Badge className={cn("border", requestTone(status))}>{humanize(status)}</Badge>;
}

export function AdminWallStudio() {
  const [authState, setAuthState] = useState<"checking" | "allowed" | "denied">("checking");
  const [isFinance, setIsFinance] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [designs, setDesigns] = useState<Design[]>([]);
  const [designsError, setDesignsError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Design | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [tab, setTab] = useState<"requests" | "designs" | "calculator" | "pricing">("requests");

  const [requests, setRequests] = useState<InstallRequest[]>([]);
  const [requestsLoading, setRequestsLoading] = useState(true);
  const [requestsError, setRequestsError] = useState<string | null>(null);

  // pricing-rule editor state
  const [ruleValues, setRuleValues] = useState<Record<string, string>>({});
  const [baseRates, setBaseRates] = useState<Record<string, string>>({});
  const [savingRules, setSavingRules] = useState(false);

  useEffect(() => {
    async function boot() {
      const profile = await getCurrentAdminProfile();
      if (!profile && process.env.NEXT_PUBLIC_SUPABASE_URL) {
        setAuthState("denied");
        return;
      }
      setIsFinance(roleIn(profile?.role, FINANCE_ROLES));
      setAuthState("allowed");
      load();
      loadRequests();
    }
    boot();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function load() {
    setLoading(true);
    try {
      const data = await apiFetch("/api/admin/wall-studio");
      setDesigns(data.products ?? []);
      setDesignsError(null);
      const rows: RuleRow[] = data.rules ?? [];
      const map = new Map(rows.map((r) => [r.key, r.value]));
      const rv: Record<string, string> = {};
      for (const f of RULE_FIELDS) rv[f.key] = toDisplay(f.kind, map.get(f.key));
      setRuleValues(rv);
      const rates = (map.get("install_base_rates") ?? {}) as Record<string, number>;
      // A category with no stored rate yet shows the default, so saving never zeroes it.
      setBaseRates(Object.fromEntries(BASE_RATE_CATS.map((c) => [c, String(rates[c] ?? DEFAULT_PRICING_RULES.installBaseRates[c])])));
    } catch (err) {
      const text = err instanceof Error ? err.message : "Could not load Wall Studio.";
      setDesignsError(text);
      setNotice(text);
    } finally {
      setLoading(false);
    }
  }

  async function loadRequests() {
    setRequestsLoading(true);
    try {
      const data = await apiFetch("/api/admin/wall-studio/bookings");
      setRequests(data.bookings ?? []);
      setRequestsError(null);
    } catch (err) {
      setRequestsError(err instanceof Error ? err.message : "Could not load install requests.");
    } finally {
      setRequestsLoading(false);
    }
  }

  async function saveDesign(update: Partial<Design>) {
    if (!editing) return;
    await apiFetch("/api/admin/wall-studio", {
      method: "PATCH",
      body: JSON.stringify({ target: "product", id: editing.id, ...update }),
    });
    setNotice(`Updated ${editing.name}.`);
    setSheetOpen(false);
    setEditing(null);
    await load();
  }

  async function patchDesigns(rows: Design[], update: Partial<Design>, verb: string) {
    setDesigns((list) => list.map((d) => (rows.some((r) => r.id === d.id) ? { ...d, ...update } : d)));
    const result = await forEachRow(rows, (d) => apiFetch("/api/admin/wall-studio", { method: "PATCH", body: JSON.stringify({ target: "product", id: d.id, ...update }) }));
    await load();
    return bulkMessage(result, verb, DESIGN_NOUN);
  }

  async function setRequestStatus(rows: InstallRequest[], status: InstallRequest["status"], verb: string) {
    const changing = rows.filter((r) => r.status !== status);
    setRequests((list) => list.map((r) => (changing.some((c) => c.id === r.id) ? { ...r, status } : r)));
    const result = await forEachRow(changing, (r) => apiFetch("/api/admin/wall-studio/bookings", { method: "PATCH", body: JSON.stringify({ id: r.id, status }) }));
    await loadRequests();
    return bulkMessage(result, verb, REQUEST_NOUN);
  }

  async function saveRules() {
    setSavingRules(true);
    setNotice("");
    try {
      const patches = RULE_FIELDS.map((f) =>
        apiFetch("/api/admin/wall-studio", {
          method: "PATCH",
          body: JSON.stringify({ target: "rule", key: f.key, value: fromDisplay(f.kind, ruleValues[f.key] ?? "0") }),
        }),
      );
      patches.push(
        apiFetch("/api/admin/wall-studio", {
          method: "PATCH",
          body: JSON.stringify({
            target: "rule",
            key: "install_base_rates",
            value: Object.fromEntries(BASE_RATE_CATS.map((c) => [c, Number(baseRates[c]) || 0])),
          }),
        }),
      );
      await Promise.all(patches);
      setNotice("Installation pricing rules saved.");
      await load();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Could not save pricing rules.");
    } finally {
      setSavingRules(false);
    }
  }

  // ── Stats ──
  const today = todayKey();
  const openRequests = requests.filter((r) => r.status === "requested").length;

  const requestStats: CollectionStat<InstallRequest>[] = [
    { id: "new", label: "New requests", icon: Hourglass, tone: "warn", filter: "status-requested", value: (shown) => shown.filter((r) => r.status === "requested").length, hint: () => "Waiting to be confirmed" },
    { id: "upcoming", label: "Upcoming installs", icon: CalendarCheck, filter: "upcoming", value: (shown) => shown.filter((r) => r.status === "confirmed" && r.preferred_date >= today).length, hint: () => "Confirmed, today or later" },
    { id: "today", label: "Installs today", icon: CalendarDays, value: (shown) => shown.filter((r) => r.status === "confirmed" && r.preferred_date.slice(0, 10) === today).length },
    { id: "completed", label: "Completed", icon: CheckCircle2, tone: "good", filter: "status-completed", value: (shown) => shown.filter((r) => r.status === "completed").length, hint: (_shown, all) => `${all.length} requests all time` },
    { id: "cancelled", label: "Cancelled", icon: XCircle, filter: "status-cancelled", value: (shown) => shown.filter((r) => r.status === "cancelled").length },
  ];

  const designStats: CollectionStat<Design>[] = [
    { id: "active", label: "Active designs", icon: CheckCircle2, tone: "good", filter: "active", value: (shown, all) => `${shown.filter((d) => d.active).length} / ${all.length}` },
    { id: "inactive", label: "Inactive", icon: EyeOff, filter: "inactive", value: (shown) => shown.filter((d) => !d.active).length, hint: () => "Hidden from the studio" },
    { id: "repeat", label: "Repeating tiles", icon: Repeat, filter: "repeat", value: (shown) => shown.filter((d) => d.repeat_pattern).length },
    { id: "mural", label: "Murals", icon: LayoutTemplate, filter: "mural", value: (shown) => shown.filter((d) => !d.repeat_pattern).length },
  ];

  // ── Install requests collection ──
  const projectTypes = useMemo(() => [...new Set(requests.map((r) => r.project_type).filter(Boolean))].sort(), [requests]);
  const timeWindows = useMemo(() => [...new Set(requests.map((r) => r.time_window).filter(Boolean))], [requests]);

  const requestColumns: CollectionColumn<InstallRequest>[] = [
    { id: "date", label: "Preferred date", sort: (r) => r.preferred_date, className: "whitespace-nowrap", cell: (r) => <div>{fmtDay(r.preferred_date)}<div className="text-xs text-muted-foreground">{r.time_window}</div></div> },
    { id: "ref", label: "Ref", sort: (r) => r.ref, className: "font-mono text-xs", cell: (r) => r.ref },
    {
      id: "customer",
      label: "Customer",
      sort: (r) => r.name.toLowerCase(),
      cell: (r) => (
        <div className="min-w-0">
          <div className="truncate font-medium">{r.name}</div>
          <div className="truncate text-xs text-muted-foreground">{r.phone}{r.email ? ` · ${r.email}` : ""}</div>
        </div>
      ),
    },
    { id: "project", label: "Project", sort: (r) => r.project_type.toLowerCase(), cell: (r) => humanize(r.project_type) },
    { id: "address", label: "Address", sort: (r) => r.address.toLowerCase(), className: "min-w-[12rem]", cell: (r) => <span className="line-clamp-2 text-xs">{r.address}</span> },
    { id: "status", label: "Status", sort: (r) => REQUEST_STATUSES.indexOf(r.status), cell: (r) => <RequestBadge status={r.status} /> },
  ];

  const requestFilters: CollectionFilter<InstallRequest>[] = [
    { id: "upcoming", label: "Upcoming", group: "When", test: (r) => r.preferred_date >= today },
    { id: "past", label: "Past", group: "When", test: (r) => r.preferred_date < today },
    ...REQUEST_STATUSES.map((s) => ({ id: `status-${s}`, label: humanize(s), group: "Status", test: (r: InstallRequest) => r.status === s })),
    ...projectTypes.map((t) => ({ id: `project-${t}`, label: humanize(t), group: "Project", test: (r: InstallRequest) => r.project_type === t })),
    ...timeWindows.map((w) => ({ id: `window-${w}`, label: w, group: "Time window", test: (r: InstallRequest) => r.time_window === w })),
    { id: "linked-order", label: "Linked to an order", test: (r) => Boolean(r.order_id) },
  ];

  const requestActions: CollectionAction<InstallRequest>[] = [
    {
      label: "Status",
      icon: CircleDot,
      options: REQUEST_STATUSES.map((s) => ({ value: s, label: humanize(s) })),
      pick: (rows, value) => setRequestStatus(rows, value as InstallRequest["status"], `Set ${value} on`),
    },
    { label: "Confirm", icon: CheckCircle2, show: (rows) => rows.some((r) => r.status === "requested"), run: (rows) => setRequestStatus(rows.filter((r) => r.status === "requested"), "confirmed", "Confirmed") },
    { label: "Mark completed", icon: CheckCircle2, show: (rows) => rows.some((r) => r.status === "confirmed"), run: (rows) => setRequestStatus(rows.filter((r) => r.status === "confirmed"), "completed", "Completed") },
    {
      label: "Copy emails",
      icon: Copy,
      more: true,
      disabled: (rows) => (rows.some((r) => r.email) ? false : "None of these have an email address."),
      run: async (rows) => {
        const emails = [...new Set(rows.map((r) => r.email).filter(Boolean))];
        await navigator.clipboard.writeText(emails.join(", "));
        return `Copied ${emails.length} email address${emails.length === 1 ? "" : "es"}.`;
      },
    },
    {
      label: "Export CSV",
      icon: Download,
      run: (rows) =>
        exportCsv(
          "wall-studio-installs",
          rows,
          [
            ["ref", (r) => r.ref],
            ["status", (r) => r.status],
            ["preferred_date", (r) => r.preferred_date],
            ["time_window", (r) => r.time_window],
            ["name", (r) => r.name],
            ["phone", (r) => r.phone],
            ["email", (r) => r.email],
            ["address", (r) => r.address],
            ["project_type", (r) => r.project_type],
            ["notes", (r) => r.notes],
            ["created_at", (r) => r.created_at],
          ],
          REQUEST_NOUN,
        ),
    },
    {
      label: "Cancel",
      icon: XCircle,
      destructive: true,
      show: (rows) => rows.some((r) => r.status !== "cancelled"),
      confirm: {
        title: (rows) => (rows.length === 1 ? `Cancel install ${rows[0].ref}?` : `Cancel ${rows.length} install requests?`),
        description: "They stay on the list marked Cancelled. The customer isn't emailed from here.",
        confirmLabel: "Cancel installs",
      },
      run: (rows) => setRequestStatus(rows, "cancelled", "Cancelled"),
    },
  ];

  // ── Designs collection ──
  const designColumns: CollectionColumn<Design>[] = [
    {
      id: "name",
      label: "Design",
      sort: (d) => d.name.toLowerCase(),
      className: "min-w-[12rem]",
      cell: (d) => (
        <div className="flex items-center gap-2.5">
          <span className="h-6 w-6 shrink-0 rounded-md border" style={{ backgroundColor: d.accent_hex }} />
          <span className="font-medium">{d.name}</span>
        </div>
      ),
    },
    { id: "category", label: "Category", sort: (d) => CATEGORIES.indexOf(d.category), cell: (d) => <Badge variant="outline">{WS_CATEGORY_LABEL[d.category]}</Badge> },
    { id: "price", label: "Price / sq ft", sort: (d) => Number(d.price_per_sqft), className: "font-medium tabular-nums", cell: (d) => money.format(Number(d.price_per_sqft)) },
    { id: "install", label: "Install / sq ft", sort: (d) => Number(d.install_rate_per_sqft), className: "tabular-nums text-muted-foreground", cell: (d) => money.format(Number(d.install_rate_per_sqft)) },
    { id: "blend", label: "Blend", sort: (d) => d.blend_mode, className: "text-xs text-muted-foreground", cell: (d) => d.blend_mode },
    { id: "pattern", label: "Pattern", sort: (d) => (d.repeat_pattern ? 0 : 1), className: "text-xs text-muted-foreground", cell: (d) => (d.repeat_pattern ? "Repeating tile" : "Mural") },
    {
      id: "status",
      label: "Status",
      sort: (d) => (d.active ? 0 : 1),
      cell: (d) => (
        <button
          onClick={(e) => {
            e.stopPropagation();
            void patchDesigns([d], { active: !d.active }, d.active ? "Deactivated" : "Activated");
          }}
          className={cn("rounded-full border px-2 py-0.5 text-xs font-medium transition-colors", d.active ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300" : "border-border bg-secondary text-muted-foreground hover:bg-accent")}
        >
          {d.active ? "Active" : "Inactive"}
        </button>
      ),
    },
  ];

  const designActions: CollectionAction<Design>[] = [
    { label: "Edit", icon: Pencil, single: true, run: (rows) => { setEditing(rows[0]); setSheetOpen(true); } },
    {
      label: "Status",
      icon: CircleDot,
      options: [
        { value: "active", label: "Set active" },
        { value: "inactive", label: "Set inactive" },
      ],
      pick: (rows, value) => patchDesigns(rows, { active: value === "active" }, value === "active" ? "Activated" : "Deactivated"),
    },
    {
      label: "Price / sq ft",
      icon: DollarSign,
      show: () => isFinance,
      input: {
        placeholder: "6.50",
        submit: "Set price",
        type: "number",
        min: 0,
        step: "any",
        initial: (rows) => {
          const set = new Set(rows.map((d) => String(Number(d.price_per_sqft))));
          return set.size === 1 ? [...set][0] : "";
        },
        validate: (v) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? null : "A non-negative number."),
        onSubmit: (rows, value) => patchDesigns(rows, { price_per_sqft: Number(value) }, `Set ${money.format(Number(value))}/sq ft on`),
      },
    },
    {
      label: "Export CSV",
      icon: Download,
      more: true,
      run: (rows) =>
        exportCsv(
          "wall-studio-designs",
          rows,
          [
            ["id", (d) => d.id],
            ["slug", (d) => d.slug],
            ["name", (d) => d.name],
            ["category", (d) => d.category],
            ["price_per_sqft", (d) => d.price_per_sqft],
            ["install_rate_per_sqft", (d) => d.install_rate_per_sqft],
            ["accent_hex", (d) => d.accent_hex],
            ["blend_mode", (d) => d.blend_mode],
            ["repeat_pattern", (d) => d.repeat_pattern],
            ["active", (d) => d.active],
          ],
          DESIGN_NOUN,
        ),
    },
  ];

  return (
    <AdminShell crumb={["Wall Studio"]}>
      {() => (
        <>
          {authState === "checking" && <Card><CardContent className="p-5 text-sm text-muted-foreground">Checking admin access...</CardContent></Card>}
          {authState === "denied" && <Card className="border-red-500/30"><CardContent className="p-5"><div className="font-semibold text-red-600 dark:text-red-300">Admin access required</div><Button className="mt-4" asChild><a href="/login?redirect=/admin/wall-studio">Go to login</a></Button></CardContent></Card>}

          {authState === "allowed" && (
            <>
              <div className="mb-5">
                <h1 className="text-[25px] font-semibold tracking-tight">Wall Studio</h1>
                <p className="mt-1 text-sm text-muted-foreground">Schedule install requests, set per-square-foot pricing for each design, and tune the installation pricing variables.</p>
              </div>


              {notice && <div className="mb-4 rounded-lg border bg-secondary/35 px-3 py-2 text-sm text-muted-foreground">{notice}</div>}

              <div className="mb-4 flex flex-wrap items-center gap-2">
                {([
                  ["requests", "Install requests"],
                  ["designs", "Designs & pricing"],
                  ["calculator", "Price calculator"],
                  ["pricing", "Installation pricing"],
                ] as const).map(([id, label]) => (
                  <Button key={id} size="sm" variant={tab === id ? "default" : "outline"} onClick={() => setTab(id)}>
                    {label}
                    {id === "requests" && openRequests > 0 && <span className="ml-1 rounded-full bg-amber-500/20 px-1.5 text-[10px] font-semibold">{openRequests}</span>}
                  </Button>
                ))}
              </div>

              {tab === "requests" && (
                <CollectionView<InstallRequest>
                  items={requests}
                  loading={requestsLoading && !requests.length}
                  error={requestsError}
                  onRetry={() => void loadRequests()}
                  getId={(r) => r.id}
                  title={(r) => `${r.name} · ${humanize(r.project_type)}`}
                  subtitle={(r) => `${fmtDay(r.preferred_date)} · ${r.time_window} · ${r.address}`}
                  media={() => <IconTile icon={Hammer} />}
                  badge={(r) => <RequestBadge status={r.status} />}
                  meta={(r) => <span><span className="font-mono">{r.ref}</span> · {r.phone}</span>}
                  columns={requestColumns}
                  sorts={[{ id: "created", label: "Requested on", get: (r) => r.created_at }]}
                  defaultSort={{ id: "date", dir: "asc" }}
                  searchText={(r) => [r.ref, r.name, r.phone, r.email, r.address, r.project_type, r.notes, r.status, r.time_window].filter(Boolean).join(" ")}
                  filters={requestFilters}
                  stats={requestStats}
                  boards={[
                    {
                      id: "status",
                      label: "Status",
                      lanes: REQUEST_STATUSES.map((s) => ({ id: s, label: <RequestBadge status={s} /> })),
                      lane: (r) => r.status,
                      onMove: (rows, lane) => setRequestStatus(rows, lane as InstallRequest["status"], `Moved to ${lane}:`),
                    },
                  ]}
                  dates={[
                    { id: "preferred", label: "Preferred date", get: (r) => r.preferred_date },
                    { id: "created", label: "Requested on", get: (r) => r.created_at },
                  ]}
                  map={{
                    getLocation: (r) => (r.address ? { address: r.address, label: `${r.ref} · ${r.name} · ${fmtDay(r.preferred_date)}` } : null),
                    color: (r) => (r.status === "requested" ? "#f59e0b" : r.status === "cancelled" ? "#ef4444" : r.status === "completed" ? "#10b981" : undefined),
                  }}
                  actions={requestActions}
                  preview={(r) => (
                    <div className="space-y-4">
                      <DetailList
                        rows={[
                          ["Ref", <span key="ref" className="font-mono">{r.ref}</span>],
                          ["Status", <RequestBadge key="status" status={r.status} />],
                          ["Preferred", `${fmtDay(r.preferred_date)} · ${r.time_window}`],
                          ["Project", humanize(r.project_type)],
                          ["Customer", r.name],
                          ["Phone", <a key="phone" href={`tel:${r.phone}`} className="text-primary hover:underline">{r.phone}</a>],
                          ["Email", r.email ? <a key="email" href={`mailto:${r.email}`} className="text-primary hover:underline">{r.email}</a> : null],
                          ["Address", <a key="address" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(r.address)}`} target="_blank" rel="noreferrer" className="text-primary hover:underline">{r.address}</a>],
                          ["Notes", r.notes || null],
                          ["Requested", r.created_at ? new Date(r.created_at).toLocaleString() : null],
                        ]}
                      />
                    </div>
                  )}
                  previewActions={(r, close) => (
                    <>
                      {r.status === "requested" && (
                        <Button size="sm" onClick={async () => { setNotice((await setRequestStatus([r], "confirmed", "Confirmed")).text); close(); }}>
                          <CheckCircle2 className="h-4 w-4" /> Confirm
                        </Button>
                      )}
                      {r.status === "confirmed" && (
                        <Button size="sm" onClick={async () => { setNotice((await setRequestStatus([r], "completed", "Completed")).text); close(); }}>
                          <CheckCircle2 className="h-4 w-4" /> Mark completed
                        </Button>
                      )}
                    </>
                  )}
                  storageKey="admin-wall-studio-installs"
                  defaultView="board"
                  noun={REQUEST_NOUN}
                  empty="No install requests yet. They arrive from the Wall Studio booking form."
                />
              )}

              {tab === "designs" && (
                <CollectionView<Design>
                  items={designs}
                  loading={loading && !designs.length}
                  error={designsError}
                  onRetry={() => void load()}
                  getId={(d) => d.id}
                  title={(d) => d.name}
                  subtitle={(d) => `${WS_CATEGORY_LABEL[d.category]} · ${money.format(Number(d.price_per_sqft))}/sq ft`}
                  media={(d) => <span className="h-9 w-9 shrink-0 rounded-lg border" style={{ backgroundColor: d.accent_hex }} />}
                  cardMedia={(d) => (
                    <div className="flex h-full w-full items-end p-3" style={{ backgroundColor: d.accent_hex }}>
                      <span className="rounded-full bg-background/90 px-2 py-0.5 text-[11px] font-semibold shadow-sm">{money.format(Number(d.price_per_sqft))}/sq ft</span>
                    </div>
                  )}
                  badge={(d) => (
                    <>
                      <Badge variant="outline">{WS_CATEGORY_LABEL[d.category]}</Badge>
                      {!d.active && <Badge className="bg-secondary text-secondary-foreground">Inactive</Badge>}
                    </>
                  )}
                  meta={(d) => [d.style, d.repeat_pattern ? "Repeating tile" : "Mural", d.blend_mode].filter(Boolean).join(" · ")}
                  columns={designColumns}
                  defaultSort={{ id: "category", dir: "asc" }}
                  searchText={(d) => [d.name, d.slug, WS_CATEGORY_LABEL[d.category], d.style ?? "", d.description ?? "", d.blend_mode].join(" ")}
                  filters={[
                    { id: "active", label: "Active", group: "Status", test: (d) => d.active },
                    { id: "inactive", label: "Inactive", group: "Status", test: (d) => !d.active },
                    ...CATEGORIES.map((c) => ({ id: `cat-${c}`, label: WS_CATEGORY_LABEL[c], group: "Category", test: (d: Design) => d.category === c })),
                    { id: "repeat", label: "Repeating tile", group: "Pattern", test: (d) => d.repeat_pattern },
                    { id: "mural", label: "Mural", group: "Pattern", test: (d) => !d.repeat_pattern },
                  ]}
                  stats={designStats}
                  boards={[
                    {
                      id: "status",
                      label: "Status",
                      lanes: [
                        { id: "active", label: "Active" },
                        { id: "inactive", label: <span className="text-muted-foreground">Inactive</span> },
                      ],
                      lane: (d) => (d.active ? "active" : "inactive"),
                      onMove: (rows, lane) => patchDesigns(rows, { active: lane === "active" }, lane === "active" ? "Activated" : "Deactivated"),
                    },
                    {
                      // The API can't change a design's category: view-only.
                      id: "category",
                      label: "Category",
                      lanes: CATEGORIES.map((c) => ({ id: c, label: WS_CATEGORY_LABEL[c], droppable: false })),
                      lane: (d) => d.category,
                    },
                  ]}
                  actions={designActions}
                  onOpen={(d) => { setEditing(d); setSheetOpen(true); }}
                  storageKey="admin-wall-studio-designs"
                  urlPrefix="d_"
                  defaultView="table"
                  noun={DESIGN_NOUN}
                  empty={<span className="flex flex-col items-center gap-2"><LayoutTemplate className="h-6 w-6" />No designs yet.</span>}
                />
              )}

              {tab === "calculator" && (
                <WallStudioPriceCalculator
                  designs={designs}
                  onApply={async (rows, price) => {
                    if (!isFinance) {
                      setNotice(PRICES_ONLY);
                      return { text: PRICES_ONLY, error: true };
                    }
                    const ids = new Set(rows.map((r) => r.id));
                    const msg = await patchDesigns(designs.filter((d) => ids.has(d.id)), { price_per_sqft: price }, `Set ${money.format(price)}/sq ft on`);
                    setNotice(msg.text);
                    return msg;
                  }}
                />
              )}

              {tab === "pricing" && (
                loading ? (
                  <Card><CardContent className="p-5 text-sm text-muted-foreground">Loading…</CardContent></Card>
                ) : (
                  <Card>
                    <CardHeader className="pb-3">
                      <CardTitle className="text-base">Installation pricing variables</CardTitle>
                      <CardDescription>Base labor rates per material plus the surcharge, adder, travel, rush, and minimum rules used to quote installation.</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-5">
                      <div>
                        <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Base labor rate ($/sq ft)</div>
                        <div className="grid gap-3 sm:grid-cols-3">
                          {BASE_RATE_CATS.map((c) => (
                            <div key={c}>
                              <div className="mb-1.5 text-xs font-medium text-muted-foreground">{WS_CATEGORY_LABEL[c]}</div>
                              <Input value={baseRates[c] ?? ""} onChange={(e) => setBaseRates((p) => ({ ...p, [c]: e.target.value }))} inputMode="decimal" />
                            </div>
                          ))}
                        </div>
                      </div>
                      <div>
                        <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Surcharges, adders &amp; limits</div>
                        <div className="grid gap-3 sm:grid-cols-3">
                          {RULE_FIELDS.map((f) => (
                            <div key={f.key}>
                              <div className="mb-1.5 text-xs font-medium text-muted-foreground">
                                {f.label}
                                {f.kind === "pct" ? " (%)" : f.kind === "money" ? ` ($${f.suffix ?? ""})` : ""}
                              </div>
                              <Input value={ruleValues[f.key] ?? ""} onChange={(e) => setRuleValues((p) => ({ ...p, [f.key]: e.target.value }))} inputMode="decimal" />
                            </div>
                          ))}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-3">
                        <Button onClick={saveRules} disabled={savingRules || !isFinance}>
                          <Save className="h-4 w-4" />{savingRules ? "Saving…" : "Save pricing rules"}
                        </Button>
                        {!isFinance && <span className="text-xs text-muted-foreground">{PRICES_ONLY}</span>}
                      </div>
                    </CardContent>
                  </Card>
                )
              )}
            </>
          )}

        <Sheet open={sheetOpen} onOpenChange={(open) => { setSheetOpen(open); if (!open) setEditing(null); }}>
          <SheetContent className="overflow-y-auto sm:max-w-[440px]">
            <SheetHeader>
              <SheetTitle>{editing ? `Edit: ${editing.name}` : "Edit design"}</SheetTitle>
              <SheetDescription>Update pricing and appearance. Installation labor rate is set by category in Installation pricing.</SheetDescription>
            </SheetHeader>
            <div className="mt-6">
              {editing && <DesignForm initial={editing} canEditPrice={isFinance} onSave={saveDesign} onCancel={() => { setSheetOpen(false); setEditing(null); }} />}
            </div>
          </SheetContent>
        </Sheet>
        </>
      )}
    </AdminShell>
  );
}
