"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Archive, ArchiveRestore, ArrowLeft, CalendarClock, CheckCircle2, Download, Flag, ListChecks, Palette, PanelRightOpen, Pencil, Plus, Tag, Trash2, UserRound } from "lucide-react";

import { CollectionView, useCollectionData, type CollectionAction, type CollectionColumn, type CollectionFilter, type CollectionStat } from "@/components/admin/collection/collection-view";
import { DetailList } from "@/components/admin/collection/kit";
import { exportCsv, runEach } from "@/components/admin/orders/collection-helpers";
import { AdminShell } from "@/components/admin/shell/admin-shell";
import { EmptyNotice, FieldLabel, NativeSelect, NeedsMigrationNotice, ToolHeader, errorMessage, isNeedsMigration } from "@/components/admin/tools/tool-ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PLAN_COLORS, PRIORITIES, TASK_STATUSES, colorDot, priorityMeta, statusMeta, type PlanSummary, type PlanTask } from "@/lib/admin/plans/plans";
import { todayIn } from "@/lib/admin/reports/ranges";
import { adminApi } from "@/lib/admin/tools/client";
import type { AdminProfile } from "@/lib/admin/types";
import { cn } from "@/lib/utils";

// Admin -> Plans (ported from Redial's Plans): task boards for work that
// isn't a single order: big jobs, installs, trade shows, launches, vendor
// setup. Start from a print-shop template or a blank board.

type Staff = { id: string; full_name: string | null; email: string | null };
type TemplateInfo = { id: string; name: string; category: string; description: string; tasks: number };
type PlansPayload = { plans: PlanSummary[]; staff: Staff[]; templates: TemplateInfo[] };

const staffName = (staff: Staff[], id: string | null) => {
  if (!id) return null;
  const person = staff.find((member) => member.id === id);
  return person ? person.full_name || person.email || "Staff" : "Former staff";
};
const shortDate = (value: string | null) => (value ? new Date(`${value}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : null);

export function AdminPlans() {
  return <AdminShell crumb={["Plans"]}>{(profile) => <PlansBody profile={profile} />}</AdminShell>;
}

function PlansBody({ profile }: { profile: AdminProfile }) {
  const [data, setData] = useState<PlansPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<PlanSummary | null>(null);
  const [planId, setPlanId] = useState<string | null>(() => (typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("plan")));

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await adminApi<PlansPayload>("/api/admin/plans"));
      setError(null);
      setMissing(false);
    } catch (err) {
      if (isNeedsMigration(err)) setMissing(true);
      else setError(errorMessage(err, "Couldn't load plans."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function openPlan(id: string | null) {
    setPlanId(id);
    const url = new URL(window.location.href);
    url.search = id ? `?plan=${id}` : "";
    window.history.pushState(null, "", url.toString());
  }

  useEffect(() => {
    const onPop = () => setPlanId(new URLSearchParams(window.location.search).get("plan"));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  async function setArchived(plan: PlanSummary, archived: boolean) {
    try {
      await adminApi(`/api/admin/plans?id=${plan.id}`, { method: "PATCH", json: { status: archived ? "archived" : "active" } });
      await load();
    } catch (err) {
      window.alert(errorMessage(err));
    }
  }

  async function remove(plan: PlanSummary) {
    if (!window.confirm(`Delete "${plan.name}" and its ${plan.tasks} task${plan.tasks === 1 ? "" : "s"}? This can't be undone.`)) return;
    try {
      await adminApi(`/api/admin/plans?id=${plan.id}`, { method: "DELETE" });
      openPlan(null);
      await load();
    } catch (err) {
      window.alert(errorMessage(err));
    }
  }

  if (missing) return <><ToolHeader title="Plans" description="Task boards for big jobs, installs, events and launches." /><NeedsMigrationNotice tool="Plans" /></>;

  const plan = data?.plans.find((item) => item.id === planId) ?? null;
  if (plan && data) {
    return (
      <>
        <PlanBoard key={plan.id} plan={plan} staff={data.staff} me={profile.id} onBack={() => openPlan(null)} onEdit={() => setEditing(plan)} onArchive={() => void setArchived(plan, plan.status !== "archived")} onDelete={() => void remove(plan)} onChanged={load} />
        <PlanDialog open={!!editing} plan={editing} templates={data.templates} staff={data.staff} onOpenChange={(open) => !open && setEditing(null)} onSaved={async () => { setEditing(null); await load(); }} />
      </>
    );
  }

  const all = data?.plans ?? [];
  const visible = all.filter((item) => (showArchived ? item.status === "archived" : item.status === "active"));
  const archivedCount = all.filter((item) => item.status === "archived").length;
  const staff = data?.staff ?? [];
  const today = todayIn();
  const weekAhead = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
  const progressOf = (item: PlanSummary) => (item.tasks ? Math.round((item.done / item.tasks) * 100) : 0);
  const stage = (item: PlanSummary) => (item.tasks > 0 && item.done >= item.tasks ? "done" : item.done > 0 ? "underway" : "not_started");
  const isLate = (item: PlanSummary) => !!item.due_date && item.due_date < today && stage(item) !== "done";
  const ownerOptions = [{ value: "", label: "No owner" }, ...staff.map((member) => ({ value: member.id, label: member.full_name || member.email || "Staff" }))];

  async function patchPlans(rows: PlanSummary[], changes: Record<string, unknown>, verb: string) {
    try {
      return await runEach(rows, (item) => adminApi(`/api/admin/plans?id=${item.id}`, { method: "PATCH", json: changes }), { verb, noun: ["plan", "plans"], label: (item) => item.name });
    } finally {
      await load();
    }
  }

  const columns: CollectionColumn<PlanSummary>[] = [
    { id: "name", label: "Plan", className: "min-w-[14rem]", sort: (item) => item.name.toLowerCase(), cell: (item) => <span className="flex items-center gap-2"><span className={cn("h-2.5 w-2.5 shrink-0 rounded-full", colorDot(item.color))} /><span className="truncate font-medium">{item.name}</span></span> },
    { id: "progress", label: "Progress", sort: progressOf, cell: (item) => <ProgressBar item={item} /> },
    { id: "tasks", label: "Tasks", className: "text-right tabular-nums", sort: (item) => item.tasks, cell: (item) => `${item.done}/${item.tasks}` },
    { id: "overdue", label: "Overdue", className: "text-right tabular-nums", sort: (item) => item.overdue, cell: (item) => (item.overdue ? <span className="font-medium text-rose-600 dark:text-rose-300">{item.overdue}</span> : <span className="text-muted-foreground">0</span>) },
    { id: "owner", label: "Owner", sort: (item) => staffName(staff, item.owner_id), cell: (item) => staffName(staff, item.owner_id) ?? <span className="text-muted-foreground">—</span> },
    { id: "start", label: "Start", className: "whitespace-nowrap", sort: (item) => item.start_date, cell: (item) => shortDate(item.start_date) ?? <span className="text-muted-foreground">—</span> },
    { id: "due", label: "Due", className: "whitespace-nowrap", sort: (item) => item.due_date ?? "9999", cell: (item) => (item.due_date ? <span className={cn(isLate(item) && "font-medium text-rose-600 dark:text-rose-300")}>{shortDate(item.due_date)}</span> : <span className="text-muted-foreground">—</span>) },
  ];

  const filters: CollectionFilter<PlanSummary>[] = [
    { id: "mine", label: "I own", icon: UserRound, test: (item) => item.owner_id === profile.id },
    { id: "overdue", label: "Has overdue tasks", test: (item) => item.overdue > 0 },
    { id: "late", label: "Past due date", test: isLate },
    { id: "due-week", label: "Due in 7 days", test: (item) => !!item.due_date && item.due_date >= today && item.due_date <= weekAhead },
    { id: "stage-not_started", label: "Not started", group: "Progress", test: (item) => stage(item) === "not_started" },
    { id: "stage-underway", label: "Underway", group: "Progress", test: (item) => stage(item) === "underway" },
    { id: "stage-done", label: "All tasks done", group: "Progress", test: (item) => stage(item) === "done" },
    ...PLAN_COLORS.filter((color) => visible.some((item) => item.color === color.id)).map((color) => ({ id: `color-${color.id}`, label: color.id[0].toUpperCase() + color.id.slice(1), group: "Color", test: (item: PlanSummary) => item.color === color.id })),
  ];

  const stats: CollectionStat<PlanSummary>[] = [
    { id: "plans", label: showArchived ? "Archived plans" : "Active plans", icon: ListChecks, value: (shown) => shown.length, hint: (_shown, rows) => `${rows.length} in this tab` },
    { id: "tasks", label: "Tasks done", icon: CheckCircle2, tone: "good", value: (shown) => `${shown.reduce((sum, item) => sum + item.done, 0)}/${shown.reduce((sum, item) => sum + item.tasks, 0)}`, hint: (shown) => { const total = shown.reduce((sum, item) => sum + item.tasks, 0); return total ? `${Math.round((shown.reduce((sum, item) => sum + item.done, 0) / total) * 100)}% complete` : "No tasks yet"; } },
    { id: "overdue", label: "With overdue tasks", icon: Flag, tone: "bad", filter: "overdue", value: (shown) => shown.filter((item) => item.overdue > 0).length, hint: (shown) => `${shown.reduce((sum, item) => sum + item.overdue, 0)} overdue tasks` },
    { id: "due-week", label: "Due in 7 days", icon: CalendarClock, tone: "warn", filter: "due-week", value: (shown) => shown.filter((item) => !!item.due_date && item.due_date >= today && item.due_date <= weekAhead).length },
    { id: "mine", label: "Owned by me", icon: UserRound, filter: "mine", value: (shown) => shown.filter((item) => item.owner_id === profile.id).length },
  ];

  const actions: CollectionAction<PlanSummary>[] = [
    { label: "Open", icon: PanelRightOpen, single: true, run: (rows) => openPlan(rows[0].id) },
    { label: "Edit", icon: Pencil, single: true, run: (rows) => setEditing(rows[0]) },
    { label: "Owner", icon: UserRound, options: ownerOptions, pick: (rows, value) => patchPlans(rows, { owner_id: value || null }, "Updated") },
    { label: "Due date", icon: CalendarClock, when: { submit: "Set due date", mode: "date", onSubmit: (rows, iso) => patchPlans(rows, { due_date: iso.slice(0, 10) }, "Updated") } },
    { label: "Color", icon: Palette, more: true, options: PLAN_COLORS.map((color) => ({ value: color.id, label: color.id[0].toUpperCase() + color.id.slice(1) })), pick: (rows, value) => patchPlans(rows, { color: value }, "Recolored") },
    showArchived
      ? { label: "Restore", icon: ArchiveRestore, clearOnSuccess: true, run: (rows) => patchPlans(rows, { status: "active" }, "Restored") }
      : { label: "Archive", icon: Archive, clearOnSuccess: true, run: (rows) => patchPlans(rows, { status: "archived" }, "Archived") },
    {
      label: "Export CSV", icon: Download, more: true,
      run: (rows) => exportCsv("plans", rows, [
        ["name", (item) => item.name], ["status", (item) => item.status], ["tasks", (item) => item.tasks], ["done", (item) => item.done], ["overdue", (item) => item.overdue],
        ["owner", (item) => staffName(staff, item.owner_id)], ["start_date", (item) => item.start_date], ["due_date", (item) => item.due_date], ["template", (item) => item.template], ["created_at", (item) => item.created_at],
      ], ["plan", "plans"]),
    },
    {
      label: "Delete", icon: Trash2, destructive: true, more: true,
      confirm: { title: (rows) => `Delete ${rows.length === 1 ? `"${rows[0].name}"` : `${rows.length} plans`}?`, description: (rows) => `This deletes ${rows.reduce((sum, item) => sum + item.tasks, 0)} task(s) too. It can't be undone.`, confirmLabel: "Delete" },
      run: async (rows) => {
        try {
          return await runEach(rows, (item) => adminApi(`/api/admin/plans?id=${item.id}`, { method: "DELETE" }), { verb: "Deleted", noun: ["plan", "plans"], label: (item) => item.name });
        } finally {
          await load();
        }
      },
    },
  ];

  return (
    <>
      <ToolHeader
        title="Plans"
        description="Task boards for work bigger than one order: large jobs, installs, trade shows, product launches and vendor setup. Start from a template, assign tasks and drag them across the board."
        actions={<Button onClick={() => setCreating(true)} disabled={!data}><Plus className="h-4 w-4" /> New plan</Button>}
      />
      <CollectionView<PlanSummary>
        items={visible}
        loading={loading}
        error={error}
        onRetry={() => void load()}
        storageKey="admin-plans"
        urlPrefix="p"
        noun={["plan", "plans"]}
        defaultView="cards"
        getId={(item) => item.id}
        title={(item) => item.name}
        subtitle={(item) => item.description || [staffName(staff, item.owner_id), item.due_date ? `Due ${shortDate(item.due_date)}` : null].filter(Boolean).join(" · ") || null}
        media={(item) => <span className={cn("mt-1 block h-2.5 w-2.5 shrink-0 rounded-full", colorDot(item.color))} />}
        badge={(item) => (item.overdue > 0 ? <Badge variant="destructive" className="shrink-0">{item.overdue} overdue</Badge> : null)}
        meta={(item) => (
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>{item.done}/{item.tasks} done</span>
            {item.due_date && <span className="flex items-center gap-1"><CalendarClock className="h-3 w-3" /> {shortDate(item.due_date)}</span>}
          </span>
        )}
        searchText={(item) => [item.name, item.description, item.template, staffName(staff, item.owner_id)].filter(Boolean).join(" ")}
        columns={columns}
        sorts={[{ id: "updated", label: "Last updated", get: (item) => item.updated_at }, { id: "created", label: "Created", get: (item) => item.created_at }]}
        defaultSort={{ id: "updated", dir: "desc" }}
        filters={filters}
        stats={stats}
        boards={[
          {
            id: "progress", label: "Progress", lane: stage,
            lanes: [{ id: "not_started", label: "Not started", droppable: false }, { id: "underway", label: "Underway", droppable: false }, { id: "done", label: "All tasks done", droppable: false }],
          },
          {
            id: "owner", label: "Owner", lane: (item) => item.owner_id ?? "",
            lanes: ownerOptions.map((option) => ({ id: option.value, label: option.label })),
            onMove: (rows, lane) => patchPlans(rows, { owner_id: lane || null }, "Reassigned"),
          },
        ]}
        dates={[{ id: "due", label: "Due date", get: (item) => item.due_date }, { id: "start", label: "Start date", get: (item) => item.start_date }]}
        actions={actions}
        onOpen={(item) => openPlan(item.id)}
        lead={
          <div className="flex gap-1 rounded-lg border bg-muted/40 p-1 text-xs font-medium">
            <button type="button" className={cn("rounded-md px-3 py-1", !showArchived ? "bg-card shadow-sm" : "text-muted-foreground")} onClick={() => setShowArchived(false)}>Active</button>
            <button type="button" className={cn("rounded-md px-3 py-1", showArchived ? "bg-card shadow-sm" : "text-muted-foreground")} onClick={() => setShowArchived(true)}>Archived{archivedCount ? ` (${archivedCount})` : ""}</button>
          </div>
        }
        empty={
          <EmptyNotice icon={ListChecks} title={showArchived ? "No archived plans" : "No plans yet"}>
            {showArchived ? "Archived plans show up here." : <>Plans keep the steps of a big job in one place. <button type="button" className="font-medium text-foreground underline" onClick={() => setCreating(true)}>Start one from a template</button>.</>}
          </EmptyNotice>
        }
      />
      {data && <PlanDialog open={creating} plan={null} templates={data.templates} staff={data.staff} onOpenChange={setCreating} onSaved={async (created) => { setCreating(false); await load(); if (created) openPlan(created); }} />}
      {data && <PlanDialog open={!!editing} plan={editing} templates={data.templates} staff={data.staff} onOpenChange={(open) => !open && setEditing(null)} onSaved={async () => { setEditing(null); await load(); }} />}
    </>
  );
}

function ProgressBar({ item }: { item: PlanSummary }) {
  const progress = item.tasks ? Math.round((item.done / item.tasks) * 100) : 0;
  return (
    <span className="flex min-w-[7rem] items-center gap-2">
      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-emerald-500" style={{ width: `${progress}%` }} /></span>
      <span className="w-9 text-right text-xs tabular-nums text-muted-foreground">{progress}%</span>
    </span>
  );
}

function PlanDialog({ open, plan, templates, staff, onOpenChange, onSaved }: { open: boolean; plan: PlanSummary | null; templates: TemplateInfo[]; staff: Staff[]; onOpenChange: (open: boolean) => void; onSaved: (createdId?: string) => Promise<void> }) {
  const [form, setForm] = useState({ name: "", description: "", template: "blank", color: "slate", start_date: "", due_date: "", owner_id: "" });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setMessage(null);
    setForm(plan
      ? { name: plan.name, description: plan.description ?? "", template: plan.template ?? "blank", color: plan.color, start_date: plan.start_date ?? "", due_date: plan.due_date ?? "", owner_id: plan.owner_id ?? "" }
      : { name: "", description: "", template: "blank", color: "sky", start_date: todayIn(), due_date: "", owner_id: "" });
  }, [open, plan]);

  async function save() {
    setSaving(true);
    setMessage(null);
    try {
      const json = { name: form.name, description: form.description, color: form.color, start_date: form.start_date || null, due_date: form.due_date || null, owner_id: form.owner_id || null, ...(plan ? {} : { template: form.template }) };
      const result = plan
        ? await adminApi(`/api/admin/plans?id=${plan.id}`, { method: "PATCH", json })
        : await adminApi<{ plan: { id: string } }>("/api/admin/plans", { method: "POST", json });
      await onSaved(plan ? undefined : (result as { plan: { id: string } }).plan.id);
    } catch (err) {
      setMessage(errorMessage(err, "Couldn't save the plan."));
    } finally {
      setSaving(false);
    }
  }

  const set = (key: keyof typeof form) => (value: string) => setForm((current) => ({ ...current, [key]: value }));
  const chosen = templates.find((template) => template.id === form.template);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{plan ? "Edit plan" : "New plan"}</DialogTitle>
          <DialogDescription>{plan ? "Rename the plan or change its dates and owner." : "Pick a template to start with its tasks, or a blank board."}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {!plan && (
            <FieldLabel label="Template" hint={chosen ? `${chosen.description}${chosen.tasks ? ` ${chosen.tasks} tasks.` : ""}` : undefined}>
              <NativeSelect value={form.template} onChange={(value) => {
                const template = templates.find((item) => item.id === value);
                setForm((current) => ({ ...current, template: value, name: current.name || (template && value !== "blank" ? template.name : "") }));
              }} options={templates.map((template) => ({ value: template.id, label: `${template.name} (${template.category})` }))} />
            </FieldLabel>
          )}
          <FieldLabel label="Name"><Input value={form.name} maxLength={160} onChange={(event) => set("name")(event.target.value)} placeholder="e.g. Desert Run 5K banners" /></FieldLabel>
          <FieldLabel label="Description"><Textarea value={form.description} onChange={(event) => set("description")(event.target.value)} rows={3} /></FieldLabel>
          <div className="grid gap-3 sm:grid-cols-2">
            <FieldLabel label="Start"><Input type="date" value={form.start_date} onChange={(event) => set("start_date")(event.target.value)} /></FieldLabel>
            <FieldLabel label="Due"><Input type="date" value={form.due_date} onChange={(event) => set("due_date")(event.target.value)} /></FieldLabel>
          </div>
          <FieldLabel label="Owner"><NativeSelect value={form.owner_id} onChange={set("owner_id")} options={[{ value: "", label: plan ? "No owner" : "Me" }, ...staff.map((member) => ({ value: member.id, label: member.full_name || member.email || "Staff" }))]} /></FieldLabel>
          <div>
            <div className="mb-1.5 text-xs font-medium text-muted-foreground">Color</div>
            <div className="flex gap-2">
              {PLAN_COLORS.map((color) => (
                <button key={color.id} type="button" aria-label={color.id} aria-pressed={form.color === color.id} onClick={() => set("color")(color.id)}
                  className={cn("h-6 w-6 rounded-full ring-offset-2 ring-offset-background", color.dot, form.color === color.id && "ring-2 ring-foreground")} />
              ))}
            </div>
          </div>
          {message && <p className="text-sm text-red-600 dark:text-red-300">{message}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={() => void save()} disabled={saving || !form.name.trim()}>{saving ? "Saving..." : plan ? "Save" : "Create plan"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PlanBoard({ plan, staff, me, onBack, onEdit, onArchive, onDelete, onChanged }: { plan: PlanSummary; staff: Staff[]; me: string; onBack: () => void; onEdit: () => void; onArchive: () => void; onDelete: () => void; onChanged: () => Promise<void> }) {
  const data = useCollectionData<PlanTask>(async () => (await adminApi<{ tasks: PlanTask[] }>(`/api/admin/plans/tasks?plan_id=${plan.id}`)).tasks, [plan.id]);
  const [newTitle, setNewTitle] = useState("");
  const [adding, setAdding] = useState(false);
  const today = todayIn();

  async function patch(rows: PlanTask[], changes: Record<string, unknown>) {
    const result = await adminApi<{ tasks: PlanTask[] }>("/api/admin/plans/tasks", { method: "PATCH", json: { ids: rows.map((row) => row.id), ...changes } });
    const byId = new Map(result.tasks.map((task) => [task.id, task]));
    data.setItems((items) => items.map((item) => byId.get(item.id) ?? item));
    void onChanged();
    return `Updated ${rows.length} task${rows.length === 1 ? "" : "s"}.`;
  }

  async function addTask() {
    const title = newTitle.trim();
    if (!title) return;
    setAdding(true);
    try {
      const { task } = await adminApi<{ task: PlanTask }>("/api/admin/plans/tasks", { method: "POST", json: { plan_id: plan.id, title } });
      data.setItems((items) => [...items, task]);
      setNewTitle("");
      void onChanged();
    } catch (err) {
      window.alert(errorMessage(err, "Couldn't add the task."));
    } finally {
      setAdding(false);
    }
  }

  const staffOptions = useMemo(() => [{ value: "", label: "Unassigned" }, ...staff.map((member) => ({ value: member.id, label: member.full_name || member.email || "Staff" }))], [staff]);
  const allLabels = useMemo(() => Array.from(new Set(data.items.flatMap((task) => task.labels))).sort(), [data.items]);
  const isOverdue = (task: PlanTask) => task.status !== "complete" && !!task.due_date && task.due_date < today;

  const columns: CollectionColumn<PlanTask>[] = [
    { id: "title", label: "Task", cell: (task) => <span className={cn(task.status === "complete" && "text-muted-foreground line-through")}>{task.is_milestone && <Flag className="mr-1 inline h-3.5 w-3.5 text-violet-500" />}{task.title}</span>, sort: (task) => task.title.toLowerCase() },
    { id: "status", label: "Status", cell: (task) => <StatusPill status={task.status} />, sort: (task) => TASK_STATUSES.findIndex((status) => status.id === task.status) },
    { id: "priority", label: "Priority", cell: (task) => <span className={priorityMeta(task.priority).tone}>{priorityMeta(task.priority).label}</span>, sort: (task) => PRIORITIES.findIndex((priority) => priority.id === task.priority) },
    { id: "assignee", label: "Assignee", cell: (task) => staffName(staff, task.assignee_id) ?? <span className="text-muted-foreground">—</span>, sort: (task) => staffName(staff, task.assignee_id) },
    { id: "due", label: "Due", cell: (task) => (task.due_date ? <span className={cn(isOverdue(task) && "font-medium text-rose-600 dark:text-rose-300")}>{shortDate(task.due_date)}</span> : <span className="text-muted-foreground">—</span>), sort: (task) => task.due_date ?? "9999" },
    { id: "labels", label: "Labels", cell: (task) => task.labels.join(", ") || <span className="text-muted-foreground">—</span> },
  ];

  const actions: CollectionAction<PlanTask>[] = [
    { label: "Status", icon: CheckCircle2, options: TASK_STATUSES.map((status) => ({ value: status.id, label: status.label })), pick: (rows, value) => patch(rows, { status: value }) },
    { label: "Priority", icon: Flag, options: PRIORITIES.map((priority) => ({ value: priority.id, label: priority.label })), pick: (rows, value) => patch(rows, { priority: value }) },
    { label: "Assign", icon: UserRound, options: staffOptions, pick: (rows, value) => patch(rows, { assignee_id: value || null }) },
    { label: "Due date", icon: CalendarClock, when: { submit: "Set due date", mode: "date", onSubmit: (rows, iso) => patch(rows, { due_date: iso.slice(0, 10) }) } },
    { label: "Label", icon: Tag, more: true, input: { placeholder: "Label", submit: "Add label", suggestions: allLabels, onSubmit: (rows, value) => Promise.all(rows.map((row) => adminApi("/api/admin/plans/tasks", { method: "PATCH", json: { ids: [row.id], labels: Array.from(new Set([...row.labels, value.trim()])).filter(Boolean) } }))).then(async () => { await data.reload(); return "Label added."; }) } },
    {
      label: "Delete", icon: Trash2, destructive: true, more: true,
      confirm: { title: (rows) => `Delete ${rows.length} task${rows.length === 1 ? "" : "s"}?`, confirmLabel: "Delete" },
      run: async (rows) => {
        await adminApi(`/api/admin/plans/tasks?ids=${rows.map((row) => row.id).join(",")}`, { method: "DELETE" });
        const gone = new Set(rows.map((row) => row.id));
        data.setItems((items) => items.filter((item) => !gone.has(item.id)));
        void onChanged();
        return "Deleted.";
      },
    },
  ];

  const done = data.items.filter((task) => task.status === "complete").length;

  return (
    <>
      <div className="mb-4">
        <button type="button" onClick={onBack} className="mb-2 flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"><ArrowLeft className="h-3.5 w-3.5" /> All plans</button>
        <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <div className="min-w-0">
            <h1 className="flex items-center gap-2 text-[25px] font-semibold tracking-tight"><span className={cn("h-3 w-3 shrink-0 rounded-full", colorDot(plan.color))} /><span className="truncate">{plan.name}</span>{plan.status === "archived" && <Badge variant="secondary">Archived</Badge>}</h1>
            <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
              {plan.description || "No description."} {done}/{data.items.length} done{plan.due_date ? ` · due ${shortDate(plan.due_date)}` : ""}{plan.owner_id ? ` · owner ${staffName(staff, plan.owner_id)}` : ""}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={onEdit}><Pencil className="h-3.5 w-3.5" /> Edit</Button>
            <Button variant="outline" size="sm" onClick={onArchive}>{plan.status === "archived" ? <><ArchiveRestore className="h-3.5 w-3.5" /> Restore</> : <><Archive className="h-3.5 w-3.5" /> Archive</>}</Button>
            <Button variant="outline" size="sm" onClick={onDelete} className="text-red-600 hover:text-red-700 dark:text-red-300"><Trash2 className="h-3.5 w-3.5" /> Delete</Button>
          </div>
        </div>
      </div>

      <CollectionView<PlanTask>
        {...data.collection}
        storageKey="admin-plan-tasks"
        urlPrefix="t"
        noun={["task", "tasks"]}
        defaultView="board"
        views={["board", "list", "table", "cards", "calendar"]}
        getId={(task) => task.id}
        title={(task) => task.title}
        subtitle={(task) => [staffName(staff, task.assignee_id), task.due_date ? `Due ${shortDate(task.due_date)}` : null].filter(Boolean).join(" · ") || null}
        badge={(task) => (isOverdue(task) ? <Badge variant="destructive">Overdue</Badge> : task.priority === "high" || task.priority === "urgent" ? <span className={cn("text-[11px] font-medium", priorityMeta(task.priority).tone)}>{priorityMeta(task.priority).label}</span> : null)}
        meta={(task) => (task.labels.length ? <span className="text-[11px] text-muted-foreground">{task.labels.join(" · ")}</span> : null)}
        searchText={(task) => [task.title, task.notes, task.labels.join(" "), staffName(staff, task.assignee_id)].filter(Boolean).join(" ")}
        columns={columns}
        sorts={[{ id: "position", label: "Board order", get: (task) => task.position }, { id: "created", label: "Created", get: (task) => task.created_at }]}
        defaultSort={{ id: "position", dir: "asc" }}
        filters={[
          { id: "mine", label: "Assigned to me", test: (task) => task.assignee_id === me },
          { id: "overdue", label: "Overdue", test: isOverdue },
          { id: "open", label: "Not complete", test: (task) => task.status !== "complete" },
          ...PRIORITIES.map((priority) => ({ id: `p-${priority.id}`, label: priority.label, group: "Priority", test: (task: PlanTask) => task.priority === priority.id })),
          ...allLabels.map((label) => ({ id: `l-${label}`, label, group: "Label", test: (task: PlanTask) => task.labels.includes(label) })),
        ]}
        boards={[{
          id: "status", label: "Status", lane: (task) => task.status,
          lanes: TASK_STATUSES.map((status) => ({ id: status.id, label: status.label })),
          onMove: (rows, lane) => patch(rows, { status: lane }),
        }]}
        dates={[{ id: "due", label: "Due date", get: (task) => task.due_date }]}
        stats={[
          { id: "open", label: "Open tasks", icon: ListChecks, filter: "open", value: (shown) => shown.filter((task) => task.status !== "complete").length, hint: (_shown, all) => `${all.length} in this plan` },
          { id: "done", label: "Complete", icon: CheckCircle2, tone: "good", value: (shown) => shown.filter((task) => task.status === "complete").length, hint: (shown) => (shown.length ? `${Math.round((shown.filter((task) => task.status === "complete").length / shown.length) * 100)}% of shown` : null) },
          { id: "overdue", label: "Overdue", icon: CalendarClock, tone: "bad", filter: "overdue", value: (shown) => shown.filter(isOverdue).length },
          { id: "blocked", label: "Blocked or waiting", icon: Flag, tone: "warn", value: (shown) => shown.filter((task) => task.status === "blocked" || task.status === "waiting").length },
          { id: "mine", label: "Assigned to me", icon: UserRound, filter: "mine", value: (shown) => shown.filter((task) => task.assignee_id === me && task.status !== "complete").length, hint: () => "Still open" },
        ]}
        actions={actions}
        lead={
          <form className="flex items-center gap-1.5" onSubmit={(event) => { event.preventDefault(); void addTask(); }}>
            <Input value={newTitle} onChange={(event) => setNewTitle(event.target.value)} placeholder="Add a task..." className="h-8 w-48 text-xs md:w-64" maxLength={300} />
            <Button type="submit" size="sm" disabled={adding || !newTitle.trim()}><Plus className="h-3.5 w-3.5" /> Add</Button>
          </form>
        }
        empty={<EmptyNotice icon={ListChecks} title="No tasks yet">Type a task in the box above and press Add.</EmptyNotice>}
        preview={(task, close) => <TaskEditor key={task.id} task={task} staffOptions={staffOptions} onSave={async (changes) => { await patch([task], changes); }} onDelete={async () => {
          if (!window.confirm(`Delete "${task.title}"?`)) return;
          await adminApi(`/api/admin/plans/tasks?ids=${task.id}`, { method: "DELETE" });
          data.setItems((items) => items.filter((item) => item.id !== task.id));
          void onChanged();
          close();
        }} />}
      />
    </>
  );
}

function StatusPill({ status }: { status: string }) {
  const meta = statusMeta(status);
  return <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", meta.tone)}>{meta.label}</span>;
}

function TaskEditor({ task, staffOptions, onSave, onDelete }: { task: PlanTask; staffOptions: { value: string; label: string }[]; onSave: (changes: Record<string, unknown>) => Promise<void>; onDelete: () => Promise<void> }) {
  const [form, setForm] = useState({ title: task.title, notes: task.notes ?? "", status: task.status as string, priority: task.priority as string, assignee_id: task.assignee_id ?? "", due_date: task.due_date ?? "", labels: task.labels.join(", "), is_milestone: task.is_milestone });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);

  async function save() {
    setSaving(true);
    setMessage(null);
    try {
      await onSave({ ...form, assignee_id: form.assignee_id || null, due_date: form.due_date || null, notes: form.notes || null, labels: form.labels });
      setMessage({ text: "Saved." });
    } catch (err) {
      setMessage({ text: errorMessage(err, "Couldn't save."), error: true });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3">
      <FieldLabel label="Title"><Input value={form.title} maxLength={300} onChange={(event) => setForm({ ...form, title: event.target.value })} /></FieldLabel>
      <div className="grid gap-3 sm:grid-cols-2">
        <FieldLabel label="Status"><NativeSelect value={form.status} onChange={(value) => setForm({ ...form, status: value })} options={TASK_STATUSES.map((status) => ({ value: status.id, label: status.label }))} /></FieldLabel>
        <FieldLabel label="Priority"><NativeSelect value={form.priority} onChange={(value) => setForm({ ...form, priority: value })} options={PRIORITIES.map((priority) => ({ value: priority.id, label: priority.label }))} /></FieldLabel>
        <FieldLabel label="Assignee"><NativeSelect value={form.assignee_id} onChange={(value) => setForm({ ...form, assignee_id: value })} options={staffOptions} /></FieldLabel>
        <FieldLabel label="Due"><Input type="date" value={form.due_date} onChange={(event) => setForm({ ...form, due_date: event.target.value })} /></FieldLabel>
      </div>
      <FieldLabel label="Labels" hint="Comma separated, e.g. artwork, billing"><Input value={form.labels} onChange={(event) => setForm({ ...form, labels: event.target.value })} /></FieldLabel>
      <FieldLabel label="Notes"><Textarea value={form.notes} rows={5} onChange={(event) => setForm({ ...form, notes: event.target.value })} /></FieldLabel>
      <label className="flex items-center gap-2 text-sm"><Checkbox checked={form.is_milestone} onCheckedChange={(value) => setForm({ ...form, is_milestone: value === true })} /> Milestone</label>
      {message && <p className={cn("text-sm", message.error ? "text-red-600 dark:text-red-300" : "text-emerald-600 dark:text-emerald-300")}>{message.text}</p>}
      <div className="flex gap-2">
        <Button onClick={() => void save()} disabled={saving || !form.title.trim()} className="flex-1">{saving ? "Saving..." : "Save task"}</Button>
        <Button variant="outline" onClick={() => void onDelete()} className="text-red-600 dark:text-red-300"><Trash2 className="h-4 w-4" /></Button>
      </div>
      <DetailList rows={[["Created", new Date(task.created_at).toLocaleString()], ["Completed", task.completed_at ? new Date(task.completed_at).toLocaleString() : null]]} />
    </div>
  );
}
