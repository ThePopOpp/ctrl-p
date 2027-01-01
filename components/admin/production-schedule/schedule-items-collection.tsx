"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlarmClock, Building2, CalendarClock, CheckCircle2, CircleDot, Download, Eye, EyeOff, Flag, Gauge, Layers, Lock, MapPin, Trash2, UserRound, Users } from "lucide-react";

import { getCurrentAdminProfile } from "@/lib/admin/admin-api";
import type { AdminUser, Order, Product } from "@/lib/admin/types";
import { OFFICE_STAFF_ROLES, roleIn } from "@/lib/rbac/roles";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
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
import { exportCsv, localDay } from "@/components/admin/production/csv";
import { loadOrderExtras, orderAddress, type OrderExtra } from "@/components/admin/orders/collection-helpers";
import {
  departments,
  formatDate,
  human,
  itemTypeLabel,
  itemTypes,
  phases,
  priorities,
  priorityTone,
  statuses,
  statusTone,
  type ScheduleItem,
} from "@/components/admin/production-schedule/schedule-model";

// The production schedule's items as a CollectionView (list, table, cards,
// board, calendar): the "Items" layout next to the Gantt schedule. Every
// change goes through the page's own save calls (onPatch / onDelete), so the
// Gantt, sheets and this view stay in step.

/** The fields a quick action or board drag may change on a schedule item. */
export type ScheduleItemPatch = Partial<{
  status: string;
  priority: string;
  phase: string;
  assigned_department: string;
  hidden_from_schedule: boolean;
  is_blocked: boolean;
  progress_percent: number;
  due_date: string | null;
}>;

const NOUN: [string, string] = ["item", "items"];
const NONE = "__none__";
const isAppointment = (item: ScheduleItem) => item.source_type === "appointment";
const isDone = (item: ScheduleItem) => ["completed", "approved"].includes(item.status);
const today = () => localDay(new Date().toISOString());
const isOverdue = (item: ScheduleItem) => Boolean(item.due_date) && !isDone(item) && String(item.due_date).slice(0, 10) < today();
const APPOINTMENT_NOTE = "Appointments are edited on the Bookings page";

export function ScheduleItemsCollection({
  items,
  orders,
  users,
  products,
  loading,
  error,
  onRetry,
  onOpen,
  onPatch,
  onDelete,
  toolbar,
}: {
  items: ScheduleItem[];
  orders: Order[];
  users: AdminUser[];
  products: Product[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onOpen: (item: ScheduleItem) => void;
  /** Saves the change on each item and reloads; returns the bar message. */
  onPatch: (rows: ScheduleItem[], patch: ScheduleItemPatch | ((item: ScheduleItem) => ScheduleItemPatch), verb: string) => Promise<CollectionMessage>;
  onDelete: (rows: ScheduleItem[]) => Promise<CollectionMessage>;
  toolbar?: React.ReactNode;
}) {
  const orderById = useMemo(() => new Map(orders.map((order) => [order.id, order])), [orders]);

  // Job sites for the map: the order's shipping address (else the customer's
  // saved one). That's a customer detail, so only office staff load it;
  // production managers, installers and designers get no map.
  const [officeStaff, setOfficeStaff] = useState(false);
  const [extras, setExtras] = useState<{ orders: Map<string, OrderExtra>; userAddresses: Map<string, string> } | null>(null);
  useEffect(() => {
    let live = true;
    void getCurrentAdminProfile().then((profile) => {
      if (live) setOfficeStaff(roleIn(profile?.role, OFFICE_STAFF_ROLES));
    });
    return () => {
      live = false;
    };
  }, []);
  const orderIdsKey = useMemo(() => [...new Set(items.map((item) => item.order_id).filter(Boolean))].sort().join(","), [items]);
  useEffect(() => {
    if (!officeStaff || !orderIdsKey) return;
    let live = true;
    void loadOrderExtras(orderIdsKey.split(",")).then((next) => {
      if (live) setExtras(next);
    });
    return () => {
      live = false;
    };
  }, [officeStaff, orderIdsKey]);
  const siteOf = useCallback(
    (item: ScheduleItem) => {
      if (!officeStaff || !extras || !item.order_id) return null;
      return orderAddress(extras.orders.get(item.order_id), extras.userAddresses, orderById.get(item.order_id)?.user_id)?.address ?? null;
    },
    [extras, officeStaff, orderById],
  );

  const userById = useMemo(() => new Map(users.map((user) => [user.id, user])), [users]);
  const productById = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);

  const orderNumber = useCallback((item: ScheduleItem) => item.orders?.order_number || (item.order_id ? orderById.get(item.order_id)?.order_number : null) || null, [orderById]);
  const customer = useCallback(
    (item: ScheduleItem) => {
      const order = item.order_id ? orderById.get(item.order_id) : undefined;
      const user = item.customer_id ? userById.get(item.customer_id) : undefined;
      return item.users?.full_name || user?.full_name || item.orders?.company || order?.company || order?.users?.full_name || item.orders?.customer_email || order?.customer_email || null;
    },
    [orderById, userById],
  );
  const product = useCallback(
    (item: ScheduleItem) => item.products?.name || item.order_items?.products?.name || (item.product_id ? productById.get(item.product_id)?.name : null) || null,
    [productById],
  );
  const assignee = useCallback(
    (item: ScheduleItem) => {
      const user = item.assigned_to_user_id ? userById.get(item.assigned_to_user_id) : undefined;
      return item.assignee?.full_name || user?.full_name || user?.email || null;
    },
    [userById],
  );
  const project = (item: ScheduleItem) => item.project_name || (orderNumber(item) ? `Order #${orderNumber(item)}` : null);

  // Only real schedule items can be changed here.
  const editable = useCallback(
    async (rows: ScheduleItem[], patch: ScheduleItemPatch | ((item: ScheduleItem) => ScheduleItemPatch), verb: string): Promise<CollectionMessage> => {
      const own = rows.filter((row) => !isAppointment(row));
      if (!own.length) return { text: `${APPOINTMENT_NOTE}.`, error: true };
      const result = await onPatch(own, patch, verb);
      return own.length < rows.length ? { ...result, text: `${result.text} ${rows.length - own.length} appointment${rows.length - own.length === 1 ? "" : "s"} skipped.` } : result;
    },
    [onPatch],
  );

  const columns: CollectionColumn<ScheduleItem>[] = useMemo(
    () => [
      {
        id: "title",
        label: "Item",
        sort: (item) => item.title.toLowerCase(),
        className: "min-w-[14rem]",
        cell: (item) => (
          <div className="min-w-0">
            <div className="truncate font-medium">{item.title}</div>
            <div className="truncate text-xs text-muted-foreground">{project(item) || "No project"}</div>
          </div>
        ),
      },
      { id: "type", label: "Type", sort: (item) => itemTypeLabel(item), cell: (item) => <span className="whitespace-nowrap text-xs">{itemTypeLabel(item)}</span> },
      { id: "status", label: "Status", sort: (item) => statuses.indexOf(item.status), cell: (item) => <Badge className={cn("border", statusTone(item.status))}>{human(item.status)}</Badge> },
      { id: "priority", label: "Priority", sort: (item) => priorities.indexOf(item.priority), cell: (item) => <Badge className={cn("border", priorityTone(item.priority))}>{human(item.priority)}</Badge> },
      { id: "phase", label: "Phase", sort: (item) => phases.indexOf(item.phase || ""), cell: (item) => <span className="text-xs">{item.phase || "—"}</span> },
      { id: "department", label: "Department", sort: (item) => item.assigned_department || null, cell: (item) => <span className="text-xs">{item.assigned_department || "—"}</span> },
      { id: "assignee", label: "Assigned", sort: (item) => assignee(item)?.toLowerCase() ?? null, cell: (item) => assignee(item) || <span className="text-muted-foreground">Unassigned</span> },
      {
        id: "customer",
        label: "Order / customer",
        sort: (item) => customer(item)?.toLowerCase() ?? null,
        cell: (item) => (
          <div className="min-w-0">
            <div className="font-mono text-xs">{orderNumber(item) ? `#${orderNumber(item)}` : "—"}</div>
            <div className="truncate text-xs text-muted-foreground">{customer(item) || product(item) || ""}</div>
          </div>
        ),
      },
      { id: "start", label: "Start", sort: (item) => item.start_date, className: "whitespace-nowrap", cell: (item) => formatDate(item.start_date?.slice(0, 10)) },
      {
        id: "due",
        label: "Due",
        sort: (item) => item.due_date,
        className: "whitespace-nowrap",
        cell: (item) => <span className={cn(isOverdue(item) && "font-medium text-red-600 dark:text-red-300")}>{formatDate(item.due_date?.slice(0, 10))}</span>,
      },
      { id: "progress", label: "Progress", sort: (item) => Number(item.progress_percent || 0), className: "text-right tabular-nums", cell: (item) => `${Number(item.progress_percent || 0)}%` },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- project() only reads orderNumber
    [assignee, customer, orderNumber, product],
  );

  const sorts: CollectionSort<ScheduleItem>[] = useMemo(
    () => [
      { id: "end", label: "End date", get: (item) => item.end_date },
      { id: "created", label: "Created", get: (item) => item.created_at },
      { id: "updated", label: "Updated", get: (item) => item.updated_at },
      { id: "order", label: "Schedule order", get: (item) => Number(item.sort_order ?? 100) },
    ],
    [],
  );

  const filters: CollectionFilter<ScheduleItem>[] = useMemo(() => {
    const present = <K extends string>(values: K[], get: (item: ScheduleItem) => string | null) => values.filter((value) => items.some((item) => get(item) === value));
    const weekOut = localDay(new Date(Date.now() + 7 * 86400000).toISOString());
    const usedDepartments = [...new Set([...departments, ...items.map((item) => item.assigned_department || "")])].filter((d) => d && items.some((item) => item.assigned_department === d));
    return [
      { id: "src-schedule", label: "Schedule items", group: "Source", test: (item) => !isAppointment(item) },
      { id: "src-appointment", label: "Appointments", group: "Source", test: isAppointment },
      { id: "open", label: "Open (not done)", icon: CircleDot, test: (item) => !isDone(item) },
      { id: "blocked", label: "Blocked", icon: Lock, test: (item) => item.is_blocked || item.status === "blocked" },
      { id: "overdue", label: "Overdue", icon: AlarmClock, test: isOverdue },
      { id: "due-week", label: "Due in 7 days", icon: CalendarClock, test: (item) => Boolean(item.due_date) && !isDone(item) && String(item.due_date).slice(0, 10) >= today() && String(item.due_date).slice(0, 10) <= weekOut },
      { id: "unassigned", label: "Unassigned", icon: UserRound, test: (item) => !item.assigned_to_user_id },
      { id: "customer-visible", label: "Customer visible", icon: Users, test: (item) => item.customer_visible },
      { id: "internal", label: "Internal only", test: (item) => !item.customer_visible },
      { id: "hidden", label: "Hidden from Gantt", icon: EyeOff, test: (item) => item.hidden_from_schedule },
      ...present(statuses, (item) => item.status).map((status) => ({ id: `status-${status}`, label: human(status), group: "Status", test: (item: ScheduleItem) => item.status === status })),
      ...present(priorities, (item) => item.priority).map((priority) => ({ id: `priority-${priority}`, label: human(priority), group: "Priority", test: (item: ScheduleItem) => item.priority === priority })),
      ...present(itemTypes, (item) => item.item_type).map((type) => ({ id: `type-${type}`, label: human(type), group: "Type", test: (item: ScheduleItem) => item.item_type === type })),
      ...usedDepartments.map((department) => ({ id: `dept-${department}`, label: department, group: "Department", test: (item: ScheduleItem) => item.assigned_department === department })),
      ...present(phases, (item) => item.phase).map((phase) => ({ id: `phase-${phase}`, label: phase, group: "Phase", test: (item: ScheduleItem) => item.phase === phase })),
      ...(officeStaff ? [{ id: "has-site", label: "Has a job site", icon: MapPin, test: (item: ScheduleItem) => Boolean(siteOf(item)) }] : []),
    ];
  }, [items, officeStaff, siteOf]);

  const stats: CollectionStat<ScheduleItem>[] = useMemo(() => {
    const weekOut = localDay(new Date(Date.now() + 7 * 86400000).toISOString());
    const waiting = (item: ScheduleItem) => item.status.startsWith("waiting_on_") || item.status.startsWith("needs_");
    return [
      { id: "open", label: "Open", icon: CircleDot, filter: "open", value: (shown) => shown.filter((item) => !isDone(item)).length, hint: (_shown, all) => `${all.filter(isDone).length} done` },
      { id: "overdue", label: "Overdue", icon: AlarmClock, tone: "bad", filter: "overdue", value: (shown) => shown.filter(isOverdue).length, hint: () => "Past the due date" },
      { id: "due-week", label: "Due in 7 days", icon: CalendarClock, tone: "warn", filter: "due-week", value: (shown) => shown.filter((item) => Boolean(item.due_date) && !isDone(item) && String(item.due_date).slice(0, 10) >= today() && String(item.due_date).slice(0, 10) <= weekOut).length },
      { id: "blocked", label: "Blocked", icon: Lock, tone: "bad", filter: "blocked", value: (shown) => shown.filter((item) => item.is_blocked || item.status === "blocked").length },
      { id: "waiting", label: "Waiting on others", icon: Users, value: (shown) => shown.filter(waiting).length, hint: () => "Customer, artwork, proof, vendor" },
      { id: "unassigned", label: "Unassigned", icon: UserRound, filter: "unassigned", value: (shown) => shown.filter((item) => !item.assigned_to_user_id && !isDone(item)).length },
    ];
  }, []);

  const dates: CollectionDate<ScheduleItem>[] = useMemo(
    () => [
      { id: "due", label: "Due date", get: (item) => item.due_date?.slice(0, 10) ?? null },
      { id: "start", label: "Start date", get: (item) => item.start_date?.slice(0, 10) ?? null },
      { id: "end", label: "End date", get: (item) => item.end_date?.slice(0, 10) ?? null },
    ],
    [],
  );

  const boards: CollectionBoard<ScheduleItem>[] = useMemo(
    () => [
      {
        id: "status",
        label: "Status",
        lanes: statuses.map((status) => ({ id: status, label: <Badge className={cn("border", statusTone(status))}>{human(status)}</Badge> })),
        lane: (item) => item.status,
        onMove: (rows, lane) =>
          editable(rows.filter((row) => row.status !== lane), { status: lane, is_blocked: lane === "blocked", ...(lane === "completed" ? { progress_percent: 100 } : {}) }, `Moved to ${human(lane)}:`),
      },
      {
        id: "priority",
        label: "Priority",
        lanes: priorities.map((priority) => ({ id: priority, label: <Badge className={cn("border", priorityTone(priority))}>{human(priority)}</Badge> })),
        lane: (item) => item.priority,
        onMove: (rows, lane) => editable(rows.filter((row) => row.priority !== lane), { priority: lane }, `Set ${human(lane).toLowerCase()} priority on`),
      },
      {
        id: "department",
        label: "Department",
        lanes: [{ id: NONE, label: <span className="text-muted-foreground">No department</span> }, ...departments.map((department) => ({ id: department, label: department }))],
        lane: (item) => (item.assigned_department && departments.includes(item.assigned_department) ? item.assigned_department : NONE),
        onMove: (rows, lane) => editable(rows, { assigned_department: lane === NONE ? "" : lane }, lane === NONE ? "Cleared the department on" : `Moved to ${lane}:`),
      },
      {
        id: "phase",
        label: "Phase",
        lanes: [{ id: NONE, label: <span className="text-muted-foreground">No phase</span> }, ...phases.map((phase) => ({ id: phase, label: phase }))],
        lane: (item) => (item.phase && phases.includes(item.phase) ? item.phase : NONE),
        onMove: (rows, lane) => editable(rows, { phase: lane === NONE ? "" : lane }, lane === NONE ? "Cleared the phase on" : `Moved to ${lane}:`),
      },
    ],
    [editable],
  );

  const ownOnly = (rows: ScheduleItem[]) => (rows.every(isAppointment) ? APPOINTMENT_NOTE : null);

  const actions: CollectionAction<ScheduleItem>[] = [
    {
      label: "Status",
      icon: CircleDot,
      disabled: ownOnly,
      options: statuses.map((status) => ({ value: status, label: human(status) })),
      pick: (rows, value) => editable(rows, { status: value, is_blocked: value === "blocked", ...(value === "completed" ? { progress_percent: 100 } : {}) }, `Set ${human(value).toLowerCase()} on`),
    },
    {
      label: "Priority",
      icon: Flag,
      disabled: ownOnly,
      options: priorities.map((priority) => ({ value: priority, label: human(priority) })),
      pick: (rows, value) => editable(rows, { priority: value }, `Set ${human(value).toLowerCase()} priority on`),
    },
    {
      label: "Complete",
      icon: CheckCircle2,
      disabled: ownOnly,
      show: (rows) => rows.some((row) => !isDone(row)),
      run: (rows) => editable(rows.filter((row) => !isDone(row)), { status: "completed", progress_percent: 100, is_blocked: false }, "Completed"),
    },
    {
      label: "Due date",
      icon: CalendarClock,
      disabled: ownOnly,
      when: { submit: "Set due date", mode: "date", onSubmit: (rows, iso) => editable(rows, { due_date: localDay(iso) }, `Due ${formatDate(localDay(iso))} on`) },
    },
    {
      label: "Department",
      icon: Building2,
      more: true,
      disabled: ownOnly,
      options: [{ value: NONE, label: "No department" }, ...departments.map((department) => ({ value: department, label: department }))],
      pick: (rows, value) => editable(rows, { assigned_department: value === NONE ? "" : value }, value === NONE ? "Cleared the department on" : `Moved to ${value}:`),
    },
    {
      label: "Phase",
      icon: Layers,
      more: true,
      disabled: ownOnly,
      options: [{ value: NONE, label: "No phase" }, ...phases.map((phase) => ({ value: phase, label: phase }))],
      pick: (rows, value) => editable(rows, { phase: value === NONE ? "" : value }, value === NONE ? "Cleared the phase on" : `Moved to ${value}:`),
    },
    {
      label: "Progress",
      icon: Gauge,
      more: true,
      disabled: ownOnly,
      input: {
        placeholder: "0 to 100",
        submit: "Set progress",
        type: "number",
        min: 0,
        max: 100,
        step: 5,
        validate: (value) => (Number.isFinite(Number(value)) && Number(value) >= 0 && Number(value) <= 100 ? null : "A number from 0 to 100."),
        onSubmit: (rows, value) => editable(rows, { progress_percent: Math.round(Number(value)) }, `Progress ${Math.round(Number(value))}% on`),
      },
    },
    {
      label: "Block",
      icon: Lock,
      more: true,
      disabled: ownOnly,
      show: (rows) => rows.some((row) => !isAppointment(row) && !row.is_blocked),
      run: (rows) => editable(rows.filter((row) => !row.is_blocked), { is_blocked: true }, "Marked blocked:"),
    },
    {
      label: "Unblock",
      icon: CheckCircle2,
      more: true,
      disabled: ownOnly,
      show: (rows) => rows.some((row) => !isAppointment(row) && row.is_blocked),
      run: (rows) => editable(rows.filter((row) => row.is_blocked), (row) => ({ is_blocked: false, ...(row.status === "blocked" ? { status: "in_progress" } : {}) }), "Unblocked"),
    },
    {
      label: "Hide from Gantt",
      icon: EyeOff,
      more: true,
      disabled: ownOnly,
      show: (rows) => rows.some((row) => !isAppointment(row) && !row.hidden_from_schedule),
      run: (rows) => editable(rows.filter((row) => !row.hidden_from_schedule), { hidden_from_schedule: true }, "Hid from the Gantt timeline:"),
    },
    {
      label: "Show on Gantt",
      icon: Eye,
      more: true,
      show: (rows) => rows.some((row) => row.hidden_from_schedule),
      run: (rows) => editable(rows.filter((row) => row.hidden_from_schedule), { hidden_from_schedule: false }, "Showing on the Gantt timeline:"),
    },
    {
      label: "Export CSV",
      icon: Download,
      more: true,
      run: (rows) =>
        exportCsv(
          "production-schedule",
          rows,
          [
            ["id", (item) => item.id],
            ["title", (item) => item.title],
            ["project", (item) => project(item)],
            ["type", (item) => itemTypeLabel(item)],
            ["status", (item) => item.status],
            ["priority", (item) => item.priority],
            ["phase", (item) => item.phase],
            ["department", (item) => item.assigned_department],
            ["assigned_to", (item) => assignee(item)],
            ["order_number", (item) => orderNumber(item)],
            ["customer", (item) => customer(item)],
            ["product", (item) => product(item)],
            ["start_date", (item) => item.start_date],
            ["end_date", (item) => item.end_date],
            ["due_date", (item) => item.due_date],
            ["progress_percent", (item) => item.progress_percent],
            ["blocked", (item) => item.is_blocked],
            ["blocker_reason", (item) => item.blocker_reason],
            ["customer_visible", (item) => item.customer_visible],
            ["hidden_from_gantt", (item) => item.hidden_from_schedule],
            ["description", (item) => item.description],
            ...(officeStaff ? [["job_site", (item: ScheduleItem) => siteOf(item)] as [string, (item: ScheduleItem) => unknown]] : []),
          ],
          NOUN,
        ),
    },
    {
      label: "Delete",
      icon: Trash2,
      destructive: true,
      disabled: ownOnly,
      confirm: {
        title: (rows) => {
          const own = rows.filter((row) => !isAppointment(row));
          return own.length === 1 ? `Delete “${own[0].title}” from the schedule?` : `Delete ${own.length} schedule items?`;
        },
        description: (rows) => {
          const skipped = rows.filter(isAppointment).length;
          return `This removes them from the list and the Gantt timeline for good.${skipped ? ` ${skipped} appointment${skipped === 1 ? " is" : "s are"} skipped.` : ""}`;
        },
        confirmLabel: "Delete",
      },
      run: (rows) => onDelete(rows.filter((row) => !isAppointment(row))),
    },
  ];

  return (
    <CollectionView<ScheduleItem>
      items={items}
      loading={loading}
      error={error}
      onRetry={onRetry}
      getId={(item) => item.id}
      title={(item) => item.title}
      subtitle={(item) => [project(item), itemTypeLabel(item), item.due_date ? `Due ${formatDate(item.due_date.slice(0, 10))}` : null].filter(Boolean).join(" · ")}
      media={(item) => <IconTile icon={isAppointment(item) ? CalendarClock : item.is_blocked ? Lock : CircleDot} className={cn(item.is_blocked && "bg-red-500/10 text-red-600 dark:text-red-300")} />}
      badge={(item) => (
        <>
          <Badge className={cn("border", statusTone(item.status))}>{human(item.status)}</Badge>
          {!["normal", "low"].includes(item.priority) && <Badge className={cn("border", priorityTone(item.priority))}>{human(item.priority)}</Badge>}
          {isOverdue(item) && <Badge className="border border-red-500/20 bg-red-500/10 text-red-700 dark:text-red-300">Overdue</Badge>}
        </>
      )}
      meta={(item) => (
        <span className="flex flex-wrap items-center gap-x-2">
          <span>{item.assigned_department || item.phase || "—"}</span>
          {assignee(item) && <span className="text-muted-foreground/70">· {assignee(item)}</span>}
          <span className="text-muted-foreground/70">· {Number(item.progress_percent || 0)}%</span>
        </span>
      )}
      columns={columns}
      sorts={sorts}
      defaultSort={{ id: "due", dir: "asc" }}
      searchText={(item) =>
        [item.title, item.description, item.project_name, item.phase, human(item.status), human(item.priority), itemTypeLabel(item), item.assigned_department, item.blocker_reason, orderNumber(item), customer(item), product(item), assignee(item)]
          .filter(Boolean)
          .join(" ")
      }
      filters={filters}
      stats={stats}
      boards={boards}
      dates={dates}
      map={
        officeStaff
          ? {
              getLocation: (item) => {
                const address = siteOf(item);
                return address ? { address, label: `${item.title}${orderNumber(item) ? ` · #${orderNumber(item)}` : ""}` } : null;
              },
              color: (item) => (isOverdue(item) || item.is_blocked ? "#ef4444" : isDone(item) ? "#10b981" : undefined),
            }
          : undefined
      }
      actions={actions}
      onOpen={onOpen}
      storageKey="admin-production-schedule-items"
      urlPrefix="items_"
      defaultView="table"
      noun={NOUN}
      toolbar={toolbar}
      empty="No schedule items yet. Add one, or apply a project template."
    />
  );
}
