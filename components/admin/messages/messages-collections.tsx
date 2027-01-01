"use client";

import { useMemo } from "react";
import { ArrowDownLeft, ArrowUpRight, CalendarDays, CheckCheck, CircleDot, Copy, Download, Inbox, Lock, Mail, MessageSquare, Package, Pencil, Phone, Reply, ToggleRight, Trash2, User } from "lucide-react";

import {
  CollectionView,
  useCollectionData,
  type CollectionAction,
  type CollectionColumn,
  type CollectionFilter,
  type CollectionMessage,
  type CollectionStat,
} from "@/components/admin/collection/collection-view";
import { DetailList, IconTile, muted } from "@/components/admin/collection/kit";
import { fmtDate, fmtDateTime, human } from "@/components/admin/pipeline/pipeline-ui";
import { copyText, downloadCsv, plural, rowsToCsv, today } from "@/components/admin/content/collection-utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { AdminDashboardData } from "@/lib/admin/types";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import { cn } from "@/lib/utils";
import { FormTypeBadge } from "@/components/admin/contact-submission-details";
import { FORM_TYPE_LABEL, type StoredFormType } from "@/lib/contact/forms";

// The Messages page's lists as CollectionViews: every message (beside the
// inbox), contact-page submissions and booking templates.

export type DashMessage = AdminDashboardData["messages"][number];
type DashUser = AdminDashboardData["users"][number];
type DashOrder = AdminDashboardData["orders"][number];

export type BookingTemplate = {
  id: string;
  name: string;
  channel: "email" | "sms";
  notification_type: string;
  subject?: string | null;
  body: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type ContactSubmission = {
  id: string;
  first_name: string;
  last_name: string | null;
  email: string;
  phone: string | null;
  company: string | null;
  subject: string | null;
  message: string;
  status: "new" | "read" | "replied" | "archived";
  created_at: string;
  /** Which contact-page form sent it; "general" for the old single form. */
  form_type?: StoredFormType | null;
  details?: Record<string, unknown> | null;
  attachments?: unknown[] | null;
};

const FORM_TYPES = Object.keys(FORM_TYPE_LABEL) as StoredFormType[];
const formTypeOf = (s: ContactSubmission): StoredFormType => (s.form_type && s.form_type in FORM_TYPE_LABEL ? s.form_type : "general");
const detailText = (s: ContactSubmission) =>
  Object.values(s.details ?? {})
    .map((v) => (Array.isArray(v) ? v.join(" ") : String(v ?? "")))
    .join(" ");

function ChannelBadge({ channel }: { channel: string }) {
  const tone =
    channel === "sms"
      ? "bg-primary/15 text-foreground"
      : channel === "email"
        ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
        : channel === "contact_form"
          ? "bg-blue-500/10 text-blue-700 dark:text-blue-300"
          : "bg-secondary text-secondary-foreground";
  return <Badge className={cn("whitespace-nowrap", tone)}>{channel === "contact_form" ? "Contact Form" : human(channel)}</Badge>;
}

const channelIcon = (channel: string) => (channel === "sms" ? MessageSquare : channel === "email" ? Mail : channel === "contact_form" ? User : Inbox);

// ─── All messages ────────────────────────────────────────────────────────────

/** Every message (newest 1,000), for the "All messages" list. */
export function useAllMessages() {
  return useCollectionData<DashMessage>(async () => {
    const db = getSupabaseBrowserClient();
    if (!db) return [];
    const { data, error } = await db
      .from("messages")
      .select("id, user_id, order_id, subject, body, channel, direction, internal_only, read_at, sent_at, created_at")
      .order("created_at", { ascending: false })
      .limit(1000);
    if (error) throw error;
    return (data ?? []) as DashMessage[];
  });
}

export function MessagesCollection({
  data,
  users,
  orders,
  onOpen,
  onReply,
  markRead,
}: {
  data: ReturnType<typeof useAllMessages>;
  users: DashUser[];
  orders: DashOrder[];
  /** Opens the message in the detail sheet (and marks it read). */
  onOpen: (message: DashMessage) => void;
  onReply: (message: DashMessage) => void;
  markRead: (rows: DashMessage[]) => Promise<CollectionMessage>;
}) {
  const userById = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);
  const orderById = useMemo(() => new Map(orders.map((o) => [o.id, o])), [orders]);
  const person = (m: DashMessage) => {
    const u = m.user_id ? userById.get(m.user_id) : undefined;
    return u ? u.full_name || u.email || u.phone || "Unnamed" : null;
  };
  const orderLabel = (m: DashMessage) => (m.order_id ? orderById.get(m.order_id)?.order_number ?? m.order_id.slice(0, 8) : null);
  const channels = useMemo(() => [...new Set(data.items.map((m) => m.channel))].sort(), [data.items]);
  const directions = useMemo(() => [...new Set(data.items.map((m) => m.direction))].sort(), [data.items]);

  const columns: CollectionColumn<DashMessage>[] = [
    {
      id: "subject",
      label: "Message",
      sort: (m) => (m.subject ?? "").toLowerCase(),
      className: "min-w-[16rem]",
      cell: (m) => (
        <div className="min-w-0">
          <div className="flex items-center gap-2 font-medium">
            {!m.read_at && <span className="h-2 w-2 shrink-0 rounded-full bg-primary" aria-label="Unread" />}
            <span className="truncate">{m.subject || "Untitled message"}</span>
          </div>
          <p className="line-clamp-1 text-xs text-muted-foreground">{m.body || "No body preview"}</p>
        </div>
      ),
    },
    { id: "person", label: "Customer", sort: (m) => person(m)?.toLowerCase() ?? null, className: "whitespace-nowrap", cell: (m) => person(m) ?? muted("—") },
    { id: "channel", label: "Channel", sort: (m) => m.channel, cell: (m) => <ChannelBadge channel={m.channel} /> },
    { id: "direction", label: "Direction", sort: (m) => m.direction, cell: (m) => human(m.direction) },
    { id: "order", label: "Order", sort: (m) => orderLabel(m), className: "font-mono text-xs", cell: (m) => orderLabel(m) ?? muted("None") },
    { id: "created", label: "Created", sort: (m) => m.created_at, className: "whitespace-nowrap text-muted-foreground", cell: (m) => fmtDateTime(m.created_at) },
  ];

  const filters: CollectionFilter<DashMessage>[] = [
    ...channels.map((c) => ({ id: `ch-${c}`, label: c === "contact_form" ? "Contact Form" : human(c), group: "Channel", test: (m: DashMessage) => m.channel === c })),
    ...directions.map((d) => ({ id: `dir-${d}`, label: human(d), group: "Direction", test: (m: DashMessage) => m.direction === d })),
    { id: "unread", label: "Unread", icon: CircleDot, test: (m) => !m.read_at },
    { id: "has-order", label: "Linked to an order", icon: Package, test: (m) => Boolean(m.order_id) },
    { id: "internal", label: "Internal only", icon: Lock, test: (m) => Boolean(m.internal_only) },
  ];

  const stats: CollectionStat<DashMessage>[] = [
    { id: "total", label: "Messages", icon: MessageSquare, value: (shown) => shown.length, hint: (shown) => `${shown.filter((m) => m.direction === "inbound").length} in · ${shown.filter((m) => m.direction === "outbound").length} out` },
    {
      id: "unread",
      label: "Unread",
      icon: CircleDot,
      filter: "unread",
      value: (shown) => shown.filter((m) => !m.read_at).length,
      tone: data.items.some((m) => !m.read_at) ? "warn" : "default",
    },
    { id: "orders", label: "On an order", icon: Package, filter: "has-order", value: (shown) => shown.filter((m) => m.order_id).length },
    { id: "internal", label: "Internal only", icon: Lock, filter: "internal", value: (shown) => shown.filter((m) => m.internal_only).length },
  ];

  const actions: CollectionAction<DashMessage>[] = [
    { label: "Reply", icon: Reply, single: true, run: (rows) => onReply(rows[0]) },
    { label: "Mark read", icon: CheckCheck, show: (rows) => rows.some((m) => !m.read_at), run: (rows) => markRead(rows.filter((m) => !m.read_at)) },
    {
      label: "Export CSV",
      icon: Download,
      run: (rows) => {
        downloadCsv(
          `messages-${today()}.csv`,
          rowsToCsv(rows, [
            ["id", (m) => m.id],
            ["created_at", (m) => m.created_at],
            ["sent_at", (m) => m.sent_at],
            ["channel", (m) => m.channel],
            ["direction", (m) => m.direction],
            ["customer", (m) => person(m)],
            ["order", (m) => orderLabel(m)],
            ["subject", (m) => m.subject],
            ["body", (m) => m.body],
            ["read_at", (m) => m.read_at],
            ["internal_only", (m) => m.internal_only],
          ]),
        );
        return `Exported ${plural(rows.length, "message")} to CSV.`;
      },
    },
  ];

  return (
    <CollectionView<DashMessage>
      {...data.collection}
      getId={(m) => m.id}
      title={(m) => m.subject || "Untitled message"}
      subtitle={(m) => <span className="line-clamp-1">{[person(m), m.body].filter(Boolean).join(" · ") || "No body preview"}</span>}
      media={(m) => <IconTile icon={channelIcon(m.channel)} className={cn(!m.read_at && "bg-primary/15 text-primary")} />}
      badge={(m) => (
        <>
          {!m.read_at && <Badge className="bg-primary/15 text-foreground">Unread</Badge>}
          <ChannelBadge channel={m.channel} />
        </>
      )}
      meta={(m) => (
        <span className="flex items-center gap-1 whitespace-nowrap">
          {m.direction === "inbound" ? <ArrowDownLeft className="h-3 w-3" /> : <ArrowUpRight className="h-3 w-3" />}
          {fmtDate(m.created_at)}
        </span>
      )}
      columns={columns}
      defaultSort={{ id: "created", dir: "desc" }}
      searchText={(m) => [m.subject, m.body, m.channel, m.direction, person(m), orderLabel(m), m.order_id].filter(Boolean).join(" ")}
      filters={filters}
      boards={[
        { id: "channel", label: "Channel", lanes: channels.map((c) => ({ id: c, label: <ChannelBadge channel={c} /> })), lane: (m) => m.channel },
        { id: "direction", label: "Direction", lanes: directions.map((d) => ({ id: d, label: human(d) })), lane: (m) => m.direction },
        {
          id: "read",
          label: "Read state",
          lanes: [
            { id: "unread", label: "Unread", droppable: false },
            { id: "read", label: "Read" },
          ],
          lane: (m) => (m.read_at ? "read" : "unread"),
          onMove: (rows, lane) => (lane === "read" ? markRead(rows.filter((m) => !m.read_at)) : null),
        },
      ]}
      dates={[
        { id: "created", label: "Created", get: (m) => m.created_at },
        { id: "sent", label: "Sent", get: (m) => m.sent_at ?? null },
      ]}
      stats={stats}
      actions={actions}
      onOpen={onOpen}
      storageKey="admin-messages-all"
      urlPrefix="msg_"
      defaultView="table"
      views={["list", "table", "board", "calendar"]}
      noun={["message", "messages"]}
      empty={<span className="flex flex-col items-center gap-2"><Inbox className="h-6 w-6" />No messages yet.</span>}
    />
  );
}

// ─── Contact page submissions ────────────────────────────────────────────────

export const CONTACT_STATUSES: { value: ContactSubmission["status"]; label: string; tone: string }[] = [
  { value: "new", label: "New", tone: "bg-blue-500/10 text-blue-700 dark:text-blue-300" },
  { value: "read", label: "Read", tone: "bg-secondary text-secondary-foreground" },
  { value: "replied", label: "Replied", tone: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" },
  { value: "archived", label: "Archived", tone: "bg-orange-500/10 text-orange-700 dark:text-orange-300" },
];

function ContactStatusBadge({ status }: { status: string }) {
  const meta = CONTACT_STATUSES.find((s) => s.value === status);
  return <Badge className={cn("whitespace-nowrap", meta?.tone ?? "bg-secondary text-secondary-foreground")}>{meta?.label ?? human(status)}</Badge>;
}

const fullName = (s: ContactSubmission) => [s.first_name, s.last_name].filter(Boolean).join(" ") || s.email;
const initialsOf = (s: ContactSubmission) => `${s.first_name?.[0] ?? ""}${s.last_name?.[0] ?? ""}`.toUpperCase() || s.email[0]?.toUpperCase() || "?";

export function ContactSubmissionsCollection({
  items,
  loading,
  onRetry,
  onOpen,
  onReply,
  setStatus,
  storageKey = "admin-messages-contact",
  urlPrefix = "contact_",
  showType = true,
}: {
  items: ContactSubmission[];
  loading: boolean;
  onRetry: () => void;
  onOpen: (submission: ContactSubmission) => void;
  onReply: (submission: ContactSubmission) => void;
  setStatus: (rows: ContactSubmission[], status: ContactSubmission["status"]) => Promise<CollectionMessage>;
  storageKey?: string;
  urlPrefix?: string;
  /** Show the form type column, filters and board (off on a one-type page). */
  showType?: boolean;
}) {
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

  const columns: CollectionColumn<ContactSubmission>[] = [
    {
      id: "name",
      label: "Name",
      sort: (s) => fullName(s).toLowerCase(),
      className: "min-w-[12rem]",
      cell: (s) => (
        <div className="min-w-0">
          <p className="truncate font-medium">{fullName(s)}</p>
          <p className="truncate text-[11px] text-muted-foreground">{s.email}</p>
        </div>
      ),
    },
    { id: "subject", label: "Subject", sort: (s) => s.subject?.toLowerCase() ?? null, className: "max-w-[18rem]", cell: (s) => <div className="min-w-0"><p className="truncate">{s.subject || "No subject"}</p><p className="line-clamp-1 text-[11px] text-muted-foreground">{s.message}</p></div> },
    ...(showType
      ? [{ id: "type", label: "Form", sort: (s: ContactSubmission) => FORM_TYPES.indexOf(formTypeOf(s)), cell: (s: ContactSubmission) => <FormTypeBadge type={formTypeOf(s)} /> }]
      : []),
    { id: "phone", label: "Phone", sort: (s) => s.phone, className: "whitespace-nowrap", cell: (s) => s.phone || muted("—") },
    { id: "company", label: "Company", sort: (s) => s.company?.toLowerCase() ?? null, cell: (s) => s.company || muted("—") },
    { id: "status", label: "Status", sort: (s) => CONTACT_STATUSES.findIndex((x) => x.value === s.status), cell: (s) => <ContactStatusBadge status={s.status} /> },
    { id: "created", label: "Submitted", sort: (s) => s.created_at, className: "whitespace-nowrap text-muted-foreground", cell: (s) => fmtDateTime(s.created_at) },
  ];

  const filters: CollectionFilter<ContactSubmission>[] = [
    ...CONTACT_STATUSES.map((s) => ({ id: `status-${s.value}`, label: s.label, group: "Status", test: (row: ContactSubmission) => row.status === s.value })),
    ...(showType ? FORM_TYPES.map((t) => ({ id: `type-${t}`, label: FORM_TYPE_LABEL[t], group: "Form", test: (row: ContactSubmission) => formTypeOf(row) === t })) : []),
    { id: "has-files", label: "Has files", test: (s) => Array.isArray(s.attachments) && s.attachments.length > 0 },
    { id: "week", label: "Last 7 days", icon: CalendarDays, test: (s) => s.created_at >= weekAgo },
    { id: "has-phone", label: "Has phone", icon: Phone, test: (s) => Boolean(s.phone) },
    { id: "has-company", label: "Has company", test: (s) => Boolean(s.company) },
  ];

  const stats: CollectionStat<ContactSubmission>[] = [
    { id: "total", label: "Submissions", icon: Inbox, value: (shown) => shown.length },
    {
      id: "new",
      label: "New",
      icon: CircleDot,
      filter: "status-new",
      value: (shown) => shown.filter((s) => s.status === "new").length,
      tone: items.some((s) => s.status === "new") ? "warn" : "default",
    },
    { id: "replied", label: "Replied", icon: Reply, filter: "status-replied", value: (shown) => shown.filter((s) => s.status === "replied").length, tone: "good" },
    { id: "week", label: "Last 7 days", icon: CalendarDays, filter: "week", value: (shown) => shown.filter((s) => s.created_at >= weekAgo).length },
  ];

  const actions: CollectionAction<ContactSubmission>[] = [
    { label: "Reply", icon: Reply, single: true, run: (rows) => onReply(rows[0]) },
    {
      label: "Status",
      icon: CircleDot,
      options: CONTACT_STATUSES.map((s) => ({ value: s.value, label: `Mark ${s.label.toLowerCase()}` })),
      pick: (rows, value) => setStatus(rows, value as ContactSubmission["status"]),
    },
    {
      label: "Copy emails",
      icon: Copy,
      more: true,
      run: (rows) => copyText([...new Set(rows.map((s) => s.email))].join(", "), plural(new Set(rows.map((s) => s.email)).size, "email address", "email addresses")),
    },
    {
      label: "Export CSV",
      icon: Download,
      more: true,
      run: (rows) => {
        downloadCsv(
          `contact-submissions-${today()}.csv`,
          rowsToCsv(rows, [
            ["id", (s) => s.id],
            ["submitted_at", (s) => s.created_at],
            ["first_name", (s) => s.first_name],
            ["last_name", (s) => s.last_name],
            ["email", (s) => s.email],
            ["phone", (s) => s.phone],
            ["company", (s) => s.company],
            ["form", (s) => FORM_TYPE_LABEL[formTypeOf(s)]],
            ["subject", (s) => s.subject],
            ["message", (s) => s.message],
            ["details", (s) => (s.details && Object.keys(s.details).length ? JSON.stringify(s.details) : "")],
            ["status", (s) => s.status],
          ]),
        );
        return `Exported ${plural(rows.length, "submission")} to CSV.`;
      },
    },
  ];

  return (
    <CollectionView<ContactSubmission>
      items={items}
      loading={loading}
      onRetry={onRetry}
      getId={(s) => s.id}
      title={fullName}
      subtitle={(s) => <span className="line-clamp-1">{[s.subject, s.message].filter(Boolean).join(" · ")}</span>}
      media={(s) => (
        <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-full text-xs font-semibold", s.status === "new" ? "bg-blue-500 text-white" : "bg-primary/15 text-primary")}>{initialsOf(s)}</span>
      )}
      badge={(s) => <ContactStatusBadge status={s.status} />}
      meta={(s) => (
        <span className="inline-flex items-center gap-2 whitespace-nowrap">
          {showType && formTypeOf(s) !== "general" && <FormTypeBadge type={formTypeOf(s)} />}
          {fmtDate(s.created_at)}
        </span>
      )}
      columns={columns}
      defaultSort={{ id: "created", dir: "desc" }}
      searchText={(s) => [s.first_name, s.last_name, s.email, s.phone, s.company, s.subject, s.message, FORM_TYPE_LABEL[formTypeOf(s)], detailText(s)].filter(Boolean).join(" ")}
      filters={filters}
      boards={[
        {
          id: "status",
          label: "Status",
          lanes: CONTACT_STATUSES.map((s) => ({ id: s.value, label: <ContactStatusBadge status={s.value} /> })),
          lane: (s) => s.status,
          onMove: (rows, lane) => setStatus(rows.filter((r) => r.status !== lane), lane as ContactSubmission["status"]),
        },
        ...(showType
          ? [{ id: "form", label: "Form", lanes: FORM_TYPES.map((t) => ({ id: t, label: <FormTypeBadge type={t} />, droppable: false })), lane: (s: ContactSubmission) => formTypeOf(s) }]
          : []),
      ]}
      dates={[{ id: "created", label: "Submitted", get: (s) => s.created_at }]}
      stats={stats}
      actions={actions}
      onOpen={onOpen}
      storageKey={storageKey}
      urlPrefix={urlPrefix}
      defaultView="table"
      views={["list", "table", "cards", "board", "calendar"]}
      noun={["submission", "submissions"]}
      empty={<span className="flex flex-col items-center gap-2"><User className="h-6 w-6" />No contact submissions yet.</span>}
    />
  );
}

// ─── Booking templates ───────────────────────────────────────────────────────

function ActiveBadge({ active }: { active: boolean }) {
  return <Badge className={cn("whitespace-nowrap", active ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "bg-secondary text-secondary-foreground")}>{active ? "Active" : "Inactive"}</Badge>;
}

export function BookingTemplatesCollection({
  items,
  loading,
  onRetry,
  onEdit,
  setActive,
  remove,
}: {
  items: BookingTemplate[];
  loading: boolean;
  onRetry: () => void;
  onEdit: (template: BookingTemplate) => void;
  setActive: (rows: BookingTemplate[], active: boolean) => Promise<CollectionMessage>;
  remove: (rows: BookingTemplate[]) => Promise<CollectionMessage>;
}) {
  const types = useMemo(() => [...new Set(items.map((t) => t.notification_type))].sort(), [items]);

  const columns: CollectionColumn<BookingTemplate>[] = [
    {
      id: "name",
      label: "Template name",
      sort: (t) => t.name.toLowerCase(),
      className: "min-w-[14rem]",
      cell: (t) => (
        <div className="min-w-0">
          <p className="truncate font-medium">{t.name}</p>
          <p className="line-clamp-1 text-xs text-muted-foreground">{t.channel === "email" && t.subject ? t.subject : t.body}</p>
        </div>
      ),
    },
    { id: "channel", label: "Channel", sort: (t) => t.channel, cell: (t) => <ChannelBadge channel={t.channel} /> },
    { id: "type", label: "Type", sort: (t) => t.notification_type, cell: (t) => human(t.notification_type) },
    { id: "active", label: "Status", sort: (t) => (t.is_active ? 0 : 1), cell: (t) => <ActiveBadge active={t.is_active} /> },
    { id: "updated", label: "Updated", sort: (t) => t.updated_at, className: "whitespace-nowrap text-muted-foreground", cell: (t) => fmtDateTime(t.updated_at) },
  ];

  const filters: CollectionFilter<BookingTemplate>[] = [
    { id: "ch-email", label: "Email", group: "Channel", test: (t) => t.channel === "email" },
    { id: "ch-sms", label: "SMS", group: "Channel", test: (t) => t.channel === "sms" },
    ...types.map((type) => ({ id: `type-${type}`, label: human(type), group: "Type", test: (t: BookingTemplate) => t.notification_type === type })),
    { id: "active", label: "Active", group: "Status", test: (t) => t.is_active },
    { id: "inactive", label: "Inactive", group: "Status", test: (t) => !t.is_active },
  ];

  const actions: CollectionAction<BookingTemplate>[] = [
    { label: "Edit", icon: Pencil, single: true, run: (rows) => onEdit(rows[0]) },
    {
      label: "Active",
      icon: ToggleRight,
      options: [
        { value: "on", label: "Turn on" },
        { value: "off", label: "Turn off" },
      ],
      pick: (rows, value) => setActive(rows.filter((t) => t.is_active !== (value === "on")), value === "on"),
    },
    {
      label: "Export CSV",
      icon: Download,
      more: true,
      run: (rows) => {
        downloadCsv(
          `booking-templates-${today()}.csv`,
          rowsToCsv(rows, [
            ["id", (t) => t.id],
            ["name", (t) => t.name],
            ["channel", (t) => t.channel],
            ["notification_type", (t) => t.notification_type],
            ["subject", (t) => t.subject],
            ["body", (t) => t.body],
            ["is_active", (t) => t.is_active],
            ["updated_at", (t) => t.updated_at],
          ]),
        );
        return `Exported ${plural(rows.length, "template")} to CSV.`;
      },
    },
    {
      label: "Delete",
      icon: Trash2,
      destructive: true,
      confirm: {
        title: (rows) => `Delete ${rows.length === 1 ? `“${rows[0].name}”` : plural(rows.length, "template")}?`,
        description: "Bookings stop using deleted templates right away. This can't be undone.",
        confirmLabel: "Delete",
      },
      run: (rows) => remove(rows),
    },
  ];

  return (
    <CollectionView<BookingTemplate>
      items={items}
      loading={loading}
      onRetry={onRetry}
      getId={(t) => t.id}
      title={(t) => t.name}
      subtitle={(t) => <span className="line-clamp-1">{t.channel === "email" && t.subject ? t.subject : t.body}</span>}
      media={(t) => <IconTile icon={t.channel === "sms" ? MessageSquare : Mail} />}
      badge={(t) => (
        <>
          <ChannelBadge channel={t.channel} />
          <ActiveBadge active={t.is_active} />
        </>
      )}
      meta={(t) => <span className="whitespace-nowrap">{human(t.notification_type)}</span>}
      columns={columns}
      defaultSort={{ id: "updated", dir: "desc" }}
      searchText={(t) => [t.name, t.subject, t.body, t.notification_type, t.channel].filter(Boolean).join(" ")}
      filters={filters}
      boards={[
        {
          id: "active",
          label: "Status",
          lanes: [
            { id: "active", label: <ActiveBadge active /> },
            { id: "inactive", label: <ActiveBadge active={false} /> },
          ],
          lane: (t) => (t.is_active ? "active" : "inactive"),
          onMove: (rows, lane) => setActive(rows.filter((t) => t.is_active !== (lane === "active")), lane === "active"),
        },
        { id: "type", label: "Type", lanes: types.map((type) => ({ id: type, label: human(type) })), lane: (t) => t.notification_type },
        { id: "channel", label: "Channel", lanes: [{ id: "email", label: <ChannelBadge channel="email" /> }, { id: "sms", label: <ChannelBadge channel="sms" /> }], lane: (t) => t.channel },
      ]}
      actions={actions}
      preview={(t) => (
        <div className="space-y-4">
          <DetailList
            rows={[
              ["Channel", <ChannelBadge key="ch" channel={t.channel} />],
              ["Type", human(t.notification_type)],
              ["Status", <ActiveBadge key="st" active={t.is_active} />],
              ["Subject", t.channel === "email" ? t.subject ?? null : "—"],
              ["Created", fmtDateTime(t.created_at)],
              ["Updated", fmtDateTime(t.updated_at)],
            ]}
          />
          <div>
            <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Message</p>
            <div className="whitespace-pre-wrap rounded-xl border bg-background/40 p-3 text-sm leading-6">{t.body}</div>
          </div>
        </div>
      )}
      previewActions={(t, close) => (
        <Button size="sm" onClick={() => { close(); onEdit(t); }}>
          <Pencil className="h-4 w-4" /> Edit
        </Button>
      )}
      storageKey="admin-messages-booking-templates"
      urlPrefix="tpl_"
      defaultView="table"
      views={["list", "table", "cards", "board"]}
      noun={["template", "templates"]}
      empty={<span>No templates yet. Click <strong>New template</strong> to create your first.</span>}
    />
  );
}
