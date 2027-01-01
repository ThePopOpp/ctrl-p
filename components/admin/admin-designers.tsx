"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Loader2, Pencil, Plus, Trash2, User, X, CalendarDays, CalendarClock, DollarSign, Check, Download, ExternalLink, Inbox, ThumbsDown, UserCheck, UserX, Hourglass } from "lucide-react";

import { getCurrentAdminProfile } from "@/lib/admin/admin-api";
import { FINANCE_ROLES, roleIn } from "@/lib/rbac/roles";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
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

// ─── Types ────────────────────────────────────────────────────────────────────

type DaySchedule = { enabled: boolean; start: string; end: string };
type WeeklySchedule = Record<string, DaySchedule>;

type Designer = {
  id: string;
  name: string;
  title: string;
  bio: string | null;
  avatar_url: string | null;
  hourly_rate: number;
  specialties: string[];
  is_active: boolean;
  weekly_schedule: WeeklySchedule;
  sort_order: number;
  created_at: string;
  // Self-service applications (/designers/apply)
  user_id?: string | null;
  application_status?: "pending" | "approved" | "rejected" | null;
  portfolio_url?: string | null;
  application_note?: string | null;
  applied_at?: string | null;
};

const isPending = (d: Designer) => d.application_status === "pending";
const isRejected = (d: Designer) => d.application_status === "rejected";

type DesignerBooking = {
  id: string;
  status: string;
  start_time: string;
  end_time: string;
  total_price: number;
  customer_first_name: string;
  customer_last_name: string;
  customer_email: string;
};

const DAYS: { key: string; label: string }[] = [
  { key: "mon", label: "Monday" },
  { key: "tue", label: "Tuesday" },
  { key: "wed", label: "Wednesday" },
  { key: "thu", label: "Thursday" },
  { key: "fri", label: "Friday" },
  { key: "sat", label: "Saturday" },
  { key: "sun", label: "Sunday" },
];

const DEFAULT_SCHEDULE: WeeklySchedule = {
  mon: { enabled: true,  start: "09:00", end: "17:00" },
  tue: { enabled: true,  start: "09:00", end: "17:00" },
  wed: { enabled: true,  start: "09:00", end: "17:00" },
  thu: { enabled: true,  start: "09:00", end: "17:00" },
  fri: { enabled: true,  start: "09:00", end: "16:00" },
  sat: { enabled: false, start: "09:00", end: "13:00" },
  sun: { enabled: false, start: "09:00", end: "13:00" },
};

const BOOKING_STATUS_COLORS: Record<string, string> = {
  pending_payment: "bg-amber-500/15 text-amber-700 dark:text-amber-200",
  confirmed:       "bg-emerald-500/15 text-emerald-700 dark:text-emerald-200",
  in_progress:     "bg-blue-500/15 text-blue-700 dark:text-blue-200",
  completed:       "bg-secondary text-secondary-foreground",
  canceled:        "bg-red-500/15 text-red-700 dark:text-red-200",
  rescheduled:     "bg-secondary text-secondary-foreground",
  no_show:         "bg-red-500/15 text-red-700 dark:text-red-200",
};

function human(s: string) {
  return s.replace(/_/g, " ").replace(/\b\w/g, (l) => l.toUpperCase());
}

function fmtMoney(n: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);
}

function fmtDate(s: string) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Phoenix",
    weekday: "short", month: "short", day: "numeric",
    hour: "numeric", minute: "2-digit",
  }).format(new Date(s));
}

// ─── Auth helpers ─────────────────────────────────────────────────────────────

async function adminFetch(path: string, init?: RequestInit) {
  const db = getSupabaseBrowserClient();
  const session = await db?.auth.getSession();
  const token = session?.data.session?.access_token;
  if (!token) throw new Error("Sign in to continue.");
  const res = await fetch(path, {
    ...init,
    headers: {
      ...(init?.headers ?? {}),
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
    },
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(payload.error ?? "Request failed.");
  return payload;
}

// ─── Application review ───────────────────────────────────────────────────────

function ApplicationPanel({ designer, onReview, saving }: { designer: Designer; onReview: (decision: "approve" | "reject") => void; saving: boolean }) {
  const status = designer.application_status;
  return (
    <div className={cn("mb-5 rounded-xl border p-4 text-sm", status === "pending" ? "border-amber-500/40 bg-amber-500/5" : "bg-secondary/30")}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="font-semibold">Designer application</div>
        <Badge className={cn("text-[10px]", status === "pending" ? "bg-amber-500/15 text-amber-700 dark:text-amber-200" : status === "rejected" ? "bg-red-500/15 text-red-700 dark:text-red-200" : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-200")}>
          {status === "pending" ? "Waiting for review" : human(status ?? "approved")}
        </Badge>
      </div>
      <DetailList
        rows={[
          ["Applied", designer.applied_at ? fmtDate(designer.applied_at) : "—"],
          ["Portfolio", designer.portfolio_url ? (
            <a key="pf" href={designer.portfolio_url} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-primary hover:underline">
              {designer.portfolio_url.replace(/^https?:\/\//, "").slice(0, 48)}<ExternalLink className="h-3 w-3" />
            </a>
          ) : "—"],
          ["Requested rate", `${fmtMoney(Number(designer.hourly_rate))}/hr`],
        ]}
      />
      {designer.application_note && <p className="mt-3 whitespace-pre-line rounded-lg bg-background/70 p-3 text-xs text-muted-foreground">{designer.application_note}</p>}
      {status !== "approved" && (
        <div className="mt-3 flex gap-2">
          <Button size="sm" disabled={saving} onClick={() => onReview("approve")}><Check className="mr-1.5 h-4 w-4" />Approve &amp; publish</Button>
          {status === "pending" && <Button size="sm" variant="outline" disabled={saving} onClick={() => onReview("reject")}><ThumbsDown className="mr-1.5 h-4 w-4" />Reject</Button>}
        </div>
      )}
      <p className="mt-2 text-[11px] text-muted-foreground">Approving makes the profile bookable and gives the applicant&apos;s account the designer role.</p>
    </div>
  );
}

// ─── Designer form ────────────────────────────────────────────────────────────

function DesignerForm({
  initial,
  onSave,
  onCancel,
  saving,
}: {
  initial?: Designer | null;
  onSave: (data: Partial<Designer>) => void;
  onCancel: () => void;
  saving: boolean;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [title, setTitle] = useState(initial?.title ?? "Graphic Designer");
  const [bio, setBio] = useState(initial?.bio ?? "");
  const [avatarUrl, setAvatarUrl] = useState(initial?.avatar_url ?? "");
  const [hourlyRate, setHourlyRate] = useState(String(initial?.hourly_rate ?? 100));
  const [specialtiesStr, setSpecialtiesStr] = useState(
    (initial?.specialties ?? []).join(", ")
  );
  const [isActive, setIsActive] = useState(initial?.is_active !== false);
  const [sortOrder, setSortOrder] = useState(String(initial?.sort_order ?? 100));
  const [schedule, setSchedule] = useState<WeeklySchedule>(
    initial?.weekly_schedule ?? DEFAULT_SCHEDULE
  );

  function handleScheduleChange(dayKey: string, field: keyof DaySchedule, value: string | boolean) {
    setSchedule((prev) => ({
      ...prev,
      [dayKey]: { ...prev[dayKey], [field]: value },
    }));
  }

  function handleSubmit() {
    if (!name.trim()) return;
    onSave({
      name: name.trim(),
      title: title.trim() || "Graphic Designer",
      bio: bio.trim() || null,
      avatar_url: avatarUrl.trim() || null,
      hourly_rate: Math.max(0, Number(hourlyRate) || 100),
      specialties: specialtiesStr.split(",").map((s) => s.trim()).filter(Boolean),
      is_active: isActive,
      weekly_schedule: schedule,
      sort_order: Number(sortOrder) || 100,
    });
  }

  return (
    <div className="space-y-5 p-1">
      {/* Basic info */}
      <div className="space-y-3">
        <div>
          <label className="mb-1 block text-xs font-medium text-muted-foreground">Full name *</label>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Jane Smith" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-muted-foreground">Job title</label>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Senior Graphic Designer" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-muted-foreground">Bio</label>
          <Textarea
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="Short description shown to customers when booking…"
            rows={3}
            className="resize-none"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-muted-foreground">Avatar URL</label>
          <Input value={avatarUrl} onChange={(e) => setAvatarUrl(e.target.value)} placeholder="https://…" />
        </div>
      </div>

      {/* Rate */}
      <div className="rounded-xl border bg-secondary/30 p-4">
        <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
          <DollarSign className="h-4 w-4" />
          Hourly Rate
        </div>
        <div className="flex items-center gap-2">
          <span className="text-lg font-bold text-muted-foreground">$</span>
          <Input
            type="number"
            min={0}
            step={5}
            value={hourlyRate}
            onChange={(e) => setHourlyRate(e.target.value)}
            className="w-28 text-lg font-bold"
          />
          <span className="text-sm text-muted-foreground">/ hour</span>
        </div>
        <p className="mt-1.5 text-xs text-muted-foreground">
          This rate is locked in at the time of booking and shown to customers during checkout.
        </p>
      </div>

      {/* Specialties */}
      <div>
        <label className="mb-1 block text-xs font-medium text-muted-foreground">
          Specialties <span className="font-normal">(comma-separated)</span>
        </label>
        <Input
          value={specialtiesStr}
          onChange={(e) => setSpecialtiesStr(e.target.value)}
          placeholder="Banners, Signs, Vehicle Wraps, Logos"
        />
      </div>

      {/* Availability schedule */}
      <div>
        <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
          <CalendarDays className="h-4 w-4" />
          Weekly Availability
        </div>
        <div className="space-y-2">
          {DAYS.map(({ key, label }) => {
            const day = schedule[key] ?? { enabled: false, start: "09:00", end: "17:00" };
            return (
              <div key={key} className="flex items-center gap-3">
                <button
                  onClick={() => handleScheduleChange(key, "enabled", !day.enabled)}
                  className={cn(
                    "flex h-5 w-5 shrink-0 items-center justify-center rounded border-2 transition-colors",
                    day.enabled ? "border-primary bg-primary" : "border-border"
                  )}
                >
                  {day.enabled && <Check className="h-3 w-3 text-primary-foreground" />}
                </button>
                <span className={cn("w-24 text-xs font-medium", !day.enabled && "text-muted-foreground")}>
                  {label}
                </span>
                {day.enabled ? (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="time"
                      value={day.start}
                      onChange={(e) => handleScheduleChange(key, "start", e.target.value)}
                      className="h-7 rounded border bg-background px-2 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
                    />
                    <span className="text-xs text-muted-foreground">to</span>
                    <input
                      type="time"
                      value={day.end}
                      onChange={(e) => handleScheduleChange(key, "end", e.target.value)}
                      className="h-7 rounded border bg-background px-2 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
                    />
                  </div>
                ) : (
                  <span className="text-xs text-muted-foreground">Unavailable</span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Meta */}
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setIsActive(!isActive)}
            className={cn(
              "flex h-5 w-5 items-center justify-center rounded border-2 transition-colors",
              isActive ? "border-primary bg-primary" : "border-border"
            )}
          >
            {isActive && <Check className="h-3 w-3 text-primary-foreground" />}
          </button>
          <label className="text-sm">Active (visible to customers)</label>
        </div>
        <div className="flex items-center gap-2">
          <label className="text-xs text-muted-foreground">Sort order</label>
          <Input
            type="number"
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value)}
            className="h-7 w-16 text-xs"
          />
        </div>
      </div>

      {/* Actions */}
      <div className="flex gap-2 pt-1">
        <Button
          className="flex-1"
          disabled={saving || !name.trim()}
          onClick={handleSubmit}
        >
          {saving ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Saving…</> : "Save designer"}
        </Button>
        <Button variant="outline" onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

type SessionBooking = DesignerBooking & { designer_id?: string | null; designer_profiles?: { id?: string; name: string; avatar_url?: string | null } | null; created_at?: string | null };

const DESIGNER_NOUN: [string, string] = ["designer", "designers"];
const SESSION_NOUN: [string, string] = ["session", "sessions"];
const SESSION_STATUSES = ["pending_payment", "confirmed", "in_progress", "completed", "rescheduled", "canceled", "no_show"];
const workingDays = (d: Designer) => DAYS.filter(({ key }) => d.weekly_schedule?.[key]?.enabled).length;

function Avatar({ designer, size = "sm" }: { designer: Designer; size?: "sm" | "lg" }) {
  if (designer.avatar_url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={designer.avatar_url} alt={designer.name} className={size === "lg" ? "h-full w-full object-cover" : "h-9 w-9 shrink-0 rounded-full object-cover"} />;
  }
  return size === "lg" ? (
    <div className="flex h-full w-full items-center justify-center bg-secondary text-muted-foreground"><User className="h-10 w-10 opacity-60" /></div>
  ) : (
    <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-secondary text-muted-foreground"><User className="h-4 w-4" /></div>
  );
}

function WeekStrip({ designer }: { designer: Designer }) {
  return (
    <div className="flex flex-wrap gap-1">
      {DAYS.map(({ key, label }) => {
        const day = designer.weekly_schedule?.[key];
        return (
          <span
            key={key}
            title={day?.enabled ? `${day.start}–${day.end}` : "Unavailable"}
            className={cn("rounded px-1.5 py-0.5 text-[10px] font-medium", day?.enabled ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "bg-secondary text-muted-foreground")}
          >
            {label.slice(0, 3)}
          </span>
        );
      })}
    </div>
  );
}

export function AdminDesigners() {
  const [authState, setAuthState] = useState<"checking" | "allowed" | "denied">("checking");
  const [designers, setDesigners] = useState<Designer[]>([]);
  const [bookings, setBookings] = useState<SessionBooking[]>([]);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<Designer | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [view, setView] = useState<"roster" | "bookings">("roster");
  // Session totals and revenue are money: finance roles only.
  const [canSeeMoney, setCanSeeMoney] = useState(false);

  async function load() {
    const profile = await getCurrentAdminProfile();
    if (!profile && process.env.NEXT_PUBLIC_SUPABASE_URL) {
      setAuthState("denied");
      return;
    }
    setCanSeeMoney(roleIn(profile?.role, FINANCE_ROLES));
    setAuthState("allowed");
    setLoading(true);
    try {
      const [dRes, bRes] = await Promise.all([
        adminFetch("/api/admin/designers?all=true"),
        adminFetch("/api/designer-bookings?limit=100"),
      ]);
      setDesigners(dRes.designers ?? []);
      setBookings(bRes.bookings ?? []);
      setLoadError(null);
    } catch (e) {
      const text = e instanceof Error ? e.message : "Failed to load.";
      setLoadError(text);
      setMessage(text);
    } finally {
      setLoading(false);
      setLoaded(true);
    }
  }

  useEffect(() => { load(); }, []);

  async function handleSave(data: Partial<Designer>) {
    setSaving(true);
    setMessage("");
    try {
      if (editing) {
        await adminFetch("/api/admin/designers", {
          method: "PATCH",
          body: JSON.stringify({ id: editing.id, ...data }),
        });
        setMessage("Designer updated.");
      } else {
        await adminFetch("/api/admin/designers", {
          method: "POST",
          body: JSON.stringify(data),
        });
        setMessage("Designer created.");
      }
      setSheetOpen(false);
      setEditing(null);
      await load();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Save failed.");
    } finally {
      setSaving(false);
    }
  }

  // Active / inactive for many at once (deactivating is the API's soft delete).
  async function setActive(rows: Designer[], active: boolean) {
    const changing = rows.filter((d) => d.is_active !== active);
    setDesigners((list) => list.map((d) => (changing.some((r) => r.id === d.id) ? { ...d, is_active: active } : d)));
    const result = await forEachRow(changing, (d) =>
      active
        ? adminFetch("/api/admin/designers", { method: "PATCH", body: JSON.stringify({ id: d.id, is_active: true }) })
        : adminFetch(`/api/admin/designers?id=${encodeURIComponent(d.id)}`, { method: "DELETE" }),
    );
    await load();
    return bulkMessage(result, active ? "Activated" : "Deactivated", DESIGNER_NOUN);
  }

  async function review(rows: Designer[], decision: "approve" | "reject") {
    const result = await forEachRow(rows, (d) => adminFetch("/api/admin/designers", { method: "PATCH", body: JSON.stringify({ id: d.id, review: decision }) }));
    await load();
    return bulkMessage(result, decision === "approve" ? "Approved" : "Rejected", DESIGNER_NOUN);
  }

  async function reviewOne(d: Designer, decision: "approve" | "reject") {
    setSaving(true);
    try {
      setMessage((await review([d], decision)).text);
      setSheetOpen(false);
      setEditing(null);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Review failed.");
    } finally {
      setSaving(false);
    }
  }

  const pendingApplications = designers.filter(isPending);

  async function setRate(rows: Designer[], rate: number) {
    const result = await forEachRow(rows, (d) => adminFetch("/api/admin/designers", { method: "PATCH", body: JSON.stringify({ id: d.id, hourly_rate: rate }) }));
    await load();
    return bulkMessage(result, `Set ${fmtMoney(rate)}/hr on`, DESIGNER_NOUN);
  }

  function openCreate() {
    setEditing(null);
    setSheetOpen(true);
  }

  function openEdit(d: Designer) {
    setEditing(d);
    setSheetOpen(true);
  }

  const upcoming = (b: SessionBooking) => new Date(b.start_time).getTime() >= Date.now();

  const rosterStats: CollectionStat<Designer>[] = [
    { id: "active", label: "Active designers", icon: UserCheck, tone: "good", filter: "active", value: (shown) => shown.filter((d) => d.is_active).length, hint: (_shown, all) => `${all.length} on the roster` },
    { id: "applied", label: "Applications to review", icon: Hourglass, tone: "warn", filter: "applied", value: (shown) => shown.filter(isPending).length, hint: () => "From the apply page" },
    { id: "inactive", label: "Inactive", icon: UserX, filter: "inactive", value: (shown) => shown.filter((d) => !d.is_active).length, hint: () => "Hidden from customers" },
    { id: "no-avatar", label: "Missing photo", icon: User, filter: "no-avatar", value: (shown) => shown.filter((d) => !d.avatar_url).length, hint: () => "Add one to help bookings" },
    { id: "weekends", label: "Work weekends", icon: CalendarDays, filter: "weekends", value: (shown) => shown.filter((d) => Boolean(d.weekly_schedule?.sat?.enabled || d.weekly_schedule?.sun?.enabled)).length },
  ];

  const sessionStats: CollectionStat<SessionBooking>[] = [
    { id: "upcoming", label: "Upcoming sessions", icon: CalendarClock, filter: "upcoming", value: (shown) => shown.filter(upcoming).length, hint: (_shown, all) => `${all.length} booked in all` },
    { id: "pending", label: "Awaiting payment", icon: Hourglass, tone: "warn", filter: "status-pending_payment", value: (shown) => shown.filter((b) => b.status === "pending_payment").length },
    { id: "confirmed", label: "Confirmed", icon: Check, tone: "good", filter: "status-confirmed", value: (shown) => shown.filter((b) => b.status === "confirmed").length },
    { id: "completed", label: "Completed", icon: UserCheck, filter: "status-completed", value: (shown) => shown.filter((b) => b.status === "completed").length },
    ...(canSeeMoney
      ? [{ id: "revenue", label: "Session revenue", icon: DollarSign, value: (shown: SessionBooking[]) => fmtMoney(shown.filter((b) => ["confirmed", "completed"].includes(b.status)).reduce((sum, b) => sum + Number(b.total_price), 0)), hint: () => "Confirmed + completed" } satisfies CollectionStat<SessionBooking>]
      : []),
  ];

  // ── Roster collection ──
  const specialties = useMemo(() => [...new Set(designers.flatMap((d) => d.specialties ?? []))].sort((a, b) => a.localeCompare(b)), [designers]);
  const sessionsByDesigner = useMemo(() => {
    const counts = new Map<string, number>();
    for (const b of bookings) {
      const id = b.designer_id || b.designer_profiles?.id;
      if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    return counts;
  }, [bookings]);

  const rosterColumns: CollectionColumn<Designer>[] = [
    { id: "avatar", label: "Photo", hideLabel: true, className: "w-14", cell: (d) => <Avatar designer={d} /> },
    {
      id: "name",
      label: "Designer",
      sort: (d) => d.name.toLowerCase(),
      className: "min-w-[12rem]",
      cell: (d) => (
        <div className="min-w-0">
          <div className="truncate font-medium">{d.name}</div>
          <div className="truncate text-xs text-muted-foreground">{d.title}</div>
        </div>
      ),
    },
    { id: "rate", label: "Rate", sort: (d) => Number(d.hourly_rate), className: "whitespace-nowrap text-right tabular-nums", cell: (d) => `${fmtMoney(Number(d.hourly_rate))}/hr` },
    { id: "specialties", label: "Specialties", cell: (d) => (d.specialties.length ? <span className="line-clamp-2 text-xs">{d.specialties.join(", ")}</span> : <span className="text-muted-foreground">—</span>) },
    { id: "availability", label: "Availability", sort: (d) => workingDays(d), cell: (d) => <WeekStrip designer={d} /> },
    { id: "sessions", label: "Sessions", sort: (d) => sessionsByDesigner.get(d.id) ?? 0, className: "text-right tabular-nums", cell: (d) => sessionsByDesigner.get(d.id) ?? 0 },
    { id: "status", label: "Status", sort: (d) => (d.is_active ? 0 : 1), cell: (d) => (isPending(d) ? <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-200">Applied</Badge> : isRejected(d) ? <Badge className="bg-red-500/15 text-red-700 dark:text-red-200">Rejected</Badge> : d.is_active ? <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-200">Active</Badge> : <Badge className="bg-secondary text-secondary-foreground">Inactive</Badge>) },
    { id: "order", label: "Sort order", sort: (d) => d.sort_order, className: "text-right tabular-nums text-muted-foreground", cell: (d) => d.sort_order },
  ];

  const rosterFilters: CollectionFilter<Designer>[] = [
    { id: "active", label: "Active", group: "Status", test: (d) => d.is_active },
    { id: "inactive", label: "Inactive", group: "Status", test: (d) => !d.is_active },
    { id: "applied", label: "Applications to review", group: "Status", test: isPending },
    { id: "rejected", label: "Rejected applications", group: "Status", test: isRejected },
    ...specialties.map((s) => ({ id: `spec-${s}`, label: s, group: "Specialty", test: (d: Designer) => d.specialties.includes(s) })),
    { id: "weekends", label: "Works weekends", icon: CalendarDays, test: (d) => Boolean(d.weekly_schedule?.sat?.enabled || d.weekly_schedule?.sun?.enabled) },
    { id: "no-avatar", label: "Missing photo", icon: User, test: (d) => !d.avatar_url },
    { id: "no-bio", label: "Missing bio", test: (d) => !d.bio?.trim() },
  ];

  const rosterActions: CollectionAction<Designer>[] = [
    { label: "Edit", icon: Pencil, single: true, run: (rows) => openEdit(rows[0]) },
    { label: "Approve", icon: Check, show: (rows) => rows.some((d) => isPending(d) || isRejected(d)), run: (rows) => review(rows.filter((d) => isPending(d) || isRejected(d)), "approve") },
    { label: "Reject", icon: ThumbsDown, show: (rows) => rows.some(isPending), run: (rows) => review(rows.filter(isPending), "reject") },
    { label: "Activate", icon: Check, show: (rows) => rows.some((d) => !d.is_active && !isPending(d) && !isRejected(d)), run: (rows) => setActive(rows.filter((d) => !isPending(d) && !isRejected(d)), true) },
    {
      label: "Hourly rate",
      icon: DollarSign,
      input: {
        placeholder: "100",
        submit: "Set rate",
        type: "number",
        min: 0,
        step: 5,
        initial: (rows) => {
          const set = new Set(rows.map((d) => String(Number(d.hourly_rate))));
          return set.size === 1 ? [...set][0] : "";
        },
        validate: (v) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? null : "A non-negative number."),
        onSubmit: (rows, value) => setRate(rows, Number(value)),
      },
    },
    {
      label: "Export CSV",
      icon: Download,
      more: true,
      run: (rows) =>
        exportCsv(
          "designers",
          rows,
          [
            ["id", (d) => d.id],
            ["name", (d) => d.name],
            ["title", (d) => d.title],
            ["hourly_rate", (d) => d.hourly_rate],
            ["specialties", (d) => d.specialties],
            ["active", (d) => d.is_active],
            ["working_days", (d) => DAYS.filter(({ key }) => d.weekly_schedule?.[key]?.enabled).map(({ key }) => `${key} ${d.weekly_schedule[key].start}-${d.weekly_schedule[key].end}`)],
            ["sessions", (d) => sessionsByDesigner.get(d.id) ?? 0],
            ["sort_order", (d) => d.sort_order],
            ["bio", (d) => d.bio],
            ["avatar_url", (d) => d.avatar_url],
            ["created_at", (d) => d.created_at],
          ],
          DESIGNER_NOUN,
        ),
    },
    {
      label: "Deactivate",
      icon: Trash2,
      destructive: true,
      show: (rows) => rows.some((d) => d.is_active),
      confirm: {
        title: (rows) => (rows.length === 1 ? `Deactivate “${rows[0].name}”?` : `Deactivate ${rows.length} designers?`),
        description: "They won't appear to new customers. Existing sessions stay as they are, and you can activate them again any time.",
        confirmLabel: "Deactivate",
      },
      run: (rows) => setActive(rows, false),
    },
  ];

  // ── Session bookings collection ──
  const designerName = (b: SessionBooking) => b.designer_profiles?.name || designers.find((d) => d.id === b.designer_id)?.name || "—";
  const bookingDesigners = [...new Set(bookings.map(designerName).filter((n) => n !== "—"))].sort();
  const sessionStatuses = [...new Set([...SESSION_STATUSES, ...bookings.map((b) => b.status)])];

  const sessionColumns: CollectionColumn<SessionBooking>[] = [
    { id: "when", label: "When", sort: (b) => b.start_time, className: "whitespace-nowrap", cell: (b) => fmtDate(b.start_time) },
    {
      id: "customer",
      label: "Customer",
      sort: (b) => `${b.customer_first_name} ${b.customer_last_name}`.toLowerCase(),
      cell: (b) => (
        <div className="min-w-0">
          <div className="truncate font-medium">{b.customer_first_name} {b.customer_last_name}</div>
          <div className="truncate text-xs text-muted-foreground">{b.customer_email}</div>
        </div>
      ),
    },
    { id: "designer", label: "Designer", sort: (b) => designerName(b).toLowerCase(), cell: (b) => designerName(b) },
    { id: "status", label: "Status", sort: (b) => sessionStatuses.indexOf(b.status), cell: (b) => <Badge className={cn("text-[10px]", BOOKING_STATUS_COLORS[b.status] ?? "bg-secondary text-secondary-foreground")}>{human(b.status)}</Badge> },
    ...(canSeeMoney ? [{ id: "total", label: "Total", sort: (b: SessionBooking) => Number(b.total_price), className: "text-right tabular-nums font-medium", cell: (b: SessionBooking) => fmtMoney(Number(b.total_price)) } satisfies CollectionColumn<SessionBooking>] : []),
  ];

  const sessionFilters: CollectionFilter<SessionBooking>[] = [
    { id: "upcoming", label: "Upcoming", group: "When", test: (b) => new Date(b.start_time).getTime() >= Date.now() },
    { id: "past", label: "Past", group: "When", test: (b) => new Date(b.start_time).getTime() < Date.now() },
    ...sessionStatuses.filter((s) => bookings.some((b) => b.status === s)).map((s) => ({ id: `status-${s}`, label: human(s), group: "Status", test: (b: SessionBooking) => b.status === s })),
    ...bookingDesigners.map((name) => ({ id: `designer-${name}`, label: name, group: "Designer", test: (b: SessionBooking) => designerName(b) === name })),
  ];

  return (
    <AdminShell crumb={["Designers"]}>
      {() => (
        <>
          {authState === "checking" && (
            <Card><CardContent className="flex items-center gap-2 p-5 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Checking admin access…</CardContent></Card>
          )}
          {authState === "denied" && (
            <Card className="border-red-500/30">
              <CardContent className="p-5">
                <div className="font-semibold text-red-600 dark:text-red-300">Admin access required</div>
                <Button className="mt-4" asChild><a href="/login?redirect=/admin/designers">Go to login</a></Button>
              </CardContent>
            </Card>
          )}

          {authState === "allowed" && (
            <>
              {/* Title row */}
              <div className="mb-5 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
                <div>
                  <h1 className="text-[25px] font-semibold tracking-tight">Designers</h1>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Manage your designer roster, hourly rates, availability, and session bookings.
                  </p>
                </div>
                <Button size="sm" onClick={openCreate}>
                  <Plus className="mr-2 h-4 w-4" />
                  Add designer
                </Button>
              </div>

              {/* Tabs */}
              <div className="mb-5 flex gap-1 border-b">
                {(["roster", "bookings"] as const).map((v) => (
                  <button
                    key={v}
                    onClick={() => setView(v)}
                    className={cn(
                      "-mb-px border-b-2 px-4 py-2 text-sm font-medium capitalize transition-colors",
                      view === v
                        ? "border-primary text-foreground"
                        : "border-transparent text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {v === "roster" ? "Designer Roster" : "Session Bookings"}
                    {v === "bookings" && bookings.length > 0 && (
                      <Badge className="ml-2 h-4 bg-primary/20 px-1.5 text-[10px] text-foreground">
                        {bookings.length}
                      </Badge>
                    )}
                  </button>
                ))}
              </div>

              {message && (
                <div className="mb-4 flex items-center justify-between rounded-lg border bg-secondary/50 px-4 py-2 text-sm">
                  {message}
                  <button onClick={() => setMessage("")}><X className="h-4 w-4 text-muted-foreground" /></button>
                </div>
              )}

              {/* ── Applications waiting for review ── */}
              {view === "roster" && pendingApplications.length > 0 && (
                <div className="mb-5 rounded-xl border border-amber-500/40 bg-amber-500/5 p-4">
                  <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
                    <Inbox className="h-4 w-4" />
                    {pendingApplications.length === 1 ? "1 designer application" : `${pendingApplications.length} designer applications`} waiting for review
                  </div>
                  <div className="space-y-2">
                    {pendingApplications.map((d) => (
                      <div key={d.id} className="flex flex-wrap items-center gap-3 rounded-lg bg-background/80 px-3 py-2">
                        <Avatar designer={d} />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium">{d.name} <span className="font-normal text-muted-foreground">· {d.title} · {fmtMoney(Number(d.hourly_rate))}/hr</span></div>
                          <div className="truncate text-xs text-muted-foreground">{d.specialties.join(", ")}{d.applied_at ? ` · applied ${fmtDate(d.applied_at)}` : ""}</div>
                        </div>
                        <Button size="sm" variant="outline" onClick={() => openEdit(d)}>Review</Button>
                        <Button size="sm" disabled={saving} onClick={() => void reviewOne(d, "approve")}><Check className="mr-1 h-4 w-4" />Approve</Button>
                        <Button size="sm" variant="ghost" disabled={saving} onClick={() => void reviewOne(d, "reject")}>Reject</Button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* ── Roster ── */}
              {view === "roster" && (
                <CollectionView<Designer>
                  items={designers}
                  loading={loading && !loaded}
                  error={!loaded ? null : loadError}
                  onRetry={() => void load()}
                  getId={(d) => d.id}
                  title={(d) => d.name}
                  subtitle={(d) => d.title}
                  media={(d) => <Avatar designer={d} />}
                  cardMedia={(d) => (
                    <>
                      <Avatar designer={d} size="lg" />
                      <span className="pointer-events-none absolute right-2 top-2 rounded-full bg-background/90 px-2 py-0.5 text-[11px] font-semibold shadow-sm">{fmtMoney(Number(d.hourly_rate))}/hr</span>
                    </>
                  )}
                  badge={(d) => (
                    <>
                      {isPending(d) ? <Badge className="bg-amber-500/15 text-[10px] text-amber-700 dark:text-amber-200">Applied</Badge> : isRejected(d) ? <Badge className="bg-red-500/15 text-[10px] text-red-700 dark:text-red-200">Rejected</Badge> : !d.is_active && <Badge className="bg-secondary text-[10px] text-secondary-foreground">Inactive</Badge>}
                      {d.specialties.slice(0, 4).map((s) => (
                        <span key={s} className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-medium">{s}</span>
                      ))}
                    </>
                  )}
                  meta={(d) => <WeekStrip designer={d} />}
                  columns={rosterColumns}
                  sorts={[{ id: "created", label: "Added", get: (d) => d.created_at }]}
                  defaultSort={{ id: "order", dir: "asc" }}
                  searchText={(d) => [d.name, d.title, d.bio, ...d.specialties].filter(Boolean).join(" ")}
                  filters={rosterFilters}
                  stats={rosterStats}
                  dates={[
                    { id: "created", label: "Added", get: (d) => d.created_at },
                    { id: "applied", label: "Applied", get: (d) => d.applied_at ?? null },
                  ]}
                  boards={[
                    {
                      id: "status",
                      label: "Status",
                      lanes: [
                        { id: "active", label: "Active" },
                        { id: "inactive", label: <span className="text-muted-foreground">Inactive</span> },
                      ],
                      lane: (d) => (d.is_active ? "active" : "inactive"),
                      onMove: (rows, lane) => setActive(rows, lane === "active"),
                    },
                  ]}
                  actions={rosterActions}
                  onOpen={openEdit}
                  storageKey="admin-designers-roster"
                  defaultView="cards"
                  noun={DESIGNER_NOUN}
                  empty={
                    <span>
                      No designers yet.{" "}
                      <button onClick={openCreate} className="underline hover:text-foreground">Add your first designer</button>
                    </span>
                  }
                />
              )}

              {/* ── Session bookings ── */}
              {view === "bookings" && (
                <CollectionView<SessionBooking>
                  items={bookings}
                  loading={loading && !loaded}
                  error={!loaded ? null : loadError}
                  onRetry={() => void load()}
                  getId={(b) => b.id}
                  title={(b) => `${b.customer_first_name} ${b.customer_last_name}`.trim() || b.customer_email}
                  subtitle={(b) => `${fmtDate(b.start_time)} · ${designerName(b)}`}
                  media={() => <IconTile icon={CalendarDays} />}
                  badge={(b) => <Badge className={cn("text-[10px]", BOOKING_STATUS_COLORS[b.status] ?? "bg-secondary text-secondary-foreground")}>{human(b.status)}</Badge>}
                  meta={(b) => (canSeeMoney ? <span className="font-medium text-foreground">{fmtMoney(Number(b.total_price))}</span> : human(b.status))}
                  columns={sessionColumns}
                  sorts={[{ id: "booked", label: "Booked", get: (b) => b.created_at ?? null }]}
                  defaultSort={{ id: "when", dir: "desc" }}
                  searchText={(b) => [b.customer_first_name, b.customer_last_name, b.customer_email, designerName(b), human(b.status)].filter(Boolean).join(" ")}
                  filters={sessionFilters}
                  stats={sessionStats}
                  boards={[
                    {
                      // No admin API changes a session's status yet: view-only.
                      id: "status",
                      label: "Status",
                      lanes: sessionStatuses.map((s) => ({ id: s, label: <Badge className={cn("text-[10px]", BOOKING_STATUS_COLORS[s] ?? "bg-secondary text-secondary-foreground")}>{human(s)}</Badge>, droppable: false })),
                      lane: (b) => b.status,
                    },
                    {
                      id: "designer",
                      label: "Designer",
                      lanes: bookingDesigners.map((name) => ({ id: name, label: name, droppable: false })),
                      lane: designerName,
                    },
                  ]}
                  dates={[
                    { id: "start", label: "Session time", get: (b) => b.start_time },
                    { id: "booked", label: "Booked on", get: (b) => b.created_at ?? null },
                  ]}
                  actions={[
                    {
                      label: "Copy emails",
                      icon: Inbox,
                      run: async (rows) => {
                        const emails = [...new Set(rows.map((b) => b.customer_email).filter(Boolean))];
                        await navigator.clipboard.writeText(emails.join(", "));
                        return `Copied ${emails.length} email address${emails.length === 1 ? "" : "es"}.`;
                      },
                    },
                    {
                      label: "Export CSV",
                      icon: Download,
                      run: (rows) =>
                        exportCsv(
                          "designer-sessions",
                          rows,
                          [
                            ["id", (b) => b.id],
                            ["start_time", (b) => b.start_time],
                            ["end_time", (b) => b.end_time],
                            ["designer", (b) => designerName(b)],
                            ["status", (b) => b.status],
                            ["customer", (b) => `${b.customer_first_name} ${b.customer_last_name}`],
                            ["email", (b) => b.customer_email],
                            ...(canSeeMoney ? [["total_price", (b: SessionBooking) => b.total_price] as [string, (b: SessionBooking) => unknown]] : []),
                          ],
                          SESSION_NOUN,
                        ),
                    },
                  ]}
                  preview={(b) => (
                    <DetailList
                      rows={[
                        ["Customer", `${b.customer_first_name} ${b.customer_last_name}`],
                        ["Email", <a key="email" href={`mailto:${b.customer_email}`} className="text-primary hover:underline">{b.customer_email}</a>],
                        ["Designer", designerName(b)],
                        ["Status", <Badge key="status" className={cn("text-[10px]", BOOKING_STATUS_COLORS[b.status] ?? "bg-secondary text-secondary-foreground")}>{human(b.status)}</Badge>],
                        ["Starts", fmtDate(b.start_time)],
                        ["Ends", fmtDate(b.end_time)],
                        ...(canSeeMoney ? [["Total", fmtMoney(Number(b.total_price))] as [string, ReactNode]] : []),
                      ]}
                    />
                  )}
                  storageKey="admin-designers-sessions"
                  urlPrefix="s_"
                  defaultView="list"
                  noun={SESSION_NOUN}
                  empty="No session bookings yet."
                />
              )}
            </>
          )}

      {/* ── Edit / Create sheet ── */}
      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          <SheetHeader className="mb-5">
            <SheetTitle>{editing ? `Edit — ${editing.name}` : "Add designer"}</SheetTitle>
          </SheetHeader>
          {editing?.application_status && editing.user_id && (
            <ApplicationPanel designer={editing} saving={saving} onReview={(decision) => void reviewOne(editing, decision)} />
          )}
          <DesignerForm
            initial={editing}
            onSave={handleSave}
            onCancel={() => { setSheetOpen(false); setEditing(null); }}
            saving={saving}
          />
        </SheetContent>
      </Sheet>
        </>
      )}
    </AdminShell>
  );
}
