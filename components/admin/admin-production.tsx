"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlarmClock, CalendarClock, CalendarRange, CheckCircle2, CircleDot, Download, Factory, FileCheck2, Hash, MapPin, PauseCircle, Plus, UserRound } from "lucide-react";

import { createProductionJob, getCurrentAdminProfile, loadAdminDashboardData, updateProductionJob } from "@/lib/admin/admin-api";
import type { AdminDashboardData, ProductionJob } from "@/lib/admin/types";
import { OFFICE_STAFF_ROLES, roleIn } from "@/lib/rbac/roles";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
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
import { IconTile } from "@/components/admin/collection/kit";
import { loadOrderExtras, orderAddress, type OrderExtra } from "@/components/admin/orders/collection-helpers";
import { bulkMessage, exportCsv, forEachRow, localDay } from "@/components/admin/production/csv";
import { AdminShell } from "@/components/admin/shell/admin-shell";

const productionStatuses = ["new", "file_check", "design_needed", "proof_pending", "proof_approved", "print_ready", "printing", "finishing", "install_scheduled", "ready", "completed", "on_hold"];
const stations = ["Prepress", "Design", "Print", "Finishing", "Install", "QC", "Shipping"];
const staffRoles = new Set(["super_admin", "admin", "employee", "staff", "production_manager", "designer", "installer", "customer_support"]);
const UNASSIGNED = "__unassigned__";
const JOB_NOUN: [string, string] = ["job", "jobs"];

function human(value: string | null | undefined) {
  return String(value || "unknown").replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatDate(value: string | null | undefined) {
  if (!value) return "Not set";
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(new Date(value));
}

function dateInput(value: string | null | undefined) {
  return value ? new Date(value).toISOString().slice(0, 10) : "";
}

function statusTone(status: string) {
  if (["completed", "ready", "proof_approved"].includes(status)) return "border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
  if (["file_check", "proof_pending", "print_ready", "printing", "finishing", "install_scheduled"].includes(status)) return "border-primary/20 bg-primary/15 text-lime-800 dark:text-lime-200";
  if (["design_needed", "on_hold"].includes(status)) return "border-red-500/20 bg-red-500/10 text-red-700 dark:text-red-300";
  return "border-border bg-secondary text-secondary-foreground";
}

const isDone = (job: ProductionJob) => ["completed", "ready"].includes(job.status);
const startOfDay = (date = new Date()) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const isOverdue = (job: ProductionJob) => Boolean(job.due_at) && !isDone(job) && new Date(job.due_at as string) < startOfDay();

/** Everything the job's views need to show its order, product and assignee. */
type JobLinks = { orderNumber: string; customer: string; product: string; category: string; assignee: string | null };

export function AdminProduction() {
  const [authState, setAuthState] = useState<"checking" | "allowed" | "denied">("checking");
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedJob, setSelectedJob] = useState<ProductionJob | null>(null);
  const [message, setMessage] = useState<CollectionMessage | null>(null);
  // Job sites on the map are the order's shipping address: a customer detail,
  // so only office staff load them (production roles get no contact fields).
  const [officeStaff, setOfficeStaff] = useState(false);
  const [extras, setExtras] = useState<{ orders: Map<string, OrderExtra>; userAddresses: Map<string, string> } | null>(null);

  const load = useCallback(async (withAddresses?: boolean) => {
    try {
      const next = await loadAdminDashboardData();
      setData(next);
      setLoadError(null);
      if (withAddresses) setExtras(await loadOrderExtras(next.productionJobs.map((job) => job.order_id)));
      return next;
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not load production jobs.");
      return null;
    }
  }, []);

  useEffect(() => {
    async function boot() {
      const profile = await getCurrentAdminProfile();
      if (!profile && process.env.NEXT_PUBLIC_SUPABASE_URL) {
        setAuthState("denied");
        return;
      }
      setAuthState("allowed");
      const office = roleIn(profile?.role, OFFICE_STAFF_ROLES);
      setOfficeStaff(office);
      await load(office);
    }
    boot();
  }, [load]);

  async function refresh(openJobId?: string) {
    const next = await load(officeStaff);
    if (next && openJobId) setSelectedJob(next.productionJobs.find((job) => job.id === openJobId) ?? null);
  }

  const orders = useMemo(() => data?.orders ?? [], [data]);
  const jobs = useMemo(() => data?.productionJobs ?? [], [data]);
  const users = useMemo(() => data?.users ?? [], [data]);
  const orderItems = useMemo(() => data?.orderItems ?? [], [data]);
  const staff = useMemo(() => users.filter((user) => staffRoles.has(user.role)), [users]);

  // One lookup per job instead of a find() per cell.
  const links = useMemo(() => {
    const orderById = new Map(orders.map((order) => [order.id, order]));
    const itemById = new Map(orderItems.map((item) => [item.id, item]));
    const userById = new Map(users.map((user) => [user.id, user]));
    const out = new Map<string, JobLinks>();
    for (const job of jobs) {
      const order = orderById.get(job.order_id);
      const item = job.order_item_id ? itemById.get(job.order_item_id) : undefined;
      const assignee = job.assigned_staff_id ? userById.get(job.assigned_staff_id) : undefined;
      out.set(job.id, {
        orderNumber: order?.order_number || job.orders?.order_number || job.order_id.slice(0, 8),
        customer: order?.users?.full_name || order?.company || order?.customer_email || "Customer not linked",
        product: item?.products?.name || job.order_items?.products?.name || "General production job",
        category: item?.products?.category || job.order_items?.products?.category || "No product line selected",
        assignee: assignee ? assignee.full_name || assignee.email || "Staff" : null,
      });
    }
    return out;
  }, [jobs, orderItems, orders, users]);
  const linkOf = useCallback((job: ProductionJob): JobLinks => links.get(job.id) ?? { orderNumber: job.order_id.slice(0, 8), customer: "Customer not linked", product: "General production job", category: "", assignee: null }, [links]);

  const siteOf = useCallback(
    (job: ProductionJob) => {
      if (!officeStaff || !extras) return null;
      const order = orders.find((item) => item.id === job.order_id);
      return orderAddress(extras.orders.get(job.order_id), extras.userAddresses, order?.user_id)?.address ?? null;
    },
    [extras, officeStaff, orders],
  );

  const stats: CollectionStat<ProductionJob>[] = [
    { id: "active", label: "Active jobs", icon: Factory, filter: "active", value: (shown) => shown.filter((job) => !isDone(job)).length, hint: () => "Not completed or ready" },
    { id: "overdue", label: "Overdue", icon: AlarmClock, tone: "bad", filter: "overdue", value: (shown) => shown.filter(isOverdue).length, hint: () => "Past the due date" },
    { id: "due-week", label: "Due in 7 days", icon: CalendarClock, tone: "warn", filter: "due-week", value: (shown) => { const today = startOfDay(); const weekOut = new Date(today.getTime() + 7 * 86400000); return shown.filter((job) => Boolean(job.due_at) && !isDone(job) && new Date(job.due_at as string) >= today && new Date(job.due_at as string) < weekOut).length; } },
    { id: "design", label: "Design queue", icon: CircleDot, filter: "status-design_needed", value: (shown) => shown.filter((job) => job.status === "design_needed").length, hint: () => "Needs design work" },
    { id: "proof", label: "Proof pending", icon: FileCheck2, filter: "status-proof_pending", value: (shown) => shown.filter((job) => job.status === "proof_pending").length, hint: () => "Awaiting approval" },
    { id: "print", label: "Print floor", icon: CheckCircle2, value: (shown) => shown.filter((job) => ["print_ready", "printing", "finishing"].includes(job.status)).length, hint: () => "Print ready, printing, finishing" },
    { id: "hold", label: "On hold", icon: PauseCircle, filter: "status-on_hold", value: (shown) => shown.filter((job) => job.status === "on_hold").length, hint: () => "Blocked jobs" },
    { id: "unassigned", label: "Unassigned", icon: UserRound, filter: "unassigned", value: (shown) => shown.filter((job) => !job.assigned_staff_id && !isDone(job)).length },
  ];

  // Saves one job with a few fields changed, keeping the rest as they are.
  const saveJob = useCallback(
    (job: ProductionJob, patch: Partial<{ status: string; station: string; priority: number; dueAt: string; assignedStaffId: string | null }>) =>
      updateProductionJob({
        jobId: job.id,
        orderId: job.order_id,
        status: patch.status ?? job.status,
        priority: patch.priority ?? Number(job.priority ?? 100),
        station: patch.station ?? job.station ?? "Prepress",
        dueAt: patch.dueAt ?? dateInput(job.due_at),
        assignedStaffId: (patch.assignedStaffId === undefined ? job.assigned_staff_id : patch.assignedStaffId) || undefined,
        notes: job.notes ?? "",
      }),
    [],
  );

  const bulkSave = useCallback(
    async (rows: ProductionJob[], patch: Parameters<typeof saveJob>[1], verb: string) => {
      // Show the change at once; the reload below brings back the saved state.
      setData((current) =>
        current
          ? {
              ...current,
              productionJobs: current.productionJobs.map((job) =>
                rows.some((row) => row.id === job.id)
                  ? {
                      ...job,
                      ...(patch.status ? { status: patch.status } : {}),
                      ...(patch.station ? { station: patch.station } : {}),
                      ...(patch.priority !== undefined ? { priority: patch.priority } : {}),
                      ...(patch.assignedStaffId !== undefined ? { assigned_staff_id: patch.assignedStaffId } : {}),
                      ...(patch.dueAt ? { due_at: new Date(`${patch.dueAt}T12:00:00`).toISOString() } : {}),
                    }
                  : job,
              ),
            }
          : current,
      );
      const result = await forEachRow(rows, (row) => saveJob(row, patch));
      await load();
      return bulkMessage(result, verb, JOB_NOUN);
    },
    [load, saveJob],
  );

  const assigneeLanes = useMemo(() => {
    const used = new Set(jobs.map((job) => job.assigned_staff_id).filter(Boolean));
    return staff.filter((user) => used.has(user.id) || staff.length <= 12);
  }, [jobs, staff]);

  // ── Columns, sorts, filters ──
  const columns: CollectionColumn<ProductionJob>[] = useMemo(
    () => [
      { id: "priority", label: "Priority", sort: (job) => Number(job.priority ?? 100), className: "w-20 font-mono text-xs", cell: (job) => job.priority ?? 100 },
      {
        id: "job",
        label: "Job",
        sort: (job) => linkOf(job).product.toLowerCase(),
        className: "min-w-[14rem]",
        cell: (job) => (
          <div className="min-w-0">
            <div className="truncate font-medium">{linkOf(job).product}</div>
            <div className="truncate text-xs text-muted-foreground">{linkOf(job).category}</div>
          </div>
        ),
      },
      {
        id: "order",
        label: "Order / customer",
        sort: (job) => linkOf(job).orderNumber,
        cell: (job) => (
          <div className="min-w-0">
            <div className="font-mono text-xs">#{linkOf(job).orderNumber}</div>
            <div className="truncate text-xs text-muted-foreground">{linkOf(job).customer}</div>
          </div>
        ),
      },
      { id: "station", label: "Station", sort: (job) => stations.indexOf(job.station || "Prepress"), cell: (job) => job.station || "Prepress" },
      { id: "status", label: "Status", sort: (job) => productionStatuses.indexOf(job.status), cell: (job) => <Badge className={cn("border", statusTone(job.status))}>{human(job.status)}</Badge> },
      { id: "assigned", label: "Assigned", sort: (job) => linkOf(job).assignee?.toLowerCase() ?? null, cell: (job) => linkOf(job).assignee || <span className="text-muted-foreground">Unassigned</span> },
      {
        id: "due",
        label: "Due",
        sort: (job) => job.due_at,
        className: "whitespace-nowrap",
        cell: (job) => <span className={cn(isOverdue(job) && "font-medium text-red-600 dark:text-red-300")}>{formatDate(job.due_at)}</span>,
      },
    ],
    [linkOf],
  );

  const sorts: CollectionSort<ProductionJob>[] = useMemo(
    () => [
      { id: "created", label: "Created", get: (job) => job.created_at ?? null },
      { id: "updated", label: "Updated", get: (job) => job.updated_at ?? null },
    ],
    [],
  );

  const filters: CollectionFilter<ProductionJob>[] = useMemo(() => {
    const today = startOfDay();
    const weekOut = new Date(today.getTime() + 7 * 86400000);
    const presentStatuses = productionStatuses.filter((status) => jobs.some((job) => job.status === status));
    const presentStations = stations.filter((station) => jobs.some((job) => (job.station || "Prepress") === station));
    return [
      { id: "active", label: "Active (not done)", icon: Factory, test: (job) => !isDone(job) },
      { id: "overdue", label: "Overdue", icon: AlarmClock, test: isOverdue },
      { id: "due-week", label: "Due in 7 days", icon: CalendarClock, test: (job) => Boolean(job.due_at) && !isDone(job) && new Date(job.due_at as string) >= today && new Date(job.due_at as string) < weekOut },
      { id: "no-due", label: "No due date", test: (job) => !job.due_at },
      { id: "unassigned", label: "Unassigned", icon: UserRound, test: (job) => !job.assigned_staff_id },
      ...presentStatuses.map((status) => ({ id: `status-${status}`, label: human(status), group: "Status", test: (job: ProductionJob) => job.status === status })),
      ...presentStations.map((station) => ({ id: `station-${station}`, label: station, group: "Station", test: (job: ProductionJob) => (job.station || "Prepress") === station })),
      ...assigneeLanes
        .filter((user) => jobs.some((job) => job.assigned_staff_id === user.id))
        .map((user) => ({ id: `staff-${user.id}`, label: user.full_name || user.email || "Staff", group: "Assigned", test: (job: ProductionJob) => job.assigned_staff_id === user.id })),
    ];
  }, [assigneeLanes, jobs]);

  const dates: CollectionDate<ProductionJob>[] = useMemo(
    () => [
      { id: "due", label: "Due date", get: (job) => job.due_at },
      { id: "started", label: "Started", get: (job) => job.started_at ?? null },
      { id: "completed", label: "Completed", get: (job) => job.completed_at ?? null },
      { id: "created", label: "Created", get: (job) => job.created_at ?? null },
    ],
    [],
  );

  // ── Boards: drag a card to change its status, station or assignee ──
  const boards: CollectionBoard<ProductionJob>[] = useMemo(
    () => [
      {
        id: "status",
        label: "Status",
        lanes: productionStatuses.map((status) => ({ id: status, label: <Badge className={cn("border", statusTone(status))}>{human(status)}</Badge> })),
        lane: (job) => job.status,
        onMove: (rows, lane) => bulkSave(rows.filter((row) => row.status !== lane), { status: lane }, `Moved to ${human(lane)}:`),
      },
      {
        id: "station",
        label: "Station",
        lanes: stations.map((station) => ({ id: station, label: station })),
        lane: (job) => job.station || "Prepress",
        onMove: (rows, lane) => bulkSave(rows.filter((row) => (row.station || "Prepress") !== lane), { station: lane }, `Moved to ${lane}:`),
      },
      {
        id: "assignee",
        label: "Assigned",
        lanes: [
          { id: UNASSIGNED, label: <span className="text-muted-foreground">Unassigned</span> },
          ...assigneeLanes.map((user) => ({ id: user.id, label: user.full_name || user.email || "Staff" })),
        ],
        lane: (job) => job.assigned_staff_id || UNASSIGNED,
        onMove: (rows, lane) =>
          bulkSave(rows, { assignedStaffId: lane === UNASSIGNED ? null : lane }, lane === UNASSIGNED ? "Unassigned" : `Assigned to ${staff.find((user) => user.id === lane)?.full_name || "staff"}:`),
      },
    ],
    [assigneeLanes, bulkSave, staff],
  );

  // ── Quick actions on ticked jobs ──
  const actions: CollectionAction<ProductionJob>[] = [
    {
      label: "Status",
      icon: CircleDot,
      options: productionStatuses.map((status) => ({ value: status, label: human(status) })),
      pick: (rows, value) => bulkSave(rows, { status: value }, `Set ${human(value).toLowerCase()} on`),
    },
    {
      label: "Station",
      icon: MapPin,
      options: stations.map((station) => ({ value: station, label: station })),
      pick: (rows, value) => bulkSave(rows, { station: value }, `Moved to ${value}:`),
    },
    {
      label: "Assign",
      icon: UserRound,
      options: [{ value: UNASSIGNED, label: "Unassigned" }, ...staff.map((user) => ({ value: user.id, label: user.full_name || user.email || user.id.slice(0, 8) }))],
      pick: (rows, value) => bulkSave(rows, { assignedStaffId: value === UNASSIGNED ? null : value }, value === UNASSIGNED ? "Unassigned" : "Assigned"),
    },
    {
      label: "Due date",
      icon: CalendarClock,
      when: { submit: "Set due date", mode: "date", onSubmit: (rows, iso) => bulkSave(rows, { dueAt: localDay(iso) }, `Due ${formatDate(`${localDay(iso)}T12:00:00`)} on`) },
    },
    {
      label: "Priority",
      icon: Hash,
      more: true,
      input: {
        placeholder: "100",
        submit: "Set priority",
        type: "number",
        min: 1,
        step: 1,
        initial: (rows) => {
          const set = new Set(rows.map((row) => String(row.priority ?? 100)));
          return set.size === 1 ? [...set][0] : "";
        },
        validate: (value) => (Number.isFinite(Number(value)) && Number(value) >= 1 ? null : "A whole number, 1 or more."),
        onSubmit: (rows, value) => bulkSave(rows, { priority: Math.round(Number(value)) }, `Priority ${Math.round(Number(value))} on`),
      },
    },
    {
      label: "Export CSV",
      icon: Download,
      more: true,
      run: (rows) =>
        exportCsv(
          "production-jobs",
          rows,
          [
            ["id", (job) => job.id],
            ["order_number", (job) => linkOf(job).orderNumber],
            ["customer", (job) => linkOf(job).customer],
            ["product", (job) => linkOf(job).product],
            ["category", (job) => linkOf(job).category],
            ["status", (job) => job.status],
            ["station", (job) => job.station || "Prepress"],
            ["priority", (job) => job.priority ?? 100],
            ["assigned_to", (job) => linkOf(job).assignee ?? ""],
            ["due_at", (job) => job.due_at],
            ["started_at", (job) => job.started_at],
            ["completed_at", (job) => job.completed_at],
            ["notes", (job) => job.notes],
            ["created_at", (job) => job.created_at],
          ],
          JOB_NOUN,
        ),
    },
  ];

  return (
    <AdminShell crumb={["Production"]}>
      {() => (
        <>
          {authState === "checking" && <Card><CardContent className="p-5 text-sm text-muted-foreground">Checking admin access...</CardContent></Card>}
          {authState === "denied" && (
            <Card className="border-red-500/30"><CardContent className="p-5"><div className="font-semibold text-red-600 dark:text-red-300">Admin access required</div><Button className="mt-4" asChild><a href="/login?redirect=/admin/production">Go to login</a></Button></CardContent></Card>
          )}
          {authState === "allowed" && (
            <>
              <div className="mb-5 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
                <div>
                  <h1 className="text-[25px] font-semibold tracking-tight">Production command center</h1>
                  <p className="mt-1 max-w-3xl text-sm leading-5 text-muted-foreground">
                    Create jobs from orders, connect products and line items, assign staff, track proofing, print, finishing, install, and shipping handoff.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button asChild variant="outline">
                    <Link href="/admin/production-schedule"><CalendarRange className="h-4 w-4" /> Manage Projects</Link>
                  </Button>
                  <Button onClick={() => setCreateOpen(true)}><Plus className="h-4 w-4" /> Create job</Button>
                </div>
              </div>


              <CollectionView<ProductionJob>
                items={jobs}
                loading={!data && !loadError}
                error={loadError}
                onRetry={() => void load(officeStaff)}
                getId={(job) => job.id}
                title={(job) => linkOf(job).product}
                subtitle={(job) => `#${linkOf(job).orderNumber} · ${linkOf(job).customer}`}
                media={() => <IconTile icon={Factory} />}
                badge={(job) => (
                  <>
                    <Badge className={cn("border", statusTone(job.status))}>{human(job.status)}</Badge>
                    {isOverdue(job) && <Badge className="border border-red-500/20 bg-red-500/10 text-red-700 dark:text-red-300">Overdue</Badge>}
                  </>
                )}
                meta={(job) => (
                  <span className="flex flex-wrap items-center gap-x-2">
                    <span>{job.station || "Prepress"}</span>
                    <span className="text-muted-foreground/70">· Due {formatDate(job.due_at)}</span>
                    {linkOf(job).assignee && <span className="text-muted-foreground/70">· {linkOf(job).assignee}</span>}
                  </span>
                )}
                columns={columns}
                sorts={sorts}
                defaultSort={{ id: "priority", dir: "asc" }}
                searchText={(job) => {
                  const link = linkOf(job);
                  return [job.status, human(job.status), job.station, job.notes, link.orderNumber, link.customer, link.product, link.category, link.assignee].filter(Boolean).join(" ");
                }}
                filters={filters}
                stats={stats}
                boards={boards}
                dates={dates}
                map={
                  officeStaff
                    ? {
                        getLocation: (job) => {
                          const address = siteOf(job);
                          return address ? { address, label: `#${linkOf(job).orderNumber} · ${linkOf(job).product}` } : null;
                        },
                        color: (job) => (isOverdue(job) ? "#ef4444" : job.status === "on_hold" ? "#f59e0b" : isDone(job) ? "#10b981" : undefined),
                      }
                    : undefined
                }
                actions={actions}
                onOpen={(job) => setSelectedJob(job)}
                storageKey="admin-production-jobs"
                defaultView="board"
                noun={JOB_NOUN}
                empty="No production jobs yet. Create one from an order."
                message={message}
              />
            </>
          )}

        <ProductionJobSheet
          open={createOpen}
          onOpenChange={setCreateOpen}
          data={data}
          staff={staff}
          onSave={async (input) => {
            const job = await createProductionJob(input);
            await refresh(job.id);
            setMessage({ text: "Production job created." });
          }}
        />
        <ProductionJobSheet
          open={Boolean(selectedJob)}
          onOpenChange={(open) => {
            if (!open) setSelectedJob(null);
          }}
          job={selectedJob}
          data={data}
          staff={staff}
          onSave={async (input) => {
            if (!selectedJob) return;
            const job = await updateProductionJob({ ...input, jobId: selectedJob.id });
            await refresh(job.id);
            setMessage({ text: "Production job updated." });
          }}
        />
        </>
      )}
    </AdminShell>
  );
}

function ProductionJobSheet({
  open,
  onOpenChange,
  job,
  data,
  staff,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  job?: ProductionJob | null;
  data: AdminDashboardData | null;
  staff: AdminDashboardData["users"];
  onSave: (input: {
    orderId: string;
    orderItemId?: string;
    status: string;
    priority: number;
    station: string;
    dueAt: string;
    assignedStaffId?: string;
    notes: string;
  }) => Promise<void>;
}) {
  const orders = data?.orders ?? [];
  const orderItems = data?.orderItems ?? [];
  const [orderId, setOrderId] = useState("none");
  const [orderItemId, setOrderItemId] = useState("none");
  const [status, setStatus] = useState("new");
  const [priority, setPriority] = useState("100");
  const [station, setStation] = useState("Prepress");
  const [dueAt, setDueAt] = useState("");
  const [assignedStaffId, setAssignedStaffId] = useState("none");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!open) return;
    setOrderId(job?.order_id || orders[0]?.id || "none");
    setOrderItemId(job?.order_item_id || "none");
    setStatus(job?.status || "new");
    setPriority(String(job?.priority ?? 100));
    setStation(job?.station || "Prepress");
    setDueAt(dateInput(job?.due_at));
    setAssignedStaffId(job?.assigned_staff_id || "none");
    setNotes(job?.notes || "");
    setMessage("");
  }, [job, open, orders]);

  const selectedOrder = orders.find((order) => order.id === orderId);
  const selectedItems = orderItems.filter((item) => item.order_id === orderId);
  const selectedItem = selectedItems.find((item) => item.id === orderItemId);

  async function save() {
    if (orderId === "none") {
      setMessage("Select an order before saving this production job.");
      return;
    }
    setSaving(true);
    setMessage(job ? "Updating production job..." : "Creating production job...");
    try {
      await onSave({
        orderId,
        orderItemId: orderItemId === "none" ? undefined : orderItemId,
        status,
        priority: Number(priority || 100),
        station,
        dueAt,
        assignedStaffId: assignedStaffId === "none" ? undefined : assignedStaffId,
        notes,
      });
      setMessage(job ? "Production job updated." : "Production job created.");
      onOpenChange(false);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save production job.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="overflow-y-auto sm:max-w-[60rem]">
        <SheetHeader>
          <SheetTitle>{job ? "Update production job" : "Create production job"}</SheetTitle>
          <SheetDescription>Connect a production job to an order, product line, customer, assigned staff member, and operational station.</SheetDescription>
        </SheetHeader>

        <div className="mt-6 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <FieldSelect label="Order" value={orderId} onChange={(value) => { setOrderId(value); setOrderItemId("none"); }} items={orders.map((order) => ({
              value: order.id,
              label: `#${order.order_number || order.id.slice(0, 8)} - ${order.users?.full_name || order.company || order.customer_email || "Customer"}`,
            }))} placeholder="Select order" />
            <FieldSelect label="Product / line item" value={orderItemId} onChange={setOrderItemId} items={selectedItems.map((item) => ({
              value: item.id,
              label: `${item.products?.name || "Product"} - Qty ${item.quantity || 1}`,
            }))} placeholder="General job" />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <FieldSelect label="Status" value={status} onChange={setStatus} items={productionStatuses.map((item) => ({ value: item, label: human(item) }))} />
            <FieldSelect label="Station" value={station} onChange={setStation} items={stations.map((item) => ({ value: item, label: item }))} />
            <div>
              <div className="mb-1.5 text-xs font-medium text-muted-foreground">Priority</div>
              <Input value={priority} onChange={(event) => setPriority(event.target.value)} inputMode="numeric" />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <div className="mb-1.5 text-xs font-medium text-muted-foreground">Due date</div>
              <DatePicker value={dueAt} onChange={setDueAt} />
            </div>
            <FieldSelect label="Assigned staff" value={assignedStaffId} onChange={setAssignedStaffId} items={staff.map((user) => ({
              value: user.id,
              label: `${user.full_name || user.email || user.id.slice(0, 8)} - ${human(user.role)}`,
            }))} placeholder="Unassigned" />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <LinkedMeta label="Customer" value={selectedOrder?.users?.full_name || selectedOrder?.company || selectedOrder?.customer_email || "Not selected"} subvalue={selectedOrder?.customer_phone || selectedOrder?.customer_email || undefined} />
            <LinkedMeta label="Product" value={selectedItem?.products?.name || "General production job"} subvalue={selectedItem?.products?.category || "No specific product line selected"} />
          </div>

          <div>
            <div className="mb-1.5 text-xs font-medium text-muted-foreground">Production notes</div>
            <Textarea value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Artwork notes, production requirements, finishing details, install notes..." />
          </div>

          {message && <div className="rounded-lg border bg-background/35 p-3 text-sm text-muted-foreground">{message}</div>}

          <div className="flex gap-2">
            <Button className="flex-1" onClick={save} disabled={saving || orderId === "none"}>{saving ? "Saving..." : job ? "Save production job" : "Create production job"}</Button>
            <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function FieldSelect({
  label,
  value,
  onChange,
  items,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  items: { value: string; label: string }[];
  placeholder?: string;
}) {
  return (
    <div>
      <div className="mb-1.5 text-xs font-medium text-muted-foreground">{label}</div>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger><SelectValue /></SelectTrigger>
        <SelectContent>
          {placeholder && <SelectItem value="none">{placeholder}</SelectItem>}
          {items.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}

function LinkedMeta({ label, value, subvalue }: { label: string; value: string; subvalue?: string }) {
  return (
    <div className="rounded-lg border bg-secondary/25 px-3 py-2">
      <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="mt-1 break-words text-sm font-medium">{value}</div>
      {subvalue && <div className="mt-1 break-words text-xs text-muted-foreground">{subvalue}</div>}
    </div>
  );
}
