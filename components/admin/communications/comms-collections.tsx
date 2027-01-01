"use client";

import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { AtSign, Building2, Copy, Download, Filter, Mail, MessageSquare, Phone, PhoneIncoming, PhoneMissed, PhoneOutgoing, Timer, Users } from "lucide-react";

import {
  CollectionView,
  type CollectionAction,
  type CollectionColumn,
  type CollectionFilter,
  type CollectionStat,
} from "@/components/admin/collection/collection-view";
import { DetailList, muted } from "@/components/admin/collection/kit";
import { copyText, downloadCsv, plural, rowsToCsv, today } from "@/components/admin/content/collection-utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// Communications' call history and contacts as CollectionViews.

export type TwilioCall = {
  sid: string;
  to: string;
  from: string;
  status: string;
  direction: string;
  duration: string;
  price: string | null;
  priceUnit: string;
  dateCreated: string;
  startTime: string | null;
  endTime: string | null;
};

export type ContactRow = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  source: "user" | "contact";
};

export function formatPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 10) return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  if (digits.length === 11 && digits[0] === "1") return `(${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7)}`;
  return phone;
}

export function formatDuration(seconds: string | number): string {
  const s = Number(seconds);
  if (!s || isNaN(s)) return "--:--";
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return `${m}:${String(sec).padStart(2, "0")}`;
}

export function formatDateTime(date: string | null): string {
  if (!date) return "—";
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short", month: "short", day: "numeric", year: "numeric",
    hour: "numeric", minute: "2-digit",
  }).format(new Date(date));
}

export function formatDateShort(date: string | null): string {
  if (!date) return "—";
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(new Date(date));
}

export function formatEstCost(price: string | null): string {
  if (!price) return "—";
  const n = Math.abs(Number(price));
  return `$${n.toFixed(4)}`;
}

const CALL_STATUS_STYLE: Record<string, string> = {
  completed: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  "in-progress": "bg-blue-500/15 text-blue-700 dark:text-blue-300",
  "no-answer": "bg-red-500/15 text-red-600 dark:text-red-400",
  busy: "bg-orange-500/15 text-orange-700 dark:text-orange-300",
  failed: "bg-red-500/15 text-red-600 dark:text-red-400",
  canceled: "bg-secondary text-secondary-foreground",
  queued: "bg-secondary text-secondary-foreground",
  ringing: "bg-blue-500/15 text-blue-700 dark:text-blue-300",
};
const CALL_STATUS_LABEL: Record<string, string> = { "no-answer": "No Answer", "in-progress": "In Progress" };
const callStatusLabel = (status: string) => CALL_STATUS_LABEL[status] ?? status.charAt(0).toUpperCase() + status.slice(1);
const CALL_STATUS_ORDER = ["completed", "in-progress", "ringing", "queued", "no-answer", "busy", "failed", "canceled"];
const isMissed = (status: string) => status === "no-answer" || status === "busy" || status === "failed";

export function CallStatusBadge({ status }: { status: string }) {
  return <Badge className={cn("px-1.5 py-0 text-[10px]", CALL_STATUS_STYLE[status] ?? "bg-secondary text-secondary-foreground")}>{callStatusLabel(status)}</Badge>;
}

export function CallDirectionIcon({ direction, status }: { direction: string; status: string }) {
  if (isMissed(status)) return <PhoneMissed className="h-4 w-4 text-red-500" />;
  if (direction.startsWith("outbound")) return <PhoneOutgoing className="h-4 w-4 text-blue-500" />;
  return <PhoneIncoming className="h-4 w-4 text-emerald-500" />;
}

/** Runs `run` once when mounted (loads a call's recordings and notes when its preview opens). */
export function OnMount({ run }: { run: () => void }) {
  const ran = useRef(false);
  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    run();
  }, [run]);
  return null;
}

// ─── Calls ───────────────────────────────────────────────────────────────────

export function CallsCollection({
  calls,
  loading,
  onRetry,
  isOutbound,
  otherParty,
  recorded,
  renderDetail,
  onCallBack,
  onSms,
  onOnlyNumber,
  lead,
  toolbar,
  empty,
  noun,
  storageKey,
}: {
  calls: TwilioCall[];
  loading: boolean;
  onRetry: () => void;
  isOutbound: (call: TwilioCall) => boolean;
  otherParty: (call: TwilioCall) => string;
  /** True once the call's recordings are known to exist. */
  recorded: (sid: string) => boolean;
  /** Recordings, transcripts and notes for the preview panel. */
  renderDetail: (call: TwilioCall) => ReactNode;
  onCallBack: (number: string) => void;
  onSms: (number: string) => void;
  onOnlyNumber: (number: string) => void;
  lead?: ReactNode;
  toolbar?: ReactNode;
  empty?: ReactNode;
  noun: [string, string];
  storageKey: string;
}) {
  const statuses = useMemo(() => {
    const seen = new Set(calls.map((c) => c.status));
    return [...CALL_STATUS_ORDER.filter((s) => seen.has(s)), ...[...seen].filter((s) => !CALL_STATUS_ORDER.includes(s))];
  }, [calls]);
  const dir = (c: TwilioCall) => (isOutbound(c) ? "outbound" : "inbound");

  const columns: CollectionColumn<TwilioCall>[] = [
    {
      id: "number",
      label: "Number",
      sort: (c) => otherParty(c),
      className: "whitespace-nowrap",
      cell: (c) => (
        <span className="flex items-center gap-2 font-medium">
          <CallDirectionIcon direction={dir(c)} status={c.status} />
          {formatPhone(otherParty(c))}
        </span>
      ),
    },
    { id: "direction", label: "Direction", sort: dir, cell: (c) => (isOutbound(c) ? "Outbound" : "Inbound") },
    { id: "status", label: "Status", sort: (c) => CALL_STATUS_ORDER.indexOf(c.status), cell: (c) => <CallStatusBadge status={c.status} /> },
    { id: "duration", label: "Duration", sort: (c) => Number(c.duration) || 0, className: "text-right tabular-nums", cell: (c) => formatDuration(c.duration) },
    { id: "cost", label: "Est. cost", sort: (c) => Math.abs(Number(c.price)) || null, className: "text-right tabular-nums text-muted-foreground", cell: (c) => formatEstCost(c.price) },
    { id: "date", label: "Date", sort: (c) => c.dateCreated, className: "whitespace-nowrap text-muted-foreground", cell: (c) => formatDateTime(c.dateCreated) },
  ];

  const filters: CollectionFilter<TwilioCall>[] = [
    { id: "in", label: "Inbound", group: "Direction", icon: PhoneIncoming, test: (c) => !isOutbound(c) },
    { id: "out", label: "Outbound", group: "Direction", icon: PhoneOutgoing, test: (c) => isOutbound(c) },
    ...statuses.map((s) => ({ id: `status-${s}`, label: callStatusLabel(s), group: "Status", test: (c: TwilioCall) => c.status === s })),
    { id: "missed", label: "Missed", icon: PhoneMissed, test: (c) => isMissed(c.status) },
    { id: "long", label: "Over 1 minute", icon: Timer, test: (c) => Number(c.duration) > 60 },
  ];

  const seconds = (rows: TwilioCall[]) => rows.reduce((sum, c) => sum + (Number(c.duration) || 0), 0);
  const callStats: CollectionStat<TwilioCall>[] = [
    {
      id: "total",
      label: noun[1].charAt(0).toUpperCase() + noun[1].slice(1),
      icon: Phone,
      value: (shown) => shown.length,
      hint: (shown) => `${shown.filter((c) => !isOutbound(c)).length} in · ${shown.filter((c) => isOutbound(c)).length} out`,
    },
    {
      id: "missed",
      label: "Missed",
      icon: PhoneMissed,
      filter: "missed",
      value: (shown) => shown.filter((c) => isMissed(c.status)).length,
      hint: () => "No answer, busy or failed",
      tone: calls.some((c) => isMissed(c.status)) ? "warn" : "default",
    },
    {
      id: "talk",
      label: "Talk time",
      icon: Timer,
      value: (shown) => formatDuration(seconds(shown)),
      hint: (shown) => {
        const answered = shown.filter((c) => Number(c.duration) > 0);
        return answered.length ? `${formatDuration(Math.round(seconds(answered) / answered.length))} average` : "No answered calls";
      },
    },
    {
      id: "long",
      label: "Over 1 minute",
      icon: Timer,
      filter: "long",
      value: (shown) => shown.filter((c) => Number(c.duration) > 60).length,
    },
  ];

  const actions: CollectionAction<TwilioCall>[] = [
    { label: "Call back", icon: Phone, single: true, run: (rows) => onCallBack(otherParty(rows[0])) },
    { label: "SMS", icon: MessageSquare, single: true, run: (rows) => onSms(otherParty(rows[0])) },
    { label: "Only this number", icon: Filter, single: true, run: (rows) => onOnlyNumber(otherParty(rows[0])) },
    {
      label: "Copy numbers",
      icon: Copy,
      more: true,
      run: (rows) => {
        const numbers = [...new Set(rows.map(otherParty))];
        return copyText(numbers.join(", "), plural(numbers.length, "number"));
      },
    },
    {
      label: "Export CSV",
      icon: Download,
      more: true,
      run: (rows) => {
        downloadCsv(
          `calls-${today()}.csv`,
          rowsToCsv(rows, [
            ["sid", (c) => c.sid],
            ["date", (c) => c.dateCreated],
            ["direction", dir],
            ["number", otherParty],
            ["from", (c) => c.from],
            ["to", (c) => c.to],
            ["status", (c) => c.status],
            ["duration_seconds", (c) => c.duration],
            ["price", (c) => c.price],
            ["price_unit", (c) => c.priceUnit],
          ]),
        );
        return `Exported ${plural(rows.length, noun[0], noun[1])} to CSV.`;
      },
    },
  ];

  return (
    <CollectionView<TwilioCall>
      items={calls}
      loading={loading}
      onRetry={onRetry}
      getId={(c) => c.sid}
      title={(c) => formatPhone(otherParty(c))}
      subtitle={(c) => `${isOutbound(c) ? "Outbound" : "Inbound"} · ${formatDuration(c.duration)}`}
      media={(c) => (
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full border bg-secondary/50">
          <CallDirectionIcon direction={dir(c)} status={c.status} />
        </span>
      )}
      badge={(c) => (
        <>
          <CallStatusBadge status={c.status} />
          {recorded(c.sid) && <Badge className="bg-purple-500/15 px-1.5 py-0 text-[10px] text-purple-700 dark:text-purple-300">Recorded</Badge>}
        </>
      )}
      meta={(c) => <span className="whitespace-nowrap">{formatDateShort(c.dateCreated)}</span>}
      columns={columns}
      defaultSort={{ id: "date", dir: "desc" }}
      searchText={(c) => [otherParty(c), formatPhone(otherParty(c)), c.from, c.to, c.status, dir(c)].join(" ")}
      filters={filters}
      boards={[
        { id: "status", label: "Status", lanes: statuses.map((s) => ({ id: s, label: <CallStatusBadge status={s} /> })), lane: (c) => c.status },
        { id: "direction", label: "Direction", lanes: [{ id: "inbound", label: "Inbound" }, { id: "outbound", label: "Outbound" }], lane: dir },
      ]}
      dates={[{ id: "date", label: "Call date", get: (c) => c.dateCreated }]}
      stats={callStats}
      actions={actions}
      preview={(c) => (
        <div className="space-y-4">
          <DetailList
            rows={[
              ["Number", formatPhone(otherParty(c))],
              ["Direction", isOutbound(c) ? "Outbound" : "Inbound"],
              ["Status", <CallStatusBadge key="s" status={c.status} />],
              ["Duration", formatDuration(c.duration)],
              ["Date & time", formatDateTime(c.dateCreated)],
              ["Est. cost", formatEstCost(c.price)],
            ]}
          />
          {renderDetail(c)}
        </div>
      )}
      previewActions={(c, close) => (
        <>
          <Button variant="outline" size="sm" className="mr-auto" onClick={() => { close(); onOnlyNumber(otherParty(c)); }}>
            <Filter className="h-4 w-4" /> Only this number
          </Button>
          <Button variant="outline" size="sm" onClick={() => { close(); onSms(otherParty(c)); }}>
            <MessageSquare className="h-4 w-4" /> SMS
          </Button>
          <Button size="sm" onClick={() => { close(); onCallBack(otherParty(c)); }}>
            <Phone className="h-4 w-4" /> Call back
          </Button>
        </>
      )}
      storageKey={storageKey}
      urlPrefix="calls_"
      defaultView="list"
      views={["list", "table", "board", "calendar"]}
      noun={noun}
      lead={lead}
      toolbar={toolbar}
      empty={empty}
    />
  );
}

// ─── Contacts ────────────────────────────────────────────────────────────────

const SOURCE_LABEL: Record<ContactRow["source"], string> = { user: "Account", contact: "Contact form" };

export function CommsContactsCollection({
  contacts,
  loading,
  onRetry,
  onCall,
  onSms,
  toolbar,
}: {
  contacts: ContactRow[];
  loading: boolean;
  onRetry: () => void;
  onCall: (phone: string) => void;
  onSms: (phone: string) => void;
  toolbar?: ReactNode;
}) {
  const columns: CollectionColumn<ContactRow>[] = [
    {
      id: "name",
      label: "Name",
      sort: (c) => c.name.toLowerCase(),
      className: "min-w-[12rem]",
      cell: (c) => <span className="font-medium">{c.name}</span>,
    },
    { id: "phone", label: "Phone", sort: (c) => c.phone, className: "whitespace-nowrap", cell: (c) => (c.phone ? formatPhone(c.phone) : muted("—")) },
    { id: "email", label: "Email", sort: (c) => c.email?.toLowerCase() ?? null, cell: (c) => c.email || muted("—") },
    { id: "company", label: "Company", sort: (c) => c.company?.toLowerCase() ?? null, cell: (c) => c.company || muted("—") },
    { id: "source", label: "Source", sort: (c) => c.source, cell: (c) => <Badge variant="outline">{SOURCE_LABEL[c.source]}</Badge> },
  ];

  const filters: CollectionFilter<ContactRow>[] = [
    { id: "src-user", label: "Accounts", group: "Source", test: (c) => c.source === "user" },
    { id: "src-contact", label: "Contact form", group: "Source", test: (c) => c.source === "contact" },
    { id: "has-phone", label: "Has phone", icon: Phone, test: (c) => Boolean(c.phone) },
    { id: "has-email", label: "Has email", icon: AtSign, test: (c) => Boolean(c.email) },
    { id: "has-company", label: "Has company", icon: Building2, test: (c) => Boolean(c.company) },
  ];

  const contactStats: CollectionStat<ContactRow>[] = [
    { id: "total", label: "Contacts", icon: Users, value: (shown) => shown.length, hint: (shown) => `${shown.filter((c) => c.source === "user").length} accounts · ${shown.filter((c) => c.source === "contact").length} contact form` },
    { id: "phone", label: "With a phone", icon: Phone, filter: "has-phone", value: (shown) => shown.filter((c) => c.phone).length, hint: () => "Can call or text" },
    { id: "email", label: "With an email", icon: AtSign, filter: "has-email", value: (shown) => shown.filter((c) => c.email).length },
    { id: "company", label: "With a company", icon: Building2, filter: "has-company", value: (shown) => shown.filter((c) => c.company).length },
  ];

  const actions: CollectionAction<ContactRow>[] = [
    { label: "Call", icon: Phone, single: true, disabled: (rows) => (rows[0]?.phone ? null : "No phone number"), run: (rows) => onCall(rows[0].phone!) },
    { label: "SMS", icon: MessageSquare, single: true, disabled: (rows) => (rows[0]?.phone ? null : "No phone number"), run: (rows) => onSms(rows[0].phone!) },
    {
      label: "Email",
      icon: Mail,
      show: (rows) => rows.some((c) => c.email),
      run: (rows) => {
        const emails = [...new Set(rows.map((c) => c.email).filter(Boolean))];
        window.location.href = rows.length === 1 ? `mailto:${emails[0]}` : `mailto:?bcc=${encodeURIComponent(emails.join(","))}`;
      },
    },
    {
      label: "Copy emails",
      icon: Copy,
      more: true,
      show: (rows) => rows.some((c) => c.email),
      run: (rows) => {
        const emails = [...new Set(rows.map((c) => c.email).filter(Boolean))];
        return copyText(emails.join(", "), plural(emails.length, "email address", "email addresses"));
      },
    },
    {
      label: "Copy phones",
      icon: Phone,
      more: true,
      show: (rows) => rows.some((c) => c.phone),
      run: (rows) => {
        const phones = [...new Set(rows.map((c) => c.phone).filter(Boolean))];
        return copyText(phones.join(", "), plural(phones.length, "phone number"));
      },
    },
    {
      label: "Export CSV",
      icon: Download,
      more: true,
      run: (rows) => {
        downloadCsv(
          `contacts-${today()}.csv`,
          rowsToCsv(rows, [
            ["name", (c) => c.name],
            ["email", (c) => c.email],
            ["phone", (c) => c.phone],
            ["company", (c) => c.company],
            ["source", (c) => SOURCE_LABEL[c.source]],
          ]),
        );
        return `Exported ${plural(rows.length, "contact")} to CSV.`;
      },
    },
  ];

  return (
    <CollectionView<ContactRow>
      items={contacts}
      loading={loading}
      onRetry={onRetry}
      getId={(c) => `${c.source}-${c.id}`}
      title={(c) => c.name}
      subtitle={(c) => [c.phone ? formatPhone(c.phone) : null, c.email, c.company].filter(Boolean).join(" · ")}
      media={(c) => <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary/15 text-xs font-semibold text-primary">{c.name.slice(0, 2).toUpperCase()}</span>}
      badge={(c) => <Badge variant="outline">{SOURCE_LABEL[c.source]}</Badge>}
      columns={columns}
      defaultSort={{ id: "name", dir: "asc" }}
      searchText={(c) => [c.name, c.email, c.phone, c.phone?.replace(/\D/g, ""), c.company].filter(Boolean).join(" ")}
      filters={filters}
      boards={[{ id: "source", label: "Source", lanes: [{ id: "user", label: "Accounts" }, { id: "contact", label: "Contact form" }], lane: (c) => c.source }]}
      stats={contactStats}
      actions={actions}
      preview={(c) => (
        <DetailList
          rows={[
            ["Name", c.name],
            ["Phone", c.phone ? <a key="p" href={`tel:${c.phone}`} className="text-primary hover:underline">{formatPhone(c.phone)}</a> : null],
            ["Email", c.email ? <a key="e" href={`mailto:${c.email}`} className="text-primary hover:underline">{c.email}</a> : null],
            ["Company", c.company],
            ["Source", SOURCE_LABEL[c.source]],
          ]}
        />
      )}
      previewActions={(c, close) => (
        <>
          {c.email && (
            <Button variant="outline" size="sm" asChild>
              <a href={`mailto:${c.email}`}><Mail className="h-4 w-4" /> Email</a>
            </Button>
          )}
          {c.phone && (
            <Button variant="outline" size="sm" onClick={() => { close(); onSms(c.phone!); }}>
              <MessageSquare className="h-4 w-4" /> SMS
            </Button>
          )}
          {c.phone && (
            <Button size="sm" onClick={() => { close(); onCall(c.phone!); }}>
              <Phone className="h-4 w-4" /> Call
            </Button>
          )}
        </>
      )}
      storageKey="admin-comms-contacts"
      urlPrefix="ccontacts_"
      defaultView="list"
      views={["list", "table", "cards", "board"]}
      noun={["contact", "contacts"]}
      toolbar={toolbar}
      empty={<span className="flex flex-col items-center gap-2"><Users className="h-6 w-6" />No contacts found.</span>}
    />
  );
}
