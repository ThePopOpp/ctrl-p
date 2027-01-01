"use client";

import type { ReactNode } from "react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Ban, CalendarCheck, CalendarClock, CalendarDays, CheckCircle2, CircleDot, Clock, Copy, Download, Hourglass, Link2, Link2Off, Loader2, MapPin, Pencil, Plus, ShieldCheck, Trash2, UserRound, XCircle } from "lucide-react";

import { getCurrentAdminProfile } from "@/lib/admin/admin-api";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import {
  CollectionView,
  type CollectionAction,
  type CollectionBoard,
  type CollectionColumn,
  type CollectionDate,
  type CollectionFilter,
  type CollectionMessage,
  type CollectionSort,
  type CollectionStat,
} from "@/components/admin/collection/collection-view";
import { bulkMessage, exportCsv, forEachRow } from "@/components/admin/production/csv";
import { AdminShell } from "@/components/admin/shell/admin-shell";

type AppointmentType = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  duration_minutes: number;
  buffer_before_minutes: number;
  buffer_after_minutes: number;
  min_notice_minutes: number;
  max_days_in_advance: number;
  location_type: string;
  meeting_url: string | null;
  color: string;
  is_active: boolean;
};

type Appointment = {
  id: string;
  appointment_type_id: string | null;
  customer_id: string | null;
  assigned_staff_id: string | null;
  related_order_id: string | null;
  related_job_id: string | null;
  title: string;
  customer_first_name: string | null;
  customer_last_name: string | null;
  customer_email: string | null;
  customer_phone: string | null;
  company_name: string | null;
  start_time: string;
  end_time: string;
  timezone: string;
  status: string;
  location_type: string;
  customer_notes: string | null;
  internal_notes: string | null;
  location_name?: string | null;
  location_address?: string | null;
  onsite_address?: string | null;
  meeting_url?: string | null;
  created_at?: string | null;
};

type AvailabilityRule = {
  id: string;
  appointment_type_id: string | null;
  day_of_week: number;
  start_time: string;
  end_time: string;
  timezone: string;
  is_available: boolean;
};

type BlockedTime = {
  id: string;
  title: string;
  start_time: string;
  end_time: string;
  reason: string | null;
  blocks_public_booking: boolean;
};

type BookingData = {
  appointments: Appointment[];
  appointmentTypes: AppointmentType[];
  availabilityRules: AvailabilityRule[];
  blockedTimes: BlockedTime[];
  notifications: { id: string; appointment_id: string | null; channel: string; status: string; notification_type: string; error_message: string | null; created_at: string }[];
  users: { id: string; full_name: string | null; email: string | null; role: string | null }[];
  orders: { id: string; order_number: string | null; company: string | null }[];
  productionJobs: { id: string; station: string | null; status: string | null }[];
};

const STATUS_OPTIONS = ["pending", "confirmed", "rescheduled", "canceled", "completed", "no_show", "follow_up_needed", "awaiting_payment", "awaiting_deposit", "awaiting_customer_info", "awaiting_approval"];
const LOCATION_OPTIONS = ["phone_call", "video_meeting", "in_person", "onsite_installation", "vehicle_dropoff", "pickup", "delivery", "custom_location"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function human(value: string | null | undefined) {
  return String(value || "").replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function fmtDate(value: string) {
  return new Intl.DateTimeFormat("en-US", { timeZone: "America/Phoenix", weekday: "short", month: "short", day: "numeric" }).format(new Date(value));
}

function fmtTime(value: string) {
  return new Intl.DateTimeFormat("en-US", { timeZone: "America/Phoenix", hour: "numeric", minute: "2-digit" }).format(new Date(value));
}

function dateKey(value: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Phoenix", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(value));
}

function badgeClass(status: string) {
  if (status === "confirmed") return "bg-primary/20 text-foreground";
  if (status === "completed") return "bg-emerald-500/15 text-emerald-700 dark:text-emerald-200";
  if (status === "canceled" || status === "no_show") return "bg-red-500/15 text-red-700 dark:text-red-200";
  if (status.startsWith("awaiting")) return "bg-amber-500/15 text-amber-700 dark:text-amber-200";
  return "bg-secondary text-secondary-foreground";
}

async function adminFetch(path: string, init?: RequestInit) {
  const db = getSupabaseBrowserClient();
  const session = await db?.auth.getSession();
  const token = session?.data.session?.access_token;
  if (!token) throw new Error("Sign in again before managing bookings.");
  const response = await fetch(path, {
    ...init,
    headers: {
      ...(init?.headers || {}),
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
    },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || "Booking request failed.");
  return payload;
}


export function AdminBookings() {
  const [authState, setAuthState] = useState<"checking" | "allowed" | "denied">("checking");
  const [bookingData, setBookingData] = useState<BookingData | null>(null);
  const [view, setView] = useState<"appointments" | "overview" | "availability">("appointments");
  const [selected, setSelected] = useState<Appointment | null>(null);
  const [message, setMessage] = useState("");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [editingType, setEditingType] = useState<AppointmentType | null>(null);
  const [typeForm, setTypeForm] = useState({ name: "", slug: "", description: "", duration_minutes: "30", location_type: "phone_call" });
  const [ruleForm, setRuleForm] = useState({ day_of_week: "1", start_time: "09:00", end_time: "17:00", appointment_type_id: "all" });
  const [blockForm, setBlockForm] = useState({ title: "", start_time: "", end_time: "", reason: "" });

  async function load() {
    const currentProfile = await getCurrentAdminProfile();
    if (!currentProfile && process.env.NEXT_PUBLIC_SUPABASE_URL) {
      setAuthState("denied");
      return;
    }
    setAuthState("allowed");
    setLoading(true);
    try {
      const payload = await adminFetch("/api/admin/bookings");
      setBookingData(payload);
      setLoadError(null);
    } catch (error) {
      const text = error instanceof Error ? error.message : "Could not load bookings.";
      setLoadError(text);
      setMessage(text);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const appointments = useMemo(() => bookingData?.appointments ?? [], [bookingData]);
  const types = useMemo(() => bookingData?.appointmentTypes ?? [], [bookingData]);

  async function refreshWithMessage(nextMessage: string) {
    const payload = await adminFetch("/api/admin/bookings");
    setBookingData(payload);
    setMessage(nextMessage);
  }

  async function updateAppointment(updates: Record<string, unknown>) {
    if (!selected) return;
    const payload = await adminFetch("/api/admin/bookings", {
      method: "PATCH",
      body: JSON.stringify({ resource: "appointment", id: selected.id, ...updates }),
    });
    setSelected(payload.appointment);
    await refreshWithMessage("Appointment updated.");
  }

  // The PATCH route rewrites notes, staff, order and job on every save, so a
  // quick action sends the row's current values along with the change.
  async function patchAppointments(rows: Appointment[], change: { status?: string; assigned_staff_id?: string | null }, verb: string) {
    setBookingData((current) =>
      current ? { ...current, appointments: current.appointments.map((row) => (rows.some((r) => r.id === row.id) ? { ...row, ...change } : row)) } : current,
    );
    const result = await forEachRow(rows, (row) =>
      adminFetch("/api/admin/bookings", {
        method: "PATCH",
        body: JSON.stringify({
          resource: "appointment",
          id: row.id,
          status: change.status ?? row.status,
          internal_notes: row.internal_notes,
          assigned_staff_id: change.assigned_staff_id !== undefined ? change.assigned_staff_id : row.assigned_staff_id,
          related_order_id: row.related_order_id,
          related_job_id: row.related_job_id,
        }),
      }),
    );
    try {
      setBookingData(await adminFetch("/api/admin/bookings"));
    } catch {
      /* the next load shows the saved state */
    }
    return bulkMessage(result, verb, APPOINTMENT_NOUN);
  }

  async function updateAppointmentType(id: string, updates: Record<string, unknown>) {
    try {
      await adminFetch("/api/admin/bookings", {
        method: "PATCH",
        body: JSON.stringify({ resource: "appointment_type", id, ...updates }),
      });
      setEditingType(null);
      await refreshWithMessage("Appointment type updated.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not update appointment type.");
    }
  }

  async function deleteAppointmentType(id: string, name: string) {
    if (!window.confirm(`Delete "${name}"? This cannot be undone.`)) return;
    try {
      await adminFetch(`/api/admin/bookings?resource=appointment_type&id=${encodeURIComponent(id)}`, { method: "DELETE" });
      await refreshWithMessage("Appointment type deleted.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not delete appointment type.");
    }
  }

  async function createAppointmentType() {
    if (!typeForm.name.trim()) return;
    await adminFetch("/api/admin/bookings", {
      method: "POST",
      body: JSON.stringify({
        resource: "appointment_type",
        ...typeForm,
        duration_minutes: Number(typeForm.duration_minutes || 30),
        slug: typeForm.slug || typeForm.name,
      }),
    });
    setTypeForm({ name: "", slug: "", description: "", duration_minutes: "30", location_type: "phone_call" });
    await refreshWithMessage("Appointment type created.");
  }

  async function createAvailabilityRule() {
    await adminFetch("/api/admin/bookings", {
      method: "POST",
      body: JSON.stringify({
        resource: "availability_rule",
        ...ruleForm,
        appointment_type_id: ruleForm.appointment_type_id === "all" ? null : ruleForm.appointment_type_id,
        day_of_week: Number(ruleForm.day_of_week),
      }),
    });
    await refreshWithMessage("Availability rule added.");
  }

  async function createBlockedTime() {
    if (!blockForm.start_time || !blockForm.end_time) return;
    await adminFetch("/api/admin/bookings", {
      method: "POST",
      body: JSON.stringify({
        resource: "blocked_time",
        title: blockForm.title || "Blocked time",
        start_time: new Date(blockForm.start_time).toISOString(),
        end_time: new Date(blockForm.end_time).toISOString(),
        reason: blockForm.reason,
      }),
    });
    setBlockForm({ title: "", start_time: "", end_time: "", reason: "" });
    await refreshWithMessage("Blocked time added.");
  }

  return (
    <AdminShell crumb={["Bookings"]}>
      {() => (
        <>
          {authState === "checking" && <Card><CardContent className="flex items-center gap-2 p-5 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Checking admin access...</CardContent></Card>}
          {authState === "denied" && <Card className="border-red-500/30"><CardContent className="p-5"><div className="font-semibold text-red-600 dark:text-red-300">Admin access required</div><Button className="mt-4" asChild><a href="/login?redirect=/admin/bookings">Go to login</a></Button></CardContent></Card>}
          {authState === "allowed" && (
            <>
              <div className="mb-5 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
                <div>
                  <h1 className="text-[25px] font-semibold tracking-tight">Bookings</h1>
                  <p className="mt-1 max-w-3xl text-sm leading-5 text-muted-foreground">Manage public appointments, availability, blocked time, notifications, and future calendar connections.</p>
                </div>
                <div className="flex gap-2">
                  <Button asChild><a href="/book" target="_blank" rel="noreferrer"><CalendarCheck className="mr-2 h-4 w-4" />Public booking page</a></Button>
                  <Button variant="outline" onClick={() => setView("availability")}><Plus className="mr-2 h-4 w-4" />Block time</Button>
                </div>
              </div>

              {message && <div className="mb-4 rounded-lg border bg-card px-4 py-3 text-sm text-muted-foreground">{message}</div>}

              <div className="mb-4 flex flex-wrap items-center gap-2">
                {(["appointments", "overview", "availability"] as const).map((item) => (
                  <Button key={item} size="sm" variant={view === item ? "default" : "outline"} onClick={() => setView(item)}>{human(item)}</Button>
                ))}
              </div>

              {view === "appointments" && (
                <AppointmentsCollection
                  appointments={appointments}
                  types={types}
                  users={bookingData?.users ?? []}
                  orders={bookingData?.orders ?? []}
                  loading={!bookingData && loading}
                  error={loadError}
                  onRetry={() => void load()}
                  onOpen={setSelected}
                  onPatch={patchAppointments}
                  blockedCount={bookingData?.blockedTimes.length ?? 0}
                />
              )}
              {view === "overview" && <Overview appointments={appointments} types={types} notifications={bookingData?.notifications ?? []} onSelect={setSelected} onEditType={setEditingType} onDeleteType={deleteAppointmentType} />}
              {view === "availability" && (
                <AvailabilityView
                  types={types}
                  rules={bookingData?.availabilityRules ?? []}
                  blockedTimes={bookingData?.blockedTimes ?? []}
                  typeForm={typeForm}
                  setTypeForm={setTypeForm}
                  ruleForm={ruleForm}
                  setRuleForm={setRuleForm}
                  blockForm={blockForm}
                  setBlockForm={setBlockForm}
                  onCreateType={createAppointmentType}
                  onCreateRule={createAvailabilityRule}
                  onCreateBlock={createBlockedTime}
                />
              )}

              <AppointmentSheet
                appointment={selected}
                type={types.find((type) => type.id === selected?.appointment_type_id) ?? null}
                users={bookingData?.users ?? []}
                orders={bookingData?.orders ?? []}
                jobs={bookingData?.productionJobs ?? []}
                onOpenChange={(open) => !open && setSelected(null)}
                onSave={updateAppointment}
              />
              <TypeSheet
                type={editingType}
                onOpenChange={(open) => !open && setEditingType(null)}
                onSave={updateAppointmentType}
              />
            </>
          )}
        </>
      )}
    </AdminShell>
  );
}

// ─── Appointments collection ──────────────────────────────────────────────────

const APPOINTMENT_NOUN: [string, string] = ["appointment", "appointments"];
const UNASSIGNED = "__unassigned__";
const NO_TYPE = "__none__";
const staffRoles = new Set(["super_admin", "admin", "employee", "staff", "production_manager", "designer", "installer", "customer_support"]);
const DAY_MS = 24 * 60 * 60 * 1000;

const customerName = (appointment: Appointment) => [appointment.customer_first_name, appointment.customer_last_name].filter(Boolean).join(" ") || "Guest";
const addressOf = (appointment: Appointment) => appointment.onsite_address?.trim() || appointment.location_address?.trim() || null;

function AppointmentsCollection({
  appointments,
  types,
  users,
  orders,
  loading,
  error,
  onRetry,
  onOpen,
  onPatch,
  blockedCount,
}: {
  appointments: Appointment[];
  types: AppointmentType[];
  users: BookingData["users"];
  orders: BookingData["orders"];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onOpen: (appointment: Appointment) => void;
  onPatch: (rows: Appointment[], change: { status?: string; assigned_staff_id?: string | null }, verb: string) => Promise<CollectionMessage>;
  blockedCount: number;
}) {
  const typeById = useMemo(() => new Map(types.map((type) => [type.id, type])), [types]);
  const userById = useMemo(() => new Map(users.map((user) => [user.id, user])), [users]);
  const orderById = useMemo(() => new Map(orders.map((order) => [order.id, order])), [orders]);
  const staff = useMemo(() => users.filter((user) => staffRoles.has(String(user.role))), [users]);
  const staffName = useCallback((id: string | null) => {
    if (!id) return null;
    const user = userById.get(id);
    return user?.full_name || user?.email || id.slice(0, 8);
  }, [userById]);
  const typeName = useCallback((appointment: Appointment) => (appointment.appointment_type_id ? typeById.get(appointment.appointment_type_id)?.name : null) || "Unlinked", [typeById]);
  const hasAddresses = appointments.some((appointment) => Boolean(addressOf(appointment)));

  const columns: CollectionColumn<Appointment>[] = useMemo(
    () => [
      {
        id: "when",
        label: "When",
        sort: (a) => a.start_time,
        className: "whitespace-nowrap",
        cell: (a) => (
          <div>
            {fmtDate(a.start_time)}
            <div className="text-xs text-muted-foreground">{fmtTime(a.start_time)} - {fmtTime(a.end_time)}</div>
          </div>
        ),
      },
      {
        id: "title",
        label: "Appointment",
        sort: (a) => a.title.toLowerCase(),
        className: "min-w-[12rem]",
        cell: (a) => (
          <div className="min-w-0">
            <div className="truncate font-medium">{a.title}</div>
            <div className="truncate text-xs text-muted-foreground">{human(a.location_type)}</div>
          </div>
        ),
      },
      {
        id: "customer",
        label: "Customer",
        sort: (a) => customerName(a).toLowerCase(),
        cell: (a) => (
          <div className="min-w-0">
            <div className="truncate">{customerName(a)}</div>
            <div className="truncate text-xs text-muted-foreground">{a.customer_email || a.customer_phone || a.company_name}</div>
          </div>
        ),
      },
      { id: "type", label: "Type", sort: (a) => typeName(a), cell: (a) => typeName(a) },
      { id: "status", label: "Status", sort: (a) => STATUS_OPTIONS.indexOf(a.status), cell: (a) => <Badge className={badgeClass(a.status)}>{human(a.status)}</Badge> },
      { id: "staff", label: "Staff", sort: (a) => staffName(a.assigned_staff_id), cell: (a) => staffName(a.assigned_staff_id) || <span className="text-muted-foreground">Unassigned</span> },
      {
        id: "order",
        label: "Order",
        sort: (a) => (a.related_order_id ? orderById.get(a.related_order_id)?.order_number ?? "" : null),
        cell: (a) => (a.related_order_id ? <span className="font-mono text-xs">#{orderById.get(a.related_order_id)?.order_number || a.related_order_id.slice(0, 8)}</span> : <span className="text-muted-foreground">—</span>),
      },
    ],
    [orderById, staffName, typeName],
  );

  const sorts: CollectionSort<Appointment>[] = useMemo(
    () => [
      { id: "ends", label: "Ends", get: (a) => a.end_time },
      { id: "created", label: "Booked", get: (a) => a.created_at ?? null },
    ],
    [],
  );

  const filters: CollectionFilter<Appointment>[] = useMemo(() => {
    const todayKey = dateKey(new Date().toISOString());
    const now = Date.now();
    return [
      { id: "when-today", label: "Today", group: "When", test: (a) => dateKey(a.start_time) === todayKey },
      { id: "when-week", label: "Next 7 days", group: "When", test: (a) => new Date(a.start_time).getTime() >= now && new Date(a.start_time).getTime() < now + 7 * DAY_MS },
      { id: "when-upcoming", label: "Upcoming", group: "When", test: (a) => new Date(a.start_time).getTime() >= now },
      { id: "when-past", label: "Past", group: "When", test: (a) => new Date(a.end_time).getTime() < now },
      ...STATUS_OPTIONS.filter((status) => appointments.some((a) => a.status === status)).map((status) => ({ id: `status-${status}`, label: human(status), group: "Status", test: (a: Appointment) => a.status === status })),
      ...types.map((type) => ({ id: `type-${type.id}`, label: type.name, group: "Type", test: (a: Appointment) => a.appointment_type_id === type.id })),
      ...LOCATION_OPTIONS.filter((location) => appointments.some((a) => a.location_type === location)).map((location) => ({ id: `loc-${location}`, label: human(location), group: "Location", test: (a: Appointment) => a.location_type === location })),
      { id: "unassigned", label: "Unassigned", icon: UserRound, test: (a) => !a.assigned_staff_id },
      { id: "has-order", label: "Linked to an order", icon: Link2, test: (a) => Boolean(a.related_order_id) },
      { id: "has-address", label: "Has an address", icon: MapPin, test: (a) => Boolean(addressOf(a)) },
    ];
  }, [appointments, types]);

  const dates: CollectionDate<Appointment>[] = useMemo(
    () => [
      { id: "start", label: "Appointment time", get: (a) => a.start_time },
      { id: "created", label: "Booked on", get: (a) => a.created_at ?? null },
    ],
    [],
  );

  const staffLanes = useMemo(() => {
    const used = new Set(appointments.map((a) => a.assigned_staff_id).filter(Boolean));
    return staff.filter((user) => used.has(user.id) || staff.length <= 12);
  }, [appointments, staff]);

  const boards: CollectionBoard<Appointment>[] = useMemo(
    () => [
      {
        id: "status",
        label: "Status",
        lanes: STATUS_OPTIONS.map((status) => ({ id: status, label: <Badge className={badgeClass(status)}>{human(status)}</Badge> })),
        lane: (a) => a.status,
        onMove: (rows, lane) => onPatch(rows.filter((row) => row.status !== lane), { status: lane }, `Moved to ${human(lane)}:`),
      },
      {
        id: "staff",
        label: "Staff",
        lanes: [{ id: UNASSIGNED, label: <span className="text-muted-foreground">Unassigned</span> }, ...staffLanes.map((user) => ({ id: user.id, label: user.full_name || user.email || "Staff" }))],
        lane: (a) => a.assigned_staff_id || UNASSIGNED,
        onMove: (rows, lane) => onPatch(rows, { assigned_staff_id: lane === UNASSIGNED ? null : lane }, lane === UNASSIGNED ? "Unassigned" : `Assigned to ${staffName(lane)}:`),
      },
      {
        // The booking API can't change an appointment's type, so this one is view-only.
        id: "type",
        label: "Type",
        lanes: [
          ...types.map((type) => ({ id: type.id, label: type.name, droppable: false })),
          ...(appointments.some((a) => !a.appointment_type_id) ? [{ id: NO_TYPE, label: <span className="text-muted-foreground">Unlinked</span>, droppable: false }] : []),
        ],
        lane: (a) => a.appointment_type_id || NO_TYPE,
      },
    ],
    [appointments, onPatch, staffLanes, staffName, types],
  );

  const stats: CollectionStat<Appointment>[] = useMemo(() => {
    const todayKey = dateKey(new Date().toISOString());
    const live = (a: Appointment) => a.status !== "canceled";
    return [
      { id: "today", label: "Today", icon: CalendarDays, filter: "when-today", value: (shown) => shown.filter((a) => dateKey(a.start_time) === todayKey && live(a)).length, hint: () => "Phoenix calendar day" },
      { id: "upcoming", label: "Upcoming", icon: CalendarClock, filter: "when-upcoming", value: (shown) => shown.filter((a) => new Date(a.start_time).getTime() >= Date.now() && live(a)).length, hint: () => "Not canceled" },
      { id: "pending", label: "Pending", icon: Hourglass, tone: "warn", filter: "status-pending", value: (shown) => shown.filter((a) => a.status === "pending").length, hint: () => "Needs review" },
      { id: "confirmed", label: "Confirmed", icon: CheckCircle2, tone: "good", filter: "status-confirmed", value: (shown) => shown.filter((a) => a.status === "confirmed").length, hint: () => "Ready to attend" },
      { id: "unassigned", label: "Unassigned", icon: UserRound, filter: "unassigned", value: (shown) => shown.filter((a) => !a.assigned_staff_id && live(a)).length, hint: () => "No staff member yet" },
      { id: "blocked", label: "Blocked time", icon: Ban, value: () => blockedCount, hint: () => "Set under Availability" },
    ];
  }, [blockedCount]);

  const actions: CollectionAction<Appointment>[] = [
    {
      label: "Status",
      icon: CircleDot,
      options: STATUS_OPTIONS.map((status) => ({ value: status, label: human(status) })),
      pick: (rows, value) => onPatch(rows, { status: value }, `Set ${human(value).toLowerCase()} on`),
    },
    {
      label: "Assign",
      icon: UserRound,
      options: [{ value: UNASSIGNED, label: "Unassigned" }, ...staff.map((user) => ({ value: user.id, label: user.full_name || user.email || user.id.slice(0, 8) }))],
      pick: (rows, value) => onPatch(rows, { assigned_staff_id: value === UNASSIGNED ? null : value }, value === UNASSIGNED ? "Unassigned" : "Assigned"),
    },
    {
      label: "Copy emails",
      icon: Copy,
      more: true,
      disabled: (rows) => (rows.some((a) => a.customer_email) ? false : "None of these have an email address."),
      run: async (rows) => {
        const emails = [...new Set(rows.map((a) => a.customer_email).filter(Boolean))];
        await navigator.clipboard.writeText(emails.join(", "));
        return `Copied ${emails.length} email address${emails.length === 1 ? "" : "es"}.`;
      },
    },
    {
      label: "Export CSV",
      icon: Download,
      run: (rows) =>
        exportCsv(
          "appointments",
          rows,
          [
            ["id", (a) => a.id],
            ["title", (a) => a.title],
            ["type", (a) => typeName(a)],
            ["status", (a) => a.status],
            ["start_time", (a) => a.start_time],
            ["end_time", (a) => a.end_time],
            ["customer", (a) => customerName(a)],
            ["email", (a) => a.customer_email],
            ["phone", (a) => a.customer_phone],
            ["company", (a) => a.company_name],
            ["location_type", (a) => a.location_type],
            ["address", (a) => addressOf(a)],
            ["assigned_staff", (a) => staffName(a.assigned_staff_id)],
            ["order", (a) => (a.related_order_id ? orderById.get(a.related_order_id)?.order_number ?? a.related_order_id : "")],
            ["customer_notes", (a) => a.customer_notes],
            ["internal_notes", (a) => a.internal_notes],
          ],
          APPOINTMENT_NOUN,
        ),
    },
    {
      label: "Cancel",
      icon: XCircle,
      destructive: true,
      show: (rows) => rows.some((row) => row.status !== "canceled"),
      confirm: {
        title: (rows) => `Cancel ${rows.length === 1 ? `“${rows[0].title}”` : `${rows.length} appointments`}?`,
        description: "They stay on the list marked Canceled. The customer isn't notified from here.",
        confirmLabel: "Cancel appointments",
      },
      run: (rows) => onPatch(rows.filter((row) => row.status !== "canceled"), { status: "canceled" }, "Canceled"),
    },
  ];

  return (
    <CollectionView<Appointment>
      items={appointments}
      loading={loading}
      error={error}
      onRetry={onRetry}
      getId={(a) => a.id}
      title={(a) => a.title}
      subtitle={(a) => `${customerName(a)} · ${fmtDate(a.start_time)} ${fmtTime(a.start_time)} - ${fmtTime(a.end_time)}`}
      media={(a) => {
        const color = a.appointment_type_id ? typeById.get(a.appointment_type_id)?.color : null;
        return (
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground" style={color ? { backgroundColor: `${color}26`, color } : undefined}>
            <CalendarClock className="h-4 w-4" />
          </span>
        );
      }}
      badge={(a) => <Badge className={badgeClass(a.status)}>{human(a.status)}</Badge>}
      meta={(a) => (
        <span className="flex flex-wrap items-center gap-x-2">
          <span>{typeName(a)}</span>
          <span className="text-muted-foreground/70">· {human(a.location_type)}</span>
          {a.assigned_staff_id && <span className="text-muted-foreground/70">· {staffName(a.assigned_staff_id)}</span>}
        </span>
      )}
      columns={columns}
      sorts={sorts}
      defaultSort={{ id: "when", dir: "asc" }}
      searchText={(a) =>
        [a.title, customerName(a), a.customer_email, a.customer_phone, a.company_name, typeName(a), human(a.status), human(a.location_type), addressOf(a), staffName(a.assigned_staff_id), a.customer_notes, a.internal_notes]
          .filter(Boolean)
          .join(" ")
      }
      filters={filters}
      stats={stats}
      boards={boards}
      dates={dates}
      map={
        hasAddresses
          ? {
              getLocation: (a) => {
                const address = addressOf(a);
                return address ? { address, label: `${a.title} · ${fmtDate(a.start_time)} ${fmtTime(a.start_time)}` } : null;
              },
              color: (a) => (a.status === "canceled" || a.status === "no_show" ? "#ef4444" : a.status === "pending" ? "#f59e0b" : undefined),
            }
          : undefined
      }
      actions={actions}
      onOpen={onOpen}
      storageKey="admin-bookings-appointments"
      defaultView="calendar"
      noun={APPOINTMENT_NOUN}
      empty="No appointments yet. Share the public booking page to start taking bookings."
    />
  );
}

function Overview({ appointments, types, notifications, onSelect, onEditType, onDeleteType }: { appointments: Appointment[]; types: AppointmentType[]; notifications: BookingData["notifications"]; onSelect: (appointment: Appointment) => void; onEditType: (type: AppointmentType) => void; onDeleteType: (id: string, name: string) => void }) {
  const upcoming = appointments.filter((appointment) => new Date(appointment.start_time) >= new Date()).slice(0, 8);
  return (
    <section className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
      <Card>
        <CardHeader className="pb-3"><CardTitle>Upcoming appointments</CardTitle><CardDescription>Newest public bookings and manually managed appointments.</CardDescription></CardHeader>
        <CardContent><AppointmentList compact appointments={upcoming} types={types} onSelect={onSelect} /></CardContent>
      </Card>
      <div className="space-y-4">
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-base">Appointment types</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {types.map((type) => (
              <div key={type.id} className="flex items-center justify-between gap-2 rounded-lg border bg-background/35 p-3 text-sm">
                <div className="min-w-0">
                  <div className="truncate font-medium">{type.name}</div>
                  <div className="text-xs text-muted-foreground">{type.duration_minutes} min · {human(type.location_type)}</div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Badge variant="outline" className="text-[10px]">{type.is_active ? "Active" : "Hidden"}</Badge>
                  <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => onEditType(type)} aria-label={`Edit ${type.name}`}>
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button variant="ghost" size="icon" className="h-7 w-7 text-red-500 hover:text-red-600" onClick={() => onDeleteType(type.id, type.name)} aria-label={`Delete ${type.name}`}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            ))}
            {!types.length && <div className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">No appointment types yet. Go to Availability to create one.</div>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-base">Notifications</CardTitle><CardDescription>Email/SMS hooks are tracked here.</CardDescription></CardHeader>
          <CardContent className="space-y-2">{notifications.slice(0, 6).map((item) => <div key={item.id} className="rounded-lg border bg-background/35 p-3 text-sm"><div className="flex items-center justify-between"><span>{human(item.notification_type)}</span><Badge className={badgeClass(item.status)}>{human(item.status)}</Badge></div><div className="mt-1 text-xs text-muted-foreground">{human(item.channel)} - {item.error_message || new Date(item.created_at).toLocaleString()}</div></div>)}{!notifications.length && <div className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">No notification history yet.</div>}</CardContent>
        </Card>
      </div>
    </section>
  );
}

function AppointmentList({ appointments, types, onSelect, compact = false }: { appointments: Appointment[]; types: AppointmentType[]; onSelect: (appointment: Appointment) => void; compact?: boolean }) {
  if (!appointments.length) return <div className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">No appointments found.</div>;
  return (
    <div className="overflow-hidden rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Appointment</TableHead>
            <TableHead>Customer</TableHead>
            {!compact && <TableHead>Type</TableHead>}
            <TableHead>Date</TableHead>
            <TableHead>Status</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {appointments.map((appointment) => {
            const type = types.find((item) => item.id === appointment.appointment_type_id);
            return (
              <TableRow key={appointment.id} className="cursor-pointer hover:bg-accent/45" onClick={() => onSelect(appointment)}>
                <TableCell><div className="font-medium">{appointment.title}</div><div className="text-xs text-muted-foreground">{human(appointment.location_type)}</div></TableCell>
                <TableCell><div>{[appointment.customer_first_name, appointment.customer_last_name].filter(Boolean).join(" ") || "Guest"}</div><div className="text-xs text-muted-foreground">{appointment.customer_email}</div></TableCell>
                {!compact && <TableCell>{type?.name || "Unlinked"}</TableCell>}
                <TableCell>{fmtDate(appointment.start_time)}<div className="text-xs text-muted-foreground">{fmtTime(appointment.start_time)} - {fmtTime(appointment.end_time)}</div></TableCell>
                <TableCell><Badge className={badgeClass(appointment.status)}>{human(appointment.status)}</Badge></TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

type CalendarIntegrationStatus = {
  id: string;
  account_email: string | null;
  calendar_name: string | null;
  is_active: boolean;
  token_expires_at: string | null;
} | null;

function CalendarConnectionCard() {
  const [status, setStatus] = useState<CalendarIntegrationStatus>(null);
  const [connectUrl, setConnectUrl] = useState("");
  const [configured, setConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [disconnecting, setDisconnecting] = useState(false);

  useEffect(() => {
    async function getToken() {
      const db = getSupabaseBrowserClient();
      return (await db?.auth.getSession())?.data.session?.access_token ?? null;
    }
    async function load() {
      try {
        const token = await getToken();
        const res = await fetch("/api/admin/calendar", {
          headers: token ? { authorization: `Bearer ${token}` } : {},
        });
        if (!res.ok) return;
        const data = await res.json() as { integration: CalendarIntegrationStatus; connectUrl: string; configured: boolean };
        setStatus(data.integration);
        setConnectUrl(data.connectUrl);
        setConfigured(data.configured);
      } finally {
        setLoading(false);
      }
    }
    load();
    // Handle redirect back from Google OAuth
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("calendar_connected")) {
        window.history.replaceState({}, "", window.location.pathname);
        load();
      }
    }
  }, []);

  async function disconnect() {
    setDisconnecting(true);
    try {
      const db = getSupabaseBrowserClient();
      const token = (await db?.auth.getSession())?.data.session?.access_token;
      await fetch("/api/admin/calendar", {
        method: "DELETE",
        headers: token ? { authorization: `Bearer ${token}` } : {},
      });
      setStatus(null);
    } finally {
      setDisconnecting(false);
    }
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2"><CalendarDays className="h-4 w-4" /> Google Calendar sync</CardTitle>
        <CardDescription>Two-way sync blocks your Google Calendar busy times from being booked and pushes new appointments to your calendar.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {loading ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>
        ) : !configured ? (
          <div className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground space-y-1">
            <div className="font-medium text-foreground">Not configured</div>
            <p>Add <code className="rounded bg-muted px-1 py-0.5 text-xs">GOOGLE_CALENDAR_CLIENT_ID</code> and <code className="rounded bg-muted px-1 py-0.5 text-xs">GOOGLE_CALENDAR_CLIENT_SECRET</code> to your environment variables to enable Google Calendar sync.</p>
          </div>
        ) : status?.is_active ? (
          <div className="space-y-3">
            <div className="flex items-start gap-2 rounded-lg border border-green-500/30 bg-green-500/5 p-3">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-green-500" />
              <div className="text-sm">
                <div className="font-medium text-green-700 dark:text-green-300">Connected</div>
                <div className="mt-0.5 text-xs text-muted-foreground">{status.account_email || status.calendar_name || "Google Calendar"}</div>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">Your Google Calendar busy times are now automatically blocked from public booking. New appointments will be pushed to your calendar.</p>
            <Button variant="outline" size="sm" className="w-full text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={disconnect} disabled={disconnecting}>
              <Link2Off className="mr-2 h-3.5 w-3.5" />{disconnecting ? "Disconnecting…" : "Disconnect Google Calendar"}
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">Connect your Google Calendar to automatically block busy times and prevent double-booking.</p>
            <Button className="w-full" asChild>
              <a href={connectUrl}><Link2 className="mr-2 h-4 w-4" />Connect Google Calendar</a>
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function AvailabilityView(props: {
  types: AppointmentType[];
  rules: AvailabilityRule[];
  blockedTimes: BlockedTime[];
  typeForm: { name: string; slug: string; description: string; duration_minutes: string; location_type: string };
  setTypeForm: (form: { name: string; slug: string; description: string; duration_minutes: string; location_type: string }) => void;
  ruleForm: { day_of_week: string; start_time: string; end_time: string; appointment_type_id: string };
  setRuleForm: (form: { day_of_week: string; start_time: string; end_time: string; appointment_type_id: string }) => void;
  blockForm: { title: string; start_time: string; end_time: string; reason: string };
  setBlockForm: (form: { title: string; start_time: string; end_time: string; reason: string }) => void;
  onCreateType: () => void;
  onCreateRule: () => void;
  onCreateBlock: () => void;
}) {
  return (
    <section className="grid gap-4 xl:grid-cols-3">
      <Card>
        <CardHeader className="pb-3"><CardTitle>Appointment types</CardTitle><CardDescription>Create services customers can book.</CardDescription></CardHeader>
        <CardContent className="space-y-3">
          <Input placeholder="Name" value={props.typeForm.name} onChange={(event) => props.setTypeForm({ ...props.typeForm, name: event.target.value })} />
          <Input placeholder="Slug (optional)" value={props.typeForm.slug} onChange={(event) => props.setTypeForm({ ...props.typeForm, slug: event.target.value })} />
          <Textarea placeholder="Description" value={props.typeForm.description} onChange={(event) => props.setTypeForm({ ...props.typeForm, description: event.target.value })} />
          <div className="grid gap-2 sm:grid-cols-2">
            <Input type="number" min="5" placeholder="Duration minutes" value={props.typeForm.duration_minutes} onChange={(event) => props.setTypeForm({ ...props.typeForm, duration_minutes: event.target.value })} />
            <Select value={props.typeForm.location_type} onValueChange={(value) => props.setTypeForm({ ...props.typeForm, location_type: value })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{LOCATION_OPTIONS.map((type) => <SelectItem key={type} value={type}>{human(type)}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <Button className="w-full" onClick={props.onCreateType}><Plus className="mr-2 h-4 w-4" />Add appointment type</Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3"><CardTitle>Weekly availability</CardTitle><CardDescription>Public booking uses these working windows.</CardDescription></CardHeader>
        <CardContent className="space-y-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <Select value={props.ruleForm.day_of_week} onValueChange={(value) => props.setRuleForm({ ...props.ruleForm, day_of_week: value })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{DAYS.map((day, index) => <SelectItem key={day} value={String(index)}>{day}</SelectItem>)}</SelectContent>
            </Select>
            <Select value={props.ruleForm.appointment_type_id} onValueChange={(value) => props.setRuleForm({ ...props.ruleForm, appointment_type_id: value })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="all">All appointment types</SelectItem>{props.types.map((type) => <SelectItem key={type.id} value={type.id}>{type.name}</SelectItem>)}</SelectContent>
            </Select>
            <Input type="time" value={props.ruleForm.start_time} onChange={(event) => props.setRuleForm({ ...props.ruleForm, start_time: event.target.value })} />
            <Input type="time" value={props.ruleForm.end_time} onChange={(event) => props.setRuleForm({ ...props.ruleForm, end_time: event.target.value })} />
          </div>
          <Button className="w-full" onClick={props.onCreateRule}><Clock className="mr-2 h-4 w-4" />Add availability</Button>
          <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
            {props.rules.map((rule) => <div key={rule.id} className="rounded-lg border bg-background/35 p-3 text-sm"><div className="font-medium">{DAYS[rule.day_of_week]} {String(rule.start_time).slice(0, 5)} - {String(rule.end_time).slice(0, 5)}</div><div className="text-xs text-muted-foreground">{props.types.find((type) => type.id === rule.appointment_type_id)?.name || "All appointment types"}</div></div>)}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3"><CardTitle>Blocked time</CardTitle><CardDescription>Manual unavailable windows prevent public booking.</CardDescription></CardHeader>
        <CardContent className="space-y-3">
          <Input placeholder="Title" value={props.blockForm.title} onChange={(event) => props.setBlockForm({ ...props.blockForm, title: event.target.value })} />
          <Input type="datetime-local" value={props.blockForm.start_time} onChange={(event) => props.setBlockForm({ ...props.blockForm, start_time: event.target.value })} />
          <Input type="datetime-local" value={props.blockForm.end_time} onChange={(event) => props.setBlockForm({ ...props.blockForm, end_time: event.target.value })} />
          <Textarea placeholder="Reason" value={props.blockForm.reason} onChange={(event) => props.setBlockForm({ ...props.blockForm, reason: event.target.value })} />
          <Button className="w-full" onClick={props.onCreateBlock}>Block time</Button>
          <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
            {props.blockedTimes.map((item) => <div key={item.id} className="rounded-lg border bg-background/35 p-3 text-sm"><div className="font-medium">{item.title}</div><div className="text-xs text-muted-foreground">{fmtDate(item.start_time)} {fmtTime(item.start_time)} - {fmtTime(item.end_time)}</div></div>)}
            {!props.blockedTimes.length && <div className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">No blocked time yet.</div>}
          </div>
        </CardContent>
      </Card>

      <CalendarConnectionCard />
    </section>
  );
}

function AppointmentSheet(props: {
  appointment: Appointment | null;
  type: AppointmentType | null;
  users: BookingData["users"];
  orders: BookingData["orders"];
  jobs: BookingData["productionJobs"];
  onOpenChange: (open: boolean) => void;
  onSave: (updates: Record<string, unknown>) => void;
}) {
  const [status, setStatus] = useState("confirmed");
  const [internalNotes, setInternalNotes] = useState("");
  const [assignedStaffId, setAssignedStaffId] = useState("none");
  const [relatedOrderId, setRelatedOrderId] = useState("none");
  const [relatedJobId, setRelatedJobId] = useState("none");

  useEffect(() => {
    setStatus(props.appointment?.status || "confirmed");
    setInternalNotes(props.appointment?.internal_notes || "");
    setAssignedStaffId(props.appointment?.assigned_staff_id || "none");
    setRelatedOrderId(props.appointment?.related_order_id || "none");
    setRelatedJobId(props.appointment?.related_job_id || "none");
  }, [props.appointment]);

  return (
    <Sheet open={Boolean(props.appointment)} onOpenChange={props.onOpenChange}>
      <SheetContent className="overflow-y-auto sm:max-w-2xl">
        {props.appointment && (
          <>
            <SheetHeader>
              <SheetTitle>{props.appointment.title}</SheetTitle>
              <SheetDescription>{props.type?.name || "Appointment"} - {fmtDate(props.appointment.start_time)} at {fmtTime(props.appointment.start_time)}</SheetDescription>
            </SheetHeader>
            <div className="mt-6 space-y-5">
              <div className="grid gap-3 sm:grid-cols-2">
                <SummaryTile label="Customer">{[props.appointment.customer_first_name, props.appointment.customer_last_name].filter(Boolean).join(" ") || "Guest"}</SummaryTile>
                <SummaryTile label="Email">{props.appointment.customer_email || "Missing"}</SummaryTile>
                <SummaryTile label="Phone">{props.appointment.customer_phone || "Missing"}</SummaryTile>
                <SummaryTile label="Location">{human(props.appointment.location_type)}</SummaryTile>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="grid gap-2"><label className="text-xs font-medium text-muted-foreground">Status</label><Select value={status} onValueChange={setStatus}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{STATUS_OPTIONS.map((item) => <SelectItem key={item} value={item}>{human(item)}</SelectItem>)}</SelectContent></Select></div>
                <div className="grid gap-2"><label className="text-xs font-medium text-muted-foreground">Assigned staff</label><Select value={assignedStaffId} onValueChange={setAssignedStaffId}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">Unassigned</SelectItem>{props.users.map((user) => <SelectItem key={user.id} value={user.id}>{user.full_name || user.email || user.id.slice(0, 8)}</SelectItem>)}</SelectContent></Select></div>
                <div className="grid gap-2"><label className="text-xs font-medium text-muted-foreground">Related order</label><Select value={relatedOrderId} onValueChange={setRelatedOrderId}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">No order</SelectItem>{props.orders.map((order) => <SelectItem key={order.id} value={order.id}>{order.order_number || order.company || order.id.slice(0, 8)}</SelectItem>)}</SelectContent></Select></div>
                <div className="grid gap-2"><label className="text-xs font-medium text-muted-foreground">Related production job</label><Select value={relatedJobId} onValueChange={setRelatedJobId}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">No job</SelectItem>{props.jobs.map((job) => <SelectItem key={job.id} value={job.id}>{job.station || job.status || job.id.slice(0, 8)}</SelectItem>)}</SelectContent></Select></div>
              </div>

              <div className="grid gap-2">
                <label className="text-xs font-medium text-muted-foreground">Internal notes</label>
                <Textarea value={internalNotes} onChange={(event) => setInternalNotes(event.target.value)} placeholder="Staff-only appointment notes." />
              </div>

              {props.appointment.customer_notes && <div className="rounded-lg border bg-background/35 p-3 text-sm"><div className="mb-1 text-xs font-medium text-muted-foreground">Customer message</div>{props.appointment.customer_notes}</div>}

              <Button className="w-full" onClick={() => props.onSave({
                status,
                internal_notes: internalNotes,
                assigned_staff_id: assignedStaffId === "none" ? null : assignedStaffId,
                related_order_id: relatedOrderId === "none" ? null : relatedOrderId,
                related_job_id: relatedJobId === "none" ? null : relatedJobId,
              })}><ShieldCheck className="mr-2 h-4 w-4" />Save appointment</Button>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function SummaryTile({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="rounded-lg border bg-background/35 p-3">
      <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="mt-1 text-sm font-medium">{children}</div>
    </div>
  );
}

function TypeSheet(props: {
  type: AppointmentType | null;
  onOpenChange: (open: boolean) => void;
  onSave: (id: string, updates: Record<string, unknown>) => void;
}) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [duration, setDuration] = useState("30");
  const [locationType, setLocationType] = useState("phone_call");
  const [bufferBefore, setBufferBefore] = useState("0");
  const [bufferAfter, setBufferAfter] = useState("0");
  const [minNotice, setMinNotice] = useState("120");
  const [maxDays, setMaxDays] = useState("30");
  const [meetingUrl, setMeetingUrl] = useState("");
  const [isActive, setIsActive] = useState("true");

  useEffect(() => {
    if (!props.type) return;
    setName(props.type.name);
    setDescription(props.type.description || "");
    setDuration(String(props.type.duration_minutes));
    setLocationType(props.type.location_type);
    setBufferBefore(String(props.type.buffer_before_minutes));
    setBufferAfter(String(props.type.buffer_after_minutes));
    setMinNotice(String(props.type.min_notice_minutes));
    setMaxDays(String(props.type.max_days_in_advance));
    setMeetingUrl(props.type.meeting_url || "");
    setIsActive(props.type.is_active ? "true" : "false");
  }, [props.type]);

  return (
    <Sheet open={Boolean(props.type)} onOpenChange={props.onOpenChange}>
      <SheetContent className="overflow-y-auto sm:max-w-lg">
        {props.type && (
          <>
            <SheetHeader>
              <SheetTitle>Edit appointment type</SheetTitle>
              <SheetDescription>{props.type.slug}</SheetDescription>
            </SheetHeader>
            <div className="mt-6 space-y-4">
              <div className="grid gap-2">
                <label className="text-xs font-medium text-muted-foreground">Name</label>
                <Input value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div className="grid gap-2">
                <label className="text-xs font-medium text-muted-foreground">Description</label>
                <Textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Optional description shown to customers" className="resize-none" />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="grid gap-2">
                  <label className="text-xs font-medium text-muted-foreground">Duration (minutes)</label>
                  <Input type="number" min="5" value={duration} onChange={(e) => setDuration(e.target.value)} />
                </div>
                <div className="grid gap-2">
                  <label className="text-xs font-medium text-muted-foreground">Location type</label>
                  <Select value={locationType} onValueChange={setLocationType}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>{LOCATION_OPTIONS.map((opt) => <SelectItem key={opt} value={opt}>{human(opt)}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="grid gap-2">
                  <label className="text-xs font-medium text-muted-foreground">Buffer before (min)</label>
                  <Input type="number" min="0" value={bufferBefore} onChange={(e) => setBufferBefore(e.target.value)} />
                </div>
                <div className="grid gap-2">
                  <label className="text-xs font-medium text-muted-foreground">Buffer after (min)</label>
                  <Input type="number" min="0" value={bufferAfter} onChange={(e) => setBufferAfter(e.target.value)} />
                </div>
                <div className="grid gap-2">
                  <label className="text-xs font-medium text-muted-foreground">Min notice (min)</label>
                  <Input type="number" min="0" value={minNotice} onChange={(e) => setMinNotice(e.target.value)} />
                </div>
                <div className="grid gap-2">
                  <label className="text-xs font-medium text-muted-foreground">Max days in advance</label>
                  <Input type="number" min="1" value={maxDays} onChange={(e) => setMaxDays(e.target.value)} />
                </div>
              </div>
              {(locationType === "video_meeting" || locationType === "custom_location") && (
                <div className="grid gap-2">
                  <label className="text-xs font-medium text-muted-foreground">Meeting URL</label>
                  <Input type="url" value={meetingUrl} onChange={(e) => setMeetingUrl(e.target.value)} placeholder="https://..." />
                </div>
              )}
              <div className="grid gap-2">
                <label className="text-xs font-medium text-muted-foreground">Visibility</label>
                <Select value={isActive} onValueChange={setIsActive}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="true">Active — visible to customers</SelectItem>
                    <SelectItem value="false">Hidden — not bookable</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Button className="w-full" onClick={() => props.onSave(props.type!.id, {
                name,
                description,
                duration_minutes: Number(duration) || 30,
                location_type: locationType,
                buffer_before_minutes: Number(bufferBefore) || 0,
                buffer_after_minutes: Number(bufferAfter) || 0,
                min_notice_minutes: Number(minNotice) || 0,
                max_days_in_advance: Number(maxDays) || 30,
                meeting_url: meetingUrl || null,
                is_active: isActive === "true",
              })}>
                <ShieldCheck className="mr-2 h-4 w-4" />Save changes
              </Button>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
