"use client";

import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import {
  Bell,
  Bot,
  CircleDot,
  Clock,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  GitBranch,
  Mail,
  MailOpen,
  MessageSquare,
  Pencil,
  PauseCircle,
  Phone,
  RefreshCw,
  Reply,
  Send,
  Settings,
  ShoppingBag,
  StickyNote,
  ToggleRight,
  Trash2,
  Users,
  Zap,
} from "lucide-react";

import {
  CollectionView,
  type CollectionAction,
  type CollectionColumn,
  type CollectionFilter,
  type CollectionMessage,
  type CollectionStat,
} from "@/components/admin/collection/collection-view";
import { DetailList, IconTile, muted } from "@/components/admin/collection/kit";
import { OnMount } from "@/components/admin/communications/comms-collections";
import { copyText, downloadCsv, plural, rowsToCsv, today } from "@/components/admin/content/collection-utils";
import { fmtDate, fmtDateTime, human } from "@/components/admin/pipeline/pipeline-ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// The Email tab's lists (automations, inbox, form submissions, history) as
// CollectionViews. Templates use ContentCollection.

export type Submission = {
  id: string; first_name: string; last_name: string | null; email: string;
  phone: string | null; company: string | null; subject: string | null;
  message: string; status: "new" | "read" | "replied" | "archived";
  notes: string | null; replied_at: string | null; created_at: string;
};

export type InboxMessage = {
  id: string; from_email: string; from_name: string | null; to_email: string;
  subject: string; body_text: string | null; body_html: string | null;
  is_read: boolean; received_at: string;
};

export type Automation = {
  id: string; name: string; description: string | null;
  trigger_type: string; trigger_conditions: Record<string, unknown>;
  action_type: string; action_data: Record<string, unknown>;
  delay_minutes: number; enabled: boolean;
  last_run_at: string | null; run_count: number; created_at: string;
};

export type HistoryEvent = {
  id: string; type: "submission" | "email_sent" | "email_received" | "sms" | "call" | "message";
  timestamp: string; title: string; description: string;
  contact_email: string | null; contact_name: string | null;
  status: string | null; meta: Record<string, unknown>;
};

export const TRIGGER_TYPES: { value: string; label: string; desc: string; icon: React.ElementType }[] = [
  { value: "contact_form_submission", label: "Contact form submission",  desc: "When someone submits the /contact form",           icon: FileText },
  { value: "new_order",               label: "New order placed",          desc: "When a customer places a new order",               icon: ShoppingBag },
  { value: "order_status_change",     label: "Order status changes",      desc: "When an order's status changes (e.g. shipped)",    icon: RefreshCw },
  { value: "payment_received",        label: "Payment received",          desc: "When a payment is successfully captured",          icon: ShoppingBag },
  { value: "new_customer",            label: "New customer registered",   desc: "When a new user account is created",               icon: Users },
  { value: "sms_received",            label: "SMS received",              desc: "When an inbound SMS is received via Twilio",       icon: MessageSquare },
  { value: "call_completed",          label: "Call completed",            desc: "When a Twilio call ends",                          icon: Phone },
  { value: "project_created",         label: "New project created",       desc: "When a production project is created",             icon: Settings },
  { value: "schedule_reminder",       label: "Scheduled reminder",        desc: "Run on a recurring schedule",                      icon: Clock },
];

export const ACTION_TYPES: { value: string; label: string; icon: React.ElementType }[] = [
  { value: "send_email",    label: "Send email",             icon: Mail },
  { value: "send_sms",      label: "Send SMS",               icon: MessageSquare },
  { value: "notify_admin",  label: "Notify admin",           icon: Bell },
  { value: "create_task",   label: "Create task / note",     icon: FileText },
  { value: "update_contact",label: "Update contact record",  icon: Users },
];

export const STATUS_SUBMISSION: Record<string, string> = {
  new:      "bg-blue-500/15 text-blue-700 dark:text-blue-300",
  read:     "bg-muted text-muted-foreground",
  replied:  "bg-green-500/15 text-green-700 dark:text-green-300",
  archived: "bg-muted/60 text-muted-foreground",
};

export const HISTORY_TYPE_META: Record<string, { label: string; color: string; icon: React.ElementType }> = {
  submission:     { label: "Form",     color: "bg-blue-500/15 text-blue-700",   icon: FileText },
  email_sent:     { label: "Sent",     color: "bg-green-500/15 text-green-700", icon: Send },
  email_received: { label: "Received", color: "bg-purple-500/15 text-purple-700", icon: Mail },
  sms:            { label: "SMS",      color: "bg-amber-500/15 text-amber-700", icon: MessageSquare },
  call:           { label: "Call",     color: "bg-orange-500/15 text-orange-700", icon: Phone },
  message:        { label: "Message",  color: "bg-muted text-muted-foreground",  icon: FileText },
};

const triggerLabel = (value: string) => TRIGGER_TYPES.find((t) => t.value === value)?.label ?? human(value);
const actionLabel = (value: string) => ACTION_TYPES.find((t) => t.value === value)?.label ?? human(value);
const count = <T,>(rows: T[], test: (row: T) => boolean) => rows.filter(test).length;
const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
const totalStat = <T,>(label: string, icon: React.ElementType): CollectionStat<T> => ({
  id: "total",
  label,
  icon: icon as CollectionStat<T>["icon"],
  value: (shown) => shown.length,
  hint: (shown, all) => (shown.length === all.length ? "Everything" : `Matching, of ${all.length}`),
});

const delayLabel = (minutes: number) => (!minutes ? "Immediate" : minutes % 1440 === 0 ? `${minutes / 1440}d` : minutes % 60 === 0 ? `${minutes / 60}h` : `${minutes}m`);

function OnOff({ on }: { on: boolean }) {
  return <Badge className={cn("whitespace-nowrap", on ? "bg-green-500/15 text-green-700 dark:text-green-300" : "bg-muted text-muted-foreground")}>{on ? "On" : "Off"}</Badge>;
}

// ─── Automations ─────────────────────────────────────────────────────────────

export function AutomationsCollection({
  items,
  loading,
  onRetry,
  onEdit,
  setEnabled,
  remove,
}: {
  items: Automation[];
  loading: boolean;
  onRetry: () => void;
  onEdit: (automation: Automation) => void;
  setEnabled: (rows: Automation[], enabled: boolean) => Promise<CollectionMessage>;
  remove: (rows: Automation[]) => Promise<CollectionMessage>;
}) {
  const triggers = useMemo(() => [...new Set(items.map((a) => a.trigger_type))], [items]);
  const actionsUsed = useMemo(() => [...new Set(items.map((a) => a.action_type))], [items]);

  const columns: CollectionColumn<Automation>[] = [
    {
      id: "name",
      label: "Name",
      sort: (a) => a.name.toLowerCase(),
      className: "min-w-[12rem]",
      cell: (a) => (
        <div className="min-w-0">
          <p className="truncate font-medium">{a.name}</p>
          {a.description && <p className="truncate text-[11px] text-muted-foreground">{a.description}</p>}
        </div>
      ),
    },
    { id: "trigger", label: "Trigger", sort: (a) => triggerLabel(a.trigger_type), className: "text-[12px]", cell: (a) => triggerLabel(a.trigger_type) },
    { id: "action", label: "Action", sort: (a) => actionLabel(a.action_type), className: "text-[12px]", cell: (a) => actionLabel(a.action_type) },
    { id: "delay", label: "Delay", sort: (a) => a.delay_minutes, className: "text-[12px] text-muted-foreground", cell: (a) => delayLabel(a.delay_minutes) },
    { id: "runs", label: "Runs", sort: (a) => a.run_count, className: "text-right tabular-nums text-muted-foreground", cell: (a) => a.run_count },
    { id: "last", label: "Last run", sort: (a) => a.last_run_at, className: "whitespace-nowrap text-muted-foreground", cell: (a) => fmtDateTime(a.last_run_at) },
    { id: "enabled", label: "Status", sort: (a) => (a.enabled ? 0 : 1), cell: (a) => <OnOff on={a.enabled} /> },
  ];

  const filters: CollectionFilter<Automation>[] = [
    { id: "on", label: "On", group: "Status", test: (a) => a.enabled },
    { id: "off", label: "Off", group: "Status", test: (a) => !a.enabled },
    ...triggers.map((t) => ({ id: `trig-${t}`, label: triggerLabel(t), group: "Trigger", test: (a: Automation) => a.trigger_type === t })),
    ...actionsUsed.map((t) => ({ id: `act-${t}`, label: actionLabel(t), group: "Action", test: (a: Automation) => a.action_type === t })),
    { id: "never-run", label: "Never run", test: (a) => !a.run_count },
  ];

  const stats: CollectionStat<Automation>[] = [
    totalStat("Automations", Zap),
    { id: "on", label: "On", icon: CheckCircle2, tone: "good", filter: "on", value: (_s, all) => count(all, (a) => a.enabled), hint: () => "Running" },
    { id: "off", label: "Off", icon: PauseCircle, filter: "off", value: (_s, all) => count(all, (a) => !a.enabled), hint: () => "Paused" },
    { id: "never-run", label: "Never run", icon: Clock, tone: "warn", filter: "never-run", value: (_s, all) => count(all, (a) => !a.run_count), hint: () => "No runs yet" },
    { id: "runs", label: "Total runs", icon: RefreshCw, value: (shown) => shown.reduce((sum, a) => sum + (a.run_count || 0), 0).toLocaleString(), hint: () => "Across the shown automations" },
  ];

  const actions: CollectionAction<Automation>[] = [
    { label: "Edit", icon: Pencil, single: true, run: (rows) => onEdit(rows[0]) },
    {
      label: "On / off",
      icon: ToggleRight,
      options: [
        { value: "on", label: "Turn on" },
        { value: "off", label: "Turn off" },
      ],
      pick: (rows, value) => setEnabled(rows.filter((a) => a.enabled !== (value === "on")), value === "on"),
    },
    {
      label: "Export CSV",
      icon: Download,
      more: true,
      run: (rows) => {
        downloadCsv(
          `automations-${today()}.csv`,
          rowsToCsv(rows, [
            ["id", (a) => a.id],
            ["name", (a) => a.name],
            ["description", (a) => a.description],
            ["trigger", (a) => a.trigger_type],
            ["action", (a) => a.action_type],
            ["delay_minutes", (a) => a.delay_minutes],
            ["enabled", (a) => a.enabled],
            ["run_count", (a) => a.run_count],
            ["last_run_at", (a) => a.last_run_at],
            ["action_data", (a) => JSON.stringify(a.action_data ?? {})],
          ]),
        );
        return `Exported ${plural(rows.length, "automation")} to CSV.`;
      },
    },
    {
      label: "Delete",
      icon: Trash2,
      destructive: true,
      confirm: { title: (rows) => `Delete ${rows.length === 1 ? `“${rows[0].name}”` : plural(rows.length, "automation")}?`, description: "They stop running right away. This can't be undone.", confirmLabel: "Delete" },
      run: (rows) => remove(rows),
    },
  ];

  return (
    <CollectionView<Automation>
      items={items}
      loading={loading}
      onRetry={onRetry}
      getId={(a) => a.id}
      title={(a) => a.name}
      subtitle={(a) => `${triggerLabel(a.trigger_type)} → ${actionLabel(a.action_type)}${a.delay_minutes ? ` after ${delayLabel(a.delay_minutes)}` : ""}`}
      media={(a) => <IconTile icon={Zap} className={cn(a.enabled && "bg-primary/15 text-primary")} />}
      badge={(a) => <OnOff on={a.enabled} />}
      meta={(a) => <span className="whitespace-nowrap">{plural(a.run_count, "run")}</span>}
      columns={columns}
      sorts={[{ id: "created", label: "Created", get: (a) => a.created_at }]}
      defaultSort={{ id: "name", dir: "asc" }}
      searchText={(a) => [a.name, a.description, triggerLabel(a.trigger_type), actionLabel(a.action_type)].filter(Boolean).join(" ")}
      filters={filters}
      stats={stats}
      boards={[
        {
          id: "enabled",
          label: "On / off",
          lanes: [
            { id: "on", label: <OnOff on /> },
            { id: "off", label: <OnOff on={false} /> },
          ],
          lane: (a) => (a.enabled ? "on" : "off"),
          onMove: (rows, lane) => setEnabled(rows.filter((a) => a.enabled !== (lane === "on")), lane === "on"),
        },
        { id: "trigger", label: "Trigger", lanes: triggers.map((t) => ({ id: t, label: triggerLabel(t) })), lane: (a) => a.trigger_type },
        { id: "action", label: "Action", lanes: actionsUsed.map((t) => ({ id: t, label: actionLabel(t) })), lane: (a) => a.action_type },
      ]}
      dates={[
        { id: "last", label: "Last run", get: (a) => a.last_run_at },
        { id: "created", label: "Created", get: (a) => a.created_at },
      ]}
      actions={actions}
      preview={(a) => (
        <DetailList
          rows={[
            ["Description", a.description],
            ["Trigger", triggerLabel(a.trigger_type)],
            ["Action", actionLabel(a.action_type)],
            ["Delay", delayLabel(a.delay_minutes)],
            ...Object.entries(a.action_data ?? {}).filter(([, v]) => v !== "" && v !== null && v !== undefined).map(([k, v]) => [human(k), String(v)] as [string, ReactNode]),
            ["Status", <OnOff key="on" on={a.enabled} />],
            ["Runs", String(a.run_count)],
            ["Last run", a.last_run_at ? fmtDateTime(a.last_run_at) : null],
            ["Created", fmtDateTime(a.created_at)],
          ]}
        />
      )}
      previewActions={(a, close) => (
        <Button size="sm" onClick={() => { close(); onEdit(a); }}>
          <Pencil className="h-4 w-4" /> Edit
        </Button>
      )}
      storageKey="admin-email-automations"
      urlPrefix="auto_"
      defaultView="table"
      views={["list", "table", "cards", "board", "calendar"]}
      noun={["automation", "automations"]}
      empty={<span>No automations yet. Click &ldquo;New Automation&rdquo; to get started.</span>}
    />
  );
}

// ─── Inbox ───────────────────────────────────────────────────────────────────

const senderOf = (m: InboxMessage) => m.from_name || m.from_email;
const replyHref = (email: string, subject?: string | null) => `mailto:${email}${subject ? `?subject=${encodeURIComponent(subject.startsWith("Re:") ? subject : `Re: ${subject}`)}` : ""}`;

export function EmailInboxCollection({
  items,
  loading,
  onRetry,
  setRead,
  empty,
}: {
  items: InboxMessage[];
  loading: boolean;
  onRetry: () => void;
  setRead: (rows: InboxMessage[], read: boolean) => Promise<CollectionMessage>;
  empty: ReactNode;
}) {
  // Opening an unread email marks it read once; "Mark unread" from the open preview then sticks.
  const [autoRead] = useState(() => new Set<string>());
  const weekAgo = daysAgo(7);
  const columns: CollectionColumn<InboxMessage>[] = [
    {
      id: "from",
      label: "From",
      sort: (m) => senderOf(m).toLowerCase(),
      className: "min-w-[10rem]",
      cell: (m) => (
        <span className={cn("flex items-center gap-1.5", !m.is_read && "font-semibold")}>
          {!m.is_read && <span className="h-2 w-2 shrink-0 rounded-full bg-primary" />}
          <span className="truncate">{senderOf(m)}</span>
        </span>
      ),
    },
    { id: "subject", label: "Subject", sort: (m) => m.subject.toLowerCase(), className: "min-w-[14rem]", cell: (m) => <div className="min-w-0"><p className="truncate">{m.subject}</p><p className="line-clamp-1 text-[11px] text-muted-foreground">{m.body_text}</p></div> },
    { id: "to", label: "To", sort: (m) => m.to_email, className: "text-muted-foreground", cell: (m) => m.to_email },
    { id: "received", label: "Received", sort: (m) => m.received_at, className: "whitespace-nowrap text-muted-foreground", cell: (m) => fmtDateTime(m.received_at) },
  ];

  const filters: CollectionFilter<InboxMessage>[] = [
    { id: "unread", label: "Unread", group: "Read", test: (m) => !m.is_read },
    { id: "read", label: "Read", group: "Read", test: (m) => m.is_read },
    { id: "week", label: "Last 7 days", icon: Clock, test: (m) => m.received_at >= weekAgo },
  ];

  const stats: CollectionStat<InboxMessage>[] = [
    totalStat("Emails", Mail),
    { id: "unread", label: "Unread", icon: Mail, tone: "warn", filter: "unread", value: (_s, all) => count(all, (m) => !m.is_read), hint: () => "Waiting for a look" },
    { id: "read", label: "Read", icon: MailOpen, filter: "read", value: (_s, all) => count(all, (m) => m.is_read), hint: () => "Opened" },
    { id: "week", label: "Last 7 days", icon: Clock, filter: "week", value: (_s, all) => count(all, (m) => m.received_at >= weekAgo), hint: () => "Received this week" },
    { id: "senders", label: "Senders", icon: Users, value: (shown) => new Set(shown.map((m) => m.from_email.toLowerCase())).size, hint: () => "Different people" },
  ];

  const actions: CollectionAction<InboxMessage>[] = [
    { label: "Reply", icon: Reply, single: true, run: (rows) => { window.location.href = replyHref(rows[0].from_email, rows[0].subject); } },
    {
      label: "Read state",
      icon: MailOpen,
      options: [
        { value: "read", label: "Mark read" },
        { value: "unread", label: "Mark unread" },
      ],
      pick: (rows, value) => setRead(rows.filter((m) => m.is_read !== (value === "read")), value === "read"),
    },
    {
      label: "Copy senders",
      icon: Copy,
      more: true,
      run: (rows) => {
        const emails = [...new Set(rows.map((m) => m.from_email))];
        return copyText(emails.join(", "), plural(emails.length, "email address", "email addresses"));
      },
    },
    {
      label: "Export CSV",
      icon: Download,
      more: true,
      run: (rows) => {
        downloadCsv(
          `email-inbox-${today()}.csv`,
          rowsToCsv(rows, [
            ["received_at", (m) => m.received_at],
            ["from_name", (m) => m.from_name],
            ["from_email", (m) => m.from_email],
            ["to_email", (m) => m.to_email],
            ["subject", (m) => m.subject],
            ["is_read", (m) => m.is_read],
            ["body_text", (m) => m.body_text],
          ]),
        );
        return `Exported ${plural(rows.length, "email")} to CSV.`;
      },
    },
  ];

  return (
    <CollectionView<InboxMessage>
      items={items}
      loading={loading}
      onRetry={onRetry}
      getId={(m) => m.id}
      title={(m) => m.subject || "(no subject)"}
      subtitle={(m) => <span className="line-clamp-1">{senderOf(m)}{m.body_text ? ` · ${m.body_text}` : ""}</span>}
      media={(m) => <IconTile icon={m.is_read ? MailOpen : Mail} className={cn(!m.is_read && "bg-primary/15 text-primary")} />}
      badge={(m) => (!m.is_read ? <Badge className="bg-primary/15 text-foreground">Unread</Badge> : null)}
      meta={(m) => <span className="whitespace-nowrap">{fmtDate(m.received_at)}</span>}
      columns={columns}
      defaultSort={{ id: "received", dir: "desc" }}
      searchText={(m) => [m.from_name, m.from_email, m.to_email, m.subject, m.body_text].filter(Boolean).join(" ")}
      filters={filters}
      stats={stats}
      boards={[
        {
          id: "read",
          label: "Read state",
          lanes: [
            { id: "unread", label: "Unread" },
            { id: "read", label: "Read" },
          ],
          lane: (m) => (m.is_read ? "read" : "unread"),
          onMove: (rows, lane) => setRead(rows.filter((m) => m.is_read !== (lane === "read")), lane === "read"),
        },
      ]}
      dates={[{ id: "received", label: "Received", get: (m) => m.received_at }]}
      actions={actions}
      preview={(m) => (
        <div className="space-y-3">
          {!m.is_read && !autoRead.has(m.id) && <OnMount run={() => { autoRead.add(m.id); void setRead([m], true); }} />}
          <div className="border-b pb-3">
            <div className="text-sm text-muted-foreground">From: {senderOf(m)} &lt;{m.from_email}&gt;</div>
            <div className="text-sm text-muted-foreground">To: {m.to_email}</div>
            <div className="text-[12px] text-muted-foreground">{new Date(m.received_at).toLocaleString()}</div>
          </div>
          {m.body_html
            ? <div className="prose prose-sm max-w-none dark:prose-invert" dangerouslySetInnerHTML={{ __html: m.body_html }} />
            : <pre className="whitespace-pre-wrap text-sm">{m.body_text}</pre>}
        </div>
      )}
      previewActions={(m) => (
        <>
          <Button variant="outline" size="sm" onClick={() => void setRead([m], false)}>
            <Mail className="h-4 w-4" /> Mark unread
          </Button>
          <Button size="sm" asChild>
            <a href={replyHref(m.from_email, m.subject)}><Reply className="h-4 w-4" /> Reply</a>
          </Button>
        </>
      )}
      storageKey="admin-email-inbox"
      urlPrefix="einbox_"
      defaultView="list"
      views={["list", "table", "cards", "board", "calendar"]}
      noun={["email", "emails"]}
      empty={empty}
    />
  );
}

// ─── Form submissions ────────────────────────────────────────────────────────

const SUB_STATUSES: Submission["status"][] = ["new", "read", "replied", "archived"];
const subName = (s: Submission) => [s.first_name, s.last_name].filter(Boolean).join(" ") || s.email;

function SubStatus({ status }: { status: string }) {
  return <span className={cn("whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium capitalize", STATUS_SUBMISSION[status] ?? "bg-muted text-muted-foreground")}>{status}</span>;
}

export function SubmissionsCollection({
  items,
  loading,
  onRetry,
  setStatus,
}: {
  items: Submission[];
  loading: boolean;
  onRetry: () => void;
  setStatus: (rows: Submission[], status: Submission["status"]) => Promise<CollectionMessage>;
}) {
  const weekAgo = daysAgo(7);

  const columns: CollectionColumn<Submission>[] = [
    {
      id: "name",
      label: "Name",
      sort: (s) => subName(s).toLowerCase(),
      className: "min-w-[12rem]",
      cell: (s) => (
        <div className="min-w-0">
          <p className="truncate font-medium">{subName(s)}{s.company ? <span className="font-normal text-muted-foreground"> — {s.company}</span> : null}</p>
          <p className="truncate text-[11px] text-muted-foreground">{s.email}</p>
        </div>
      ),
    },
    { id: "subject", label: "Subject", sort: (s) => s.subject?.toLowerCase() ?? null, className: "max-w-[18rem]", cell: (s) => <div className="min-w-0"><p className="truncate">{s.subject || "No subject"}</p><p className="line-clamp-1 text-[11px] text-muted-foreground">{s.message}</p></div> },
    { id: "phone", label: "Phone", sort: (s) => s.phone, className: "whitespace-nowrap", cell: (s) => s.phone || muted("—") },
    { id: "status", label: "Status", sort: (s) => SUB_STATUSES.indexOf(s.status), cell: (s) => <SubStatus status={s.status} /> },
    { id: "created", label: "Submitted", sort: (s) => s.created_at, className: "whitespace-nowrap text-muted-foreground", cell: (s) => fmtDateTime(s.created_at) },
    { id: "replied", label: "Replied", sort: (s) => s.replied_at, className: "whitespace-nowrap text-muted-foreground", cell: (s) => fmtDate(s.replied_at) },
  ];

  const filters: CollectionFilter<Submission>[] = [
    ...SUB_STATUSES.map((st) => ({ id: `status-${st}`, label: human(st), group: "Status", test: (s: Submission) => s.status === st })),
    { id: "week", label: "Last 7 days", icon: Clock, test: (s) => s.created_at >= weekAgo },
    { id: "has-phone", label: "Has phone", icon: Phone, test: (s) => Boolean(s.phone) },
    { id: "has-company", label: "Has company", test: (s) => Boolean(s.company) },
    { id: "has-notes", label: "Has notes", icon: StickyNote, test: (s) => Boolean(s.notes) },
  ];

  const stats: CollectionStat<Submission>[] = [
    totalStat("Submissions", FileText),
    { id: "new", label: "New", icon: CircleDot, tone: "warn", filter: "status-new", value: (_s, all) => count(all, (s) => s.status === "new"), hint: () => "Not opened yet" },
    { id: "read", label: "Read", icon: MailOpen, filter: "status-read", value: (_s, all) => count(all, (s) => s.status === "read"), hint: () => "Opened, no reply" },
    { id: "replied", label: "Replied", icon: Reply, tone: "good", filter: "status-replied", value: (_s, all) => count(all, (s) => s.status === "replied"), hint: () => "Answered" },
    { id: "week", label: "Last 7 days", icon: Clock, filter: "week", value: (_s, all) => count(all, (s) => s.created_at >= weekAgo), hint: () => "Sent in this week" },
  ];

  const actions: CollectionAction<Submission>[] = [
    { label: "Reply", icon: Reply, single: true, run: (rows) => { window.location.href = replyHref(rows[0].email, rows[0].subject); } },
    {
      label: "Status",
      icon: CircleDot,
      options: SUB_STATUSES.map((st) => ({ value: st, label: st === "replied" ? "Mark replied" : st === "archived" ? "Archive" : `Mark ${st}` })),
      pick: (rows, value) => setStatus(rows.filter((s) => s.status !== value), value as Submission["status"]),
    },
    { label: "Add to Pipeline", icon: GitBranch, single: true, run: (rows) => { window.location.href = `/admin/pipeline?from_submission=${rows[0].id}`; } },
    {
      label: "Copy emails",
      icon: Copy,
      more: true,
      run: (rows) => {
        const emails = [...new Set(rows.map((s) => s.email))];
        return copyText(emails.join(", "), plural(emails.length, "email address", "email addresses"));
      },
    },
    {
      label: "Export CSV",
      icon: Download,
      more: true,
      run: (rows) => {
        downloadCsv(
          `form-submissions-${today()}.csv`,
          rowsToCsv(rows, [
            ["id", (s) => s.id],
            ["submitted_at", (s) => s.created_at],
            ["first_name", (s) => s.first_name],
            ["last_name", (s) => s.last_name],
            ["email", (s) => s.email],
            ["phone", (s) => s.phone],
            ["company", (s) => s.company],
            ["subject", (s) => s.subject],
            ["message", (s) => s.message],
            ["status", (s) => s.status],
            ["notes", (s) => s.notes],
            ["replied_at", (s) => s.replied_at],
          ]),
        );
        return `Exported ${plural(rows.length, "submission")} to CSV.`;
      },
    },
  ];

  return (
    <CollectionView<Submission>
      items={items}
      loading={loading}
      onRetry={onRetry}
      getId={(s) => s.id}
      title={subName}
      subtitle={(s) => <span className="line-clamp-1">{[s.email, s.phone, s.subject].filter(Boolean).join(" · ")}</span>}
      media={(s) => (
        <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[12px] font-bold", s.status === "new" ? "bg-blue-500 text-white" : "bg-muted text-muted-foreground")}>
          {(s.first_name?.[0] ?? s.email[0] ?? "?").toUpperCase()}
        </span>
      )}
      badge={(s) => <SubStatus status={s.status} />}
      meta={(s) => <span className="whitespace-nowrap">{fmtDate(s.created_at)}</span>}
      columns={columns}
      defaultSort={{ id: "created", dir: "desc" }}
      searchText={(s) => [s.first_name, s.last_name, s.email, s.phone, s.company, s.subject, s.message, s.notes].filter(Boolean).join(" ")}
      filters={filters}
      stats={stats}
      boards={[
        {
          id: "status",
          label: "Status",
          lanes: SUB_STATUSES.map((st) => ({ id: st, label: <SubStatus status={st} /> })),
          lane: (s) => s.status,
          onMove: (rows, lane) => setStatus(rows.filter((s) => s.status !== lane), lane as Submission["status"]),
        },
      ]}
      dates={[
        { id: "created", label: "Submitted", get: (s) => s.created_at },
        { id: "replied", label: "Replied", get: (s) => s.replied_at },
      ]}
      actions={actions}
      preview={(s) => (
        <div className="space-y-3">
          {s.status === "new" && <OnMount run={() => void setStatus([s], "read")} />}
          <DetailList
            rows={[
              ["Email", <a key="e" href={`mailto:${s.email}`} className="text-primary hover:underline">{s.email}</a>],
              ["Phone", s.phone ? <a key="p" href={`tel:${s.phone}`} className="text-primary hover:underline">{s.phone}</a> : null],
              ["Company", s.company],
              ["Subject", s.subject],
              ["Status", <SubStatus key="s" status={s.status} />],
              ["Submitted", fmtDateTime(s.created_at)],
              ["Replied", s.replied_at ? fmtDateTime(s.replied_at) : null],
            ]}
          />
          <p className="whitespace-pre-wrap rounded-xl border bg-background/40 p-3 text-sm leading-relaxed">{s.message}</p>
          {s.notes && (
            <div className="rounded-lg border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-sm">
              <span className="font-semibold text-amber-700">Note: </span>{s.notes}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {(["read", "replied", "archived"] as const).filter((st) => st !== s.status).map((st) => (
              <Button key={st} variant="outline" size="sm" className="h-7 text-[12px]" onClick={() => void setStatus([s], st)}>
                {st === "replied" ? "Mark replied" : st === "archived" ? "Archive" : "Mark read"}
              </Button>
            ))}
          </div>
        </div>
      )}
      previewActions={(s) => (
        <>
          <Button variant="ghost" size="sm" className="mr-auto gap-1 text-primary" asChild>
            <Link href="/admin/agent" target="_blank"><Bot className="h-3.5 w-3.5" />Draft reply with AI</Link>
          </Button>
          <Button variant="outline" size="sm" asChild>
            <Link href={`/admin/pipeline?from_submission=${s.id}`}><GitBranch className="h-4 w-4" />Add to Pipeline</Link>
          </Button>
          <Button size="sm" asChild>
            <a href={replyHref(s.email, s.subject)}><Mail className="h-4 w-4" />Reply via email</a>
          </Button>
        </>
      )}
      storageKey="admin-email-submissions"
      urlPrefix="subs_"
      defaultView="list"
      views={["list", "table", "cards", "board", "calendar"]}
      noun={["submission", "submissions"]}
      empty={
        <span className="flex flex-col items-center gap-2">
          <FileText className="h-8 w-8 text-muted-foreground/30" />
          <span className="font-medium text-foreground">No submissions yet</span>
          <span>Submissions from <code className="font-mono text-xs">/contact</code> appear here automatically.</span>
        </span>
      }
    />
  );
}

// ─── History ─────────────────────────────────────────────────────────────────

const typeMeta = (type: string) => HISTORY_TYPE_META[type] ?? HISTORY_TYPE_META.message;

function TypeBadge({ type }: { type: string }) {
  const meta = typeMeta(type);
  return <span className={cn("whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-medium", meta.color)}>{meta.label}</span>;
}

export function HistoryCollection({
  items,
  loading,
  onRetry,
  onContact,
  lead,
}: {
  items: HistoryEvent[];
  loading: boolean;
  onRetry: () => void;
  /** Narrows the history to this contact (the server-side email filter). */
  onContact: (email: string) => void;
  lead?: ReactNode;
}) {
  const types = useMemo(() => [...new Set(items.map((e) => e.type))], [items]);
  const statuses = useMemo(() => [...new Set(items.map((e) => e.status).filter((s): s is string => Boolean(s)))].sort(), [items]);
  const contactOf = (e: HistoryEvent) => e.contact_name ?? e.contact_email;

  const columns: CollectionColumn<HistoryEvent>[] = [
    { id: "type", label: "Type", sort: (e) => typeMeta(e.type).label, cell: (e) => <TypeBadge type={e.type} /> },
    {
      id: "title",
      label: "Activity",
      sort: (e) => e.title.toLowerCase(),
      className: "min-w-[16rem]",
      cell: (e) => (
        <div className="min-w-0">
          <p className="truncate font-medium">{e.title}</p>
          {e.description && <p className="line-clamp-1 text-[11px] text-muted-foreground">{e.description}</p>}
        </div>
      ),
    },
    { id: "contact", label: "Contact", sort: (e) => contactOf(e)?.toLowerCase() ?? null, cell: (e) => contactOf(e) ?? muted("—") },
    { id: "status", label: "Status", sort: (e) => e.status, className: "capitalize text-muted-foreground", cell: (e) => e.status ?? "—" },
    { id: "when", label: "When", sort: (e) => e.timestamp, className: "whitespace-nowrap text-muted-foreground", cell: (e) => fmtDateTime(e.timestamp) },
  ];

  const filters: CollectionFilter<HistoryEvent>[] = [
    ...types.map((t) => ({ id: `type-${t}`, label: typeMeta(t).label, group: "Type", test: (e: HistoryEvent) => e.type === t })),
    ...statuses.map((s) => ({ id: `status-${s}`, label: human(s), group: "Status", test: (e: HistoryEvent) => e.status === s })),
    { id: "has-contact", label: "Has a contact", test: (e) => Boolean(e.contact_email) },
  ];

  const stats: CollectionStat<HistoryEvent>[] = [
    totalStat("Events", Clock),
    ...types.map((t) => ({
      id: `type-${t}`,
      label: typeMeta(t).label,
      icon: typeMeta(t).icon as CollectionStat<HistoryEvent>["icon"],
      filter: `type-${t}`,
      value: (_s: HistoryEvent[], all: HistoryEvent[]) => count(all, (e) => e.type === t),
    })),
    { id: "contacts", label: "Contacts", icon: Users, value: (shown) => new Set(shown.map((e) => e.contact_email?.toLowerCase()).filter(Boolean)).size, hint: () => "Different people" },
  ];

  const actions: CollectionAction<HistoryEvent>[] = [
    {
      label: "Copy emails",
      icon: Copy,
      show: (rows) => rows.some((e) => e.contact_email),
      run: (rows) => {
        const emails = [...new Set(rows.map((e) => e.contact_email).filter(Boolean))];
        return copyText(emails.join(", "), plural(emails.length, "email address", "email addresses"));
      },
    },
    {
      label: "Export CSV",
      icon: Download,
      run: (rows) => {
        downloadCsv(
          `communications-history-${today()}.csv`,
          rowsToCsv(rows, [
            ["timestamp", (e) => e.timestamp],
            ["type", (e) => e.type],
            ["title", (e) => e.title],
            ["description", (e) => e.description],
            ["contact_name", (e) => e.contact_name],
            ["contact_email", (e) => e.contact_email],
            ["status", (e) => e.status],
          ]),
        );
        return `Exported ${plural(rows.length, "event")} to CSV.`;
      },
    },
  ];

  return (
    <CollectionView<HistoryEvent>
      items={items}
      loading={loading}
      onRetry={onRetry}
      getId={(e) => e.id}
      title={(e) => e.title}
      subtitle={(e) => <span className="line-clamp-1">{[e.description, contactOf(e)].filter(Boolean).join(" · ")}</span>}
      media={(e) => {
        const meta = typeMeta(e.type);
        const Icon = meta.icon;
        return <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-full", meta.color)}><Icon className="h-4 w-4" /></span>;
      }}
      badge={(e) => <TypeBadge type={e.type} />}
      meta={(e) => <span className="whitespace-nowrap">{fmtDateTime(e.timestamp)}</span>}
      columns={columns}
      defaultSort={{ id: "when", dir: "desc" }}
      searchText={(e) => [e.title, e.description, e.contact_name, e.contact_email, e.status, typeMeta(e.type).label].filter(Boolean).join(" ")}
      filters={filters}
      stats={stats}
      boards={[{ id: "type", label: "Type", lanes: types.map((t) => ({ id: t, label: <TypeBadge type={t} /> })), lane: (e) => e.type }]}
      dates={[{ id: "when", label: "When", get: (e) => e.timestamp }]}
      actions={actions}
      preview={(e) => (
        <DetailList
          rows={[
            ["Type", <TypeBadge key="t" type={e.type} />],
            ["Activity", e.title],
            ["Details", e.description || null],
            ["Contact", contactOf(e)],
            ["Email", e.contact_email],
            ["Status", e.status],
            ["When", fmtDateTime(e.timestamp)],
            ...Object.entries(e.meta ?? {})
              .filter(([, v]) => v !== null && v !== undefined && v !== "" && typeof v !== "object")
              .slice(0, 12)
              .map(([k, v]) => [human(k), String(v)] as [string, ReactNode]),
          ]}
        />
      )}
      previewActions={(e, close) =>
        e.contact_email ? (
          <>
            <Button variant="outline" size="sm" onClick={() => { close(); onContact(e.contact_email!); }}>
              <Users className="h-4 w-4" /> Only this contact
            </Button>
            <Button size="sm" asChild>
              <a href={`mailto:${e.contact_email}`}><Mail className="h-4 w-4" /> Email</a>
            </Button>
          </>
        ) : null
      }
      storageKey="admin-email-history"
      urlPrefix="hist_"
      defaultView="list"
      views={["list", "table", "cards", "board", "calendar"]}
      noun={["event", "events"]}
      lead={lead}
      empty={
        <span className="flex flex-col items-center gap-2">
          <Clock className="h-8 w-8 text-muted-foreground/30" />
          <span className="font-medium text-foreground">No history yet</span>
          <span>Email, SMS, call, and form activity will appear here.</span>
        </span>
      }
    />
  );
}
