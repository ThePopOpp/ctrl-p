"use client";

import { useEffect, useMemo, useState } from "react";
import { AtSign, Copy, Download, Mail, MapPin, Megaphone, MessageSquare, Phone, Repeat, Send, UserCheck, UserX, Users } from "lucide-react";

import {
  CollectionView,
  useCollectionData,
  type CollectionAction,
  type CollectionBoard,
  type CollectionColumn,
  type CollectionFilter,
  type CollectionStat,
} from "@/components/admin/collection/collection-view";
import { DetailList, IconTile, muted } from "@/components/admin/collection/kit";
import { fmtDate, fmtDateTime, human } from "@/components/admin/pipeline/pipeline-ui";
import { copyText, downloadCsv, plural, rowsToCsv, today } from "@/components/admin/content/collection-utils";
import { loadUserAddresses } from "@/components/admin/orders/collection-helpers";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { AdminUser } from "@/lib/admin/types";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import { cn } from "@/lib/utils";

// Marketing's two lists as CollectionViews: the audience (every account you
// can reach) and the campaigns already sent (outbound messages grouped by
// send).

// ─── Audience ────────────────────────────────────────────────────────────────

type Reach = "both" | "email" | "sms" | "none";
const REACH_LABEL: Record<Reach, string> = { both: "Email + SMS", email: "Email only", sms: "SMS only", none: "No contact" };
const reachOf = (u: AdminUser): Reach => (u.email && u.phone ? "both" : u.email ? "email" : u.phone ? "sms" : "none");
const nameOf = (u: AdminUser) => u.full_name || u.email || u.phone || "Unnamed";
const initials = (text: string) => text.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "?";

function Avatar({ text, className }: { text: string; className?: string }) {
  return <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary/15 text-xs font-semibold text-primary", className)}>{initials(text)}</span>;
}

function ReachBadge({ reach }: { reach: Reach }) {
  const tone = reach === "both" ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : reach === "none" ? "bg-red-500/10 text-red-700 dark:text-red-300" : "bg-secondary text-secondary-foreground";
  return <Badge className={cn("whitespace-nowrap", tone)}>{REACH_LABEL[reach]}</Badge>;
}

const count = <T,>(rows: T[], test: (row: T) => boolean) => rows.filter(test).length;

const USER_CSV: [string, (u: AdminUser) => unknown][] = [
  ["id", (u) => u.id],
  ["name", (u) => u.full_name],
  ["email", (u) => u.email],
  ["phone", (u) => u.phone],
  ["company", (u) => u.company],
  ["role", (u) => u.role],
  ["status", (u) => u.status],
  ["created_at", (u) => u.created_at],
  ["last_login_at", (u) => u.last_login_at],
];

export function AudienceCollection({
  users,
  loading,
  onRetry,
  onCampaign,
}: {
  users: AdminUser[];
  loading: boolean;
  onRetry: () => void;
  /** Opens the campaign sheet aimed at these people. */
  onCampaign: (users: AdminUser[]) => void;
}) {
  const roles = useMemo(() => [...new Set(users.map((u) => u.role))].sort(), [users]);
  // Saved addresses (default shipping first) for the map view.
  const [addresses, setAddresses] = useState<Map<string, string>>(() => new Map());
  const userIds = useMemo(() => users.map((u) => u.id).sort().join(","), [users]);
  useEffect(() => {
    let live = true;
    if (!userIds) return;
    void loadUserAddresses(userIds.split(",")).then((found) => {
      if (live) setAddresses(found);
    });
    return () => {
      live = false;
    };
  }, [userIds]);
  const statuses = useMemo(() => [...new Set(users.map((u) => u.status || "unknown"))].sort(), [users]);

  const columns: CollectionColumn<AdminUser>[] = [
    {
      id: "name",
      label: "Name",
      sort: (u) => nameOf(u).toLowerCase(),
      className: "min-w-[12rem]",
      cell: (u) => (
        <div className="min-w-0">
          <p className="truncate font-medium">{nameOf(u)}</p>
          {u.company && <p className="truncate text-[11px] text-muted-foreground">{u.company}</p>}
        </div>
      ),
    },
    { id: "email", label: "Email", sort: (u) => u.email?.toLowerCase() ?? null, cell: (u) => u.email || muted("—") },
    { id: "phone", label: "Phone", sort: (u) => u.phone ?? null, className: "whitespace-nowrap", cell: (u) => u.phone || muted("—") },
    { id: "role", label: "Role", sort: (u) => u.role, cell: (u) => <Badge variant="outline">{human(u.role)}</Badge> },
    { id: "status", label: "Status", sort: (u) => u.status, cell: (u) => human(u.status) },
    { id: "reach", label: "Reachable by", sort: (u) => ["both", "email", "sms", "none"].indexOf(reachOf(u)), cell: (u) => <ReachBadge reach={reachOf(u)} /> },
    { id: "created", label: "Joined", sort: (u) => u.created_at, className: "whitespace-nowrap text-muted-foreground", cell: (u) => fmtDate(u.created_at) },
    { id: "login", label: "Last login", sort: (u) => u.last_login_at ?? null, className: "whitespace-nowrap text-muted-foreground", cell: (u) => fmtDate(u.last_login_at) },
  ];

  const filters: CollectionFilter<AdminUser>[] = [
    ...roles.map((r) => ({ id: `role-${r}`, label: human(r), group: "Role", test: (u: AdminUser) => u.role === r })),
    ...statuses.map((s) => ({ id: `status-${s}`, label: human(s), group: "Status", test: (u: AdminUser) => (u.status || "unknown") === s })),
    { id: "has-email", label: "Has email", icon: AtSign, test: (u) => Boolean(u.email) },
    { id: "has-phone", label: "Has phone", icon: Phone, test: (u) => Boolean(u.phone) },
    { id: "no-contact", label: "No contact info", icon: UserX, test: (u) => !u.email && !u.phone },
    { id: "has-company", label: "Has company", test: (u) => Boolean(u.company) },
    { id: "has-address", label: "Has address", icon: MapPin, test: (u) => addresses.has(u.id) },
  ];

  const stats: CollectionStat<AdminUser>[] = [
    { id: "total", label: "People", icon: Users, value: (shown) => shown.length, hint: (shown, all) => (shown.length === all.length ? "Everyone" : `Matching, of ${all.length}`) },
    { id: "email", label: "Email ready", icon: AtSign, tone: "good", filter: "has-email", value: (_s, all) => count(all, (u) => Boolean(u.email)), hint: (_s, all) => `of ${all.length}` },
    { id: "sms", label: "SMS ready", icon: Phone, tone: "good", filter: "has-phone", value: (_s, all) => count(all, (u) => Boolean(u.phone)), hint: (_s, all) => `of ${all.length}` },
    { id: "none", label: "No contact info", icon: UserX, tone: "bad", filter: "no-contact", value: (_s, all) => count(all, (u) => !u.email && !u.phone), hint: () => "Can't be reached" },
    { id: "active", label: "Active", icon: UserCheck, value: (_s, all) => count(all, (u) => u.status === "active"), hint: () => "Role audiences send to these" },
  ];

  const boards: CollectionBoard<AdminUser>[] = [
    { id: "role", label: "Role", lanes: roles.map((r) => ({ id: r, label: human(r) })), lane: (u) => u.role },
    { id: "reach", label: "Reachable by", lanes: (Object.keys(REACH_LABEL) as Reach[]).map((r) => ({ id: r, label: <ReachBadge reach={r} /> })), lane: reachOf },
  ];

  const actions: CollectionAction<AdminUser>[] = [
    {
      label: "Send campaign",
      icon: Megaphone,
      disabled: (rows) => (rows.length > 500 ? "At most 500 people per send" : rows.every((u) => !u.email && !u.phone) ? "None of these have an email or phone" : null),
      run: (rows) => onCampaign(rows),
    },
    {
      label: "Copy emails",
      icon: Copy,
      show: (rows) => rows.some((u) => u.email),
      run: (rows) => copyText(rows.map((u) => u.email).filter(Boolean).join(", "), plural(rows.filter((u) => u.email).length, "email address", "email addresses")),
    },
    {
      label: "Copy phones",
      icon: Phone,
      more: true,
      show: (rows) => rows.some((u) => u.phone),
      run: (rows) => copyText(rows.map((u) => u.phone).filter(Boolean).join(", "), plural(rows.filter((u) => u.phone).length, "phone number")),
    },
    {
      label: "Export CSV",
      icon: Download,
      more: true,
      run: (rows) => {
        downloadCsv(`audience-${today()}.csv`, rowsToCsv(rows, [...USER_CSV, ["address", (u: AdminUser) => addresses.get(u.id) ?? null]]));
        return `Exported ${plural(rows.length, "person", "people")} to CSV.`;
      },
    },
  ];

  return (
    <CollectionView<AdminUser>
      items={users}
      loading={loading}
      onRetry={onRetry}
      getId={(u) => u.id}
      title={nameOf}
      subtitle={(u) => [u.email, u.phone, u.company].filter(Boolean).join(" · ")}
      media={(u) => <Avatar text={nameOf(u)} />}
      badge={(u) => (
        <>
          <Badge variant="outline">{human(u.role)}</Badge>
          <ReachBadge reach={reachOf(u)} />
        </>
      )}
      meta={(u) => <span className="whitespace-nowrap">Joined {fmtDate(u.created_at)}</span>}
      columns={columns}
      defaultSort={{ id: "created", dir: "desc" }}
      searchText={(u) => [u.full_name, u.email, u.phone, u.company, u.role, u.status, addresses.get(u.id)].filter(Boolean).join(" ")}
      filters={filters}
      stats={stats}
      boards={boards}
      dates={[
        { id: "created", label: "Joined", get: (u) => u.created_at },
        { id: "login", label: "Last login", get: (u) => u.last_login_at ?? null },
      ]}
      map={{ getLocation: (u) => (addresses.get(u.id) ? { address: addresses.get(u.id) } : null) }}
      actions={actions}
      preview={(u) => (
        <DetailList
          rows={[
            ["Name", u.full_name],
            ["Email", u.email ? <a key="e" href={`mailto:${u.email}`} className="text-primary hover:underline">{u.email}</a> : null],
            ["Phone", u.phone ? <a key="p" href={`tel:${u.phone}`} className="text-primary hover:underline">{u.phone}</a> : null],
            ["Company", u.company],
            ["Role", human(u.role)],
            ["Status", human(u.status)],
            ["Reachable by", REACH_LABEL[reachOf(u)]],
            ["Address", addresses.get(u.id) ?? null],
            ["Joined", fmtDateTime(u.created_at)],
            ["Last login", u.last_login_at ? fmtDateTime(u.last_login_at) : null],
          ]}
        />
      )}
      previewActions={(u, close) => (
        <Button size="sm" disabled={!u.email && !u.phone} onClick={() => { close(); onCampaign([u]); }}>
          <Send className="h-4 w-4" /> Message
        </Button>
      )}
      storageKey="admin-marketing-audience"
      urlPrefix="aud_"
      defaultView="table"
      views={["list", "table", "cards", "board", "calendar", "map"]}
      noun={["person", "people"]}
      empty={<span className="flex flex-col items-center gap-2"><Users className="h-6 w-6" />No accounts to reach yet.</span>}
    />
  );
}

// ─── Campaigns (sent) ────────────────────────────────────────────────────────

type SentRow = { id: string; user_id: string | null; subject: string | null; body: string | null; channel: string; sent_at: string | null; created_at: string | null };

export type Campaign = {
  id: string;
  subject: string | null;
  body: string;
  /** "email", "sms", "email_sms", "dashboard", "internal". */
  channel: string;
  sentAt: string | null;
  recipients: { userId: string | null; channel: string }[];
};

const CHANNELS = ["email_sms", "email", "sms", "dashboard", "internal"];
const channelLabel = (value: string) => (value === "email_sms" ? "Email + SMS" : human(value));

function ChannelBadge({ channel }: { channel: string }) {
  const tone =
    channel === "sms" ? "bg-primary/15 text-foreground" : channel === "email" ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : channel === "email_sms" ? "bg-blue-500/10 text-blue-700 dark:text-blue-300" : "bg-secondary text-secondary-foreground";
  return <Badge className={cn("whitespace-nowrap", tone)}>{channelLabel(channel)}</Badge>;
}

/** One send = same subject, body and send time (an Email + SMS send writes one row per channel). */
function groupSends(rows: SentRow[]): Campaign[] {
  const map = new Map<string, Campaign & { channels: Set<string> }>();
  for (const row of rows) {
    const when = row.sent_at ?? row.created_at;
    const key = `${row.subject ?? ""}\u0000${row.body ?? ""}\u0000${when ?? ""}`;
    let entry = map.get(key);
    if (!entry) {
      entry = { id: row.id, subject: row.subject, body: row.body ?? "", channel: row.channel, sentAt: when, recipients: [], channels: new Set() };
      map.set(key, entry);
    }
    entry.channels.add(row.channel);
    entry.recipients.push({ userId: row.user_id, channel: row.channel });
  }
  return [...map.values()].map(({ channels, ...c }) => ({
    ...c,
    channel: channels.has("email") && channels.has("sms") ? "email_sms" : [...channels][0] ?? c.channel,
  }));
}

export function useSentCampaigns() {
  return useCollectionData<Campaign>(async () => {
    const db = getSupabaseBrowserClient();
    if (!db) return [];
    const { data, error } = await db
      .from("messages")
      .select("id, user_id, subject, body, channel, sent_at, created_at")
      .eq("direction", "outbound")
      .order("created_at", { ascending: false })
      .limit(2000);
    if (error) throw error;
    return groupSends((data ?? []) as SentRow[]);
  });
}

export function CampaignsCollection({
  data,
  users,
  onResend,
}: {
  data: ReturnType<typeof useSentCampaigns>;
  users: AdminUser[];
  /** Opens the campaign sheet with this copy. */
  onResend: (campaign: Campaign) => void;
}) {
  const userById = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);
  const monthAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const who = (id: string | null) => (id ? userById.get(id) : undefined);
  const channels = useMemo(() => {
    const seen = new Set(data.items.map((c) => c.channel));
    return [...CHANNELS.filter((c) => seen.has(c)), ...[...seen].filter((c) => !CHANNELS.includes(c))];
  }, [data.items]);

  const columns: CollectionColumn<Campaign>[] = [
    {
      id: "subject",
      label: "Campaign",
      sort: (c) => (c.subject ?? c.body).toLowerCase(),
      className: "min-w-[16rem]",
      cell: (c) => (
        <div className="min-w-0">
          <p className="truncate font-medium">{c.subject || "No subject"}</p>
          <p className="line-clamp-1 text-[11px] text-muted-foreground">{c.body}</p>
        </div>
      ),
    },
    { id: "channel", label: "Channel", sort: (c) => channelLabel(c.channel), cell: (c) => <ChannelBadge channel={c.channel} /> },
    { id: "recipients", label: "Recipients", sort: (c) => c.recipients.length, className: "text-right tabular-nums", cell: (c) => c.recipients.length },
    { id: "sent", label: "Sent", sort: (c) => c.sentAt, className: "whitespace-nowrap text-muted-foreground", cell: (c) => fmtDateTime(c.sentAt) },
  ];

  const filters: CollectionFilter<Campaign>[] = [
    ...channels.map((ch) => ({ id: `ch-${ch}`, label: channelLabel(ch), group: "Channel", test: (c: Campaign) => c.channel === ch })),
    { id: "bulk", label: "Bulk sends (2+ people)", icon: Users, test: (c) => c.recipients.length > 1 },
    { id: "single", label: "One-to-one", test: (c) => c.recipients.length <= 1 },
    { id: "month", label: "Last 30 days", test: (c) => Boolean(c.sentAt && c.sentAt >= monthAgo) },
  ];

  const stats: CollectionStat<Campaign>[] = [
    { id: "total", label: "Sends", icon: Megaphone, value: (shown) => shown.length, hint: (shown, all) => (shown.length === all.length ? "All time (last 2,000 messages)" : `Matching, of ${all.length}`) },
    { id: "bulk", label: "Bulk sends", icon: Users, filter: "bulk", value: (_s, all) => count(all, (c) => c.recipients.length > 1), hint: () => "Two or more people" },
    { id: "month", label: "Last 30 days", icon: Send, filter: "month", value: (_s, all) => count(all, (c) => Boolean(c.sentAt && c.sentAt >= monthAgo)), hint: () => "Sends this month" },
    { id: "recipients", label: "Messages sent", icon: Mail, value: (shown) => shown.reduce((sum, c) => sum + c.recipients.length, 0).toLocaleString(), hint: () => "Across the shown sends" },
  ];

  const actions: CollectionAction<Campaign>[] = [
    { label: "Send again", icon: Repeat, single: true, run: (rows) => onResend(rows[0]) },
    {
      label: "Copy recipients",
      icon: Copy,
      run: (rows) => {
        const emails = [...new Set(rows.flatMap((c) => c.recipients.map((r) => who(r.userId)?.email)).filter(Boolean))];
        return emails.length ? copyText(emails.join(", "), plural(emails.length, "email address", "email addresses")) : { text: "No email addresses on these sends.", error: true };
      },
    },
    {
      label: "Export CSV",
      icon: Download,
      run: (rows) => {
        downloadCsv(
          `campaigns-${today()}.csv`,
          rowsToCsv(rows, [
            ["sent_at", (c) => c.sentAt],
            ["channel", (c) => c.channel],
            ["subject", (c) => c.subject],
            ["recipients", (c) => c.recipients.length],
            ["recipient_emails", (c) => c.recipients.map((r) => who(r.userId)?.email).filter(Boolean)],
            ["body", (c) => c.body],
          ]),
        );
        return `Exported ${plural(rows.length, "campaign")} to CSV.`;
      },
    },
  ];

  return (
    <CollectionView<Campaign>
      {...data.collection}
      getId={(c) => c.id}
      title={(c) => c.subject || c.body.slice(0, 60) || "No subject"}
      subtitle={(c) => <span className="line-clamp-1">{c.body}</span>}
      media={(c) => <IconTile icon={c.channel === "sms" ? MessageSquare : c.channel === "email" || c.channel === "email_sms" ? Mail : Megaphone} />}
      badge={(c) => <ChannelBadge channel={c.channel} />}
      meta={(c) => (
        <span className="whitespace-nowrap">
          {plural(c.recipients.length, "recipient")} · {fmtDate(c.sentAt)}
        </span>
      )}
      columns={columns}
      defaultSort={{ id: "sent", dir: "desc" }}
      searchText={(c) => [c.subject, c.body, ...c.recipients.map((r) => { const u = who(r.userId); return u ? `${u.full_name ?? ""} ${u.email ?? ""}` : ""; })].filter(Boolean).join(" ")}
      filters={filters}
      stats={stats}
      boards={[{ id: "channel", label: "Channel", lanes: channels.map((ch) => ({ id: ch, label: <ChannelBadge channel={ch} /> })), lane: (c) => c.channel }]}
      dates={[{ id: "sent", label: "Sent", get: (c) => c.sentAt }]}
      actions={actions}
      preview={(c) => (
        <div className="space-y-4">
          <DetailList
            rows={[
              ["Subject", c.subject],
              ["Channel", <ChannelBadge key="ch" channel={c.channel} />],
              ["Sent", fmtDateTime(c.sentAt)],
              ["Recipients", String(c.recipients.length)],
            ]}
          />
          <div>
            <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Message</p>
            <div className="whitespace-pre-wrap rounded-xl border bg-background/40 p-3 text-sm leading-6">{c.body || "—"}</div>
          </div>
          <div>
            <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Sent to</p>
            <ul className="max-h-64 divide-y overflow-y-auto rounded-xl border text-sm">
              {c.recipients.map((r, index) => {
                const u = who(r.userId);
                return (
                  <li key={`${r.userId}-${r.channel}-${index}`} className="flex items-center justify-between gap-2 px-3 py-2">
                    <span className="min-w-0 truncate">{u ? nameOf(u) : "Unknown recipient"}<span className="text-muted-foreground">{u ? ` · ${r.channel === "sms" ? u.phone ?? "" : u.email ?? ""}` : ""}</span></span>
                    <ChannelBadge channel={r.channel} />
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}
      previewActions={(c, close) => (
        <Button size="sm" onClick={() => { close(); onResend(c); }}>
          <Repeat className="h-4 w-4" /> Send again
        </Button>
      )}
      storageKey="admin-marketing-campaigns"
      urlPrefix="camp_"
      defaultView="list"
      views={["list", "table", "cards", "board", "calendar"]}
      noun={["campaign", "campaigns"]}
      empty={<span className="flex flex-col items-center gap-2"><Megaphone className="h-6 w-6" />Nothing sent yet. Campaigns you send show up here.</span>}
    />
  );
}
