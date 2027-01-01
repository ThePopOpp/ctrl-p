"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useEffect, useMemo, useState } from "react";
import { Archive, BookOpen, Calendar, CalendarPlus, Inbox, List, Mail, MessageSquare, Phone, Plus, RefreshCw, Search, Send, User } from "lucide-react";

import { getCurrentAdminProfile, loadAdminDashboardData, markMessageRead } from "@/lib/admin/admin-api";
import type { AdminDashboardData } from "@/lib/admin/types";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { AdminShell } from "@/components/admin/shell/admin-shell";
import { StatCards } from "@/components/admin/shell/stat-cards";
import {
  BookingTemplatesCollection,
  ContactSubmissionsCollection,
  MessagesCollection,
  useAllMessages,
  type BookingTemplate,
  type ContactSubmission,
  type DashMessage,
} from "@/components/admin/messages/messages-collections";
import { runEach } from "@/components/admin/content/collection-utils";
import { ContactSubmissionDetails, FormTypeBadge } from "@/components/admin/contact-submission-details";

// ─── Types ───────────────────────────────────────────────────────────────────

type MessagingConfig = {
  twilio?: { configured: boolean; phoneNumber: string; hasAccountSid: boolean; hasAuthToken: boolean; validateWebhook?: boolean; webhookUrl?: string };
  smtp?: { configured: boolean; host: string; port: string; secure: string; user: string; from: string; replyTo: string; hasPassword: boolean };
  imap?: { configured: boolean; host: string; port: string; secure: string; user: string; mailbox?: string; hasPassword: boolean };
  pop?: { configured: boolean; host: string; port: string; secure: string; user: string; hasPassword: boolean };
};

type ComposePrefill = {
  channel?: string;
  recipient?: string;
  subject?: string;
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

function human(value: string | null | undefined) {
  return String(value || "unknown").replace(/_/g, " ").replace(/\b\w/g, (l) => l.toUpperCase());
}

function formatDate(value: string | null | undefined) {
  if (!value) return "Not available";
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
    .format(new Date(value))
    .replace(",", "");
}

// ─── Main component ───────────────────────────────────────────────────────────

/** The Messages page as its own page (kept for direct use; /admin/messages now redirects to the Communications tab). */
export function AdminMessages() {
  return <AdminShell crumb={["Messages"]}>{() => <MessagesPanel />}</AdminShell>;
}

type MessagesPanelProps = {
  /** Inside Communications: no page heading, the search box sits on the actions row. */
  embedded?: boolean;
  /** Called after messages are marked read or new ones arrive, so a parent can refresh its unread count. */
  onUnreadChange?: () => void;
};

/** Messages, templates and contact-page submissions: the body of the Messages tab in Communications. */
export function MessagesPanel({ embedded = false, onUnreadChange }: MessagesPanelProps = {}) {
  const [authState, setAuthState] = useState<"checking" | "allowed" | "denied">("checking");
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [config, setConfig] = useState<MessagingConfig | null>(null);
  const [query, setQuery] = useState("");
  const [composeOpen, setComposeOpen] = useState(false);
  const [composePrefill, setComposePrefill] = useState<ComposePrefill | null>(null);
  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [notice, setNotice] = useState("");
  const [activeSection, setActiveSection] = useState<"inbox" | "templates" | "contact">("inbox");
  const [templates, setTemplates] = useState<BookingTemplate[]>([]);
  const [templateFormOpen, setTemplateFormOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<BookingTemplate | null>(null);
  const [templatesLoading, setTemplatesLoading] = useState(true);
  // Inbox tab: the inbox table (read and reply) or every message as a collection.
  const [inboxMode, setInboxMode] = useState<"inbox" | "all">("inbox");
  const allMessages = useAllMessages();

  // Contact Page tab state
  const [contactSubmissions, setContactSubmissions] = useState<ContactSubmission[]>([]);
  const [contactsLoading, setContactsLoading] = useState(true);
  const [contactQuery, setContactQuery] = useState("");
  const [selectedContactId, setSelectedContactId] = useState<string | null>(null);

  useEffect(() => {
    async function boot() {
      const profile = await getCurrentAdminProfile();
      if (!profile && process.env.NEXT_PUBLIC_SUPABASE_URL) {
        setAuthState("denied");
        return;
      }
      setAuthState("allowed");
      const [dashData, msgConfig, templateData, contactData] = await Promise.all([
        loadAdminDashboardData(),
        loadMessagingConfig(),
        loadBookingTemplates(),
        loadContactSubmissions(),
      ]);
      setData(dashData);
      setConfig(msgConfig);
      setTemplates(templateData);
      setContactSubmissions(contactData);
      setTemplatesLoading(false);
      setContactsLoading(false);
    }
    boot();
  }, []);

  async function refreshData() {
    const [nextData, nextConfig, nextTemplates, nextContacts] = await Promise.all([
      loadAdminDashboardData(),
      loadMessagingConfig(),
      loadBookingTemplates(),
      loadContactSubmissions(),
    ]);
    setData(nextData);
    setConfig(nextConfig);
    setTemplates(nextTemplates);
    setContactSubmissions(nextContacts);
    if (inboxMode === "all") void allMessages.reload();
    onUnreadChange?.();
  }

  async function refreshContacts() {
    setContactsLoading(true);
    try {
      setContactSubmissions(await loadContactSubmissions());
    } finally {
      setContactsLoading(false);
    }
  }

  async function refreshTemplates() {
    setTemplatesLoading(true);
    try {
      setTemplates(await loadBookingTemplates());
    } finally {
      setTemplatesLoading(false);
    }
  }

  async function deleteTemplate(id: string) {
    const token = await getAdminToken();
    const res = await fetch(`/api/admin/booking-templates?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: { authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      const payload = await res.json().catch(() => ({}));
      throw new Error(payload.error || "Could not delete template.");
    }
    setTemplates((current) => current.filter((t) => t.id !== id));
  }

  function removeTemplates(rows: BookingTemplate[]) {
    return runEach(rows, (row) => deleteTemplate(row.id), "Deleted", ["template", "templates"], (row) => row.name);
  }

  function setTemplatesActive(rows: BookingTemplate[], active: boolean) {
    return runEach(rows, async (row) => {
      const token = await getAdminToken();
      const res = await fetch("/api/admin/booking-templates", {
        method: "PATCH",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify({ id: row.id, is_active: active }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload.error || "Could not update template.");
      const saved = (payload.template ?? { ...row, is_active: active }) as BookingTemplate;
      setTemplates((current) => current.map((t) => (t.id === row.id ? saved : t)));
    }, active ? "Turned on" : "Turned off", ["template", "templates"], (row) => row.name);
  }

  function setContactStatuses(rows: ContactSubmission[], status: ContactSubmission["status"]) {
    return runEach(rows, async (row) => {
      await updateContactStatus(row.id, status);
      setContactSubmissions((prev) => prev.map((s) => (s.id === row.id ? { ...s, status } : s)));
    }, `Marked ${status}:`, ["submission", "submissions"], (row) => row.email);
  }

  function markManyRead(rows: DashMessage[]) {
    return runEach(rows, async (row) => {
      await markMessageRead(row.id, row.order_id);
      const readAt = new Date().toISOString();
      allMessages.setItems((list) => list.map((m) => (m.id === row.id ? { ...m, read_at: readAt } : m)));
      setData((current) => current ? { ...current, messages: current.messages.map((m) => (m.id === row.id ? { ...m, read_at: readAt } : m)) } : current);
    }, "Marked read:", ["message", "messages"]).finally(() => onUnreadChange?.());
  }

  function replyTo(message: DashMessage) {
    const user = users.find((u) => u.id === message.user_id);
    const channel = message.channel === "sms" ? "sms" : "email";
    const recipient = channel === "sms" ? user?.phone ?? undefined : user?.email ?? undefined;
    const subject = message.subject ? (message.subject.startsWith("Re:") ? message.subject : `Re: ${message.subject}`) : undefined;
    setComposePrefill({ channel, recipient, subject });
    setComposeOpen(true);
  }

  async function syncEmailInbox() {
    setSyncing(true);
    setNotice("");
    try {
      const token = await getAdminToken();
      const response = await fetch("/api/admin/messaging/sync-email", {
        method: "POST",
        headers: { authorization: `Bearer ${token}` },
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "Could not sync email.");
      setNotice(`Imported ${payload.imported || 0} email message${payload.imported === 1 ? "" : "s"}.`);
      await refreshData();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not sync email.");
    } finally {
      setSyncing(false);
    }
  }

  async function openMessage(message: AdminDashboardData["messages"][number]) {
    setSelectedMessageId(message.id);
    if (message.read_at) return;
    const readAt = new Date().toISOString();
    allMessages.setItems((list) => list.map((m) => (m.id === message.id ? { ...m, read_at: readAt } : m)));
    setData((current) =>
      current
        ? { ...current, messages: current.messages.map((item) => item.id === message.id ? { ...item, read_at: new Date().toISOString() } : item) }
        : current,
    );
    try {
      await markMessageRead(message.id, message.order_id);
      onUnreadChange?.();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not mark message as read.");
    }
  }

  async function openContact(submission: ContactSubmission) {
    setSelectedContactId(submission.id);
    if (submission.status !== "new") return;
    setContactSubmissions((prev) => prev.map((s) => s.id === submission.id ? { ...s, status: "read" } : s));
    updateContactStatus(submission.id, "read").catch(() => {});
  }

  async function handleContactStatusChange(id: string, status: string) {
    setContactSubmissions((prev) => prev.map((s) => s.id === id ? { ...s, status: status as ContactSubmission["status"] } : s));
    await updateContactStatus(id, status).catch(() => {});
  }

  // Derived data
  const orders = data?.orders ?? [];
  const messages = data?.messages ?? [];
  const users = data?.users ?? [];

  const visibleMessages = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return messages;
    return messages.filter((m) =>
      [m.subject, m.body, m.channel, m.direction, m.order_id].some((v) => String(v || "").toLowerCase().includes(needle)),
    );
  }, [messages, query]);

  const visibleContacts = useMemo(() => {
    const needle = contactQuery.trim().toLowerCase();
    if (!needle) return contactSubmissions;
    return contactSubmissions.filter((s) =>
      [s.first_name, s.last_name, s.email, s.phone, s.company, s.subject, s.message].some((v) =>
        String(v || "").toLowerCase().includes(needle),
      ),
    );
  }, [contactSubmissions, contactQuery]);

  const inbound = messages.filter((m) => m.direction === "inbound");
  const outbound = messages.filter((m) => m.direction === "outbound");
  const unread = messages.filter((m) => !m.read_at);
  const configuredChannels = [config?.twilio?.configured, config?.smtp?.configured, config?.imap?.configured].filter(Boolean).length;
  const selectedMessage = useMemo(
    () => messages.find((m) => m.id === selectedMessageId) ?? allMessages.items.find((m) => m.id === selectedMessageId) ?? null,
    [messages, allMessages.items, selectedMessageId],
  );
  const selectedContact = useMemo(() => contactSubmissions.find((s) => s.id === selectedContactId) ?? null, [contactSubmissions, selectedContactId]);

  const contactNew = contactSubmissions.filter((s) => s.status === "new").length;
  const contactReplied = contactSubmissions.filter((s) => s.status === "replied").length;
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const contactThisWeek = contactSubmissions.filter((s) => s.created_at >= weekAgo).length;

  return (
        <>
          {authState === "checking" && (
            <Card><CardContent className="p-5 text-sm text-muted-foreground">Checking admin access...</CardContent></Card>
          )}
          {authState === "denied" && (
            <Card className="border-red-500/30">
              <CardContent className="p-5">
                <div className="font-semibold text-red-600 dark:text-red-300">Admin access required</div>
                <p className="mt-2 text-sm text-muted-foreground">Sign in with an active staff or admin account before opening messages.</p>
                <Button className="mt-4" asChild><a href="/login?redirect=/admin/communications%3Ftab%3Dmessages">Go to login</a></Button>
              </CardContent>
            </Card>
          )}
          {authState === "allowed" && (
            <>
              {/* Page heading + actions */}
              <div className="mb-5 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
                {embedded ? (
                  <div className="relative w-full md:max-w-sm">
                    <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input
                      className="h-9 pl-9 text-sm"
                      aria-label={activeSection === "contact" ? "Search contact messages" : "Search messages"}
                      placeholder={activeSection === "contact" ? "Search contact messages..." : "Search messages, customers, orders..."}
                      value={activeSection === "contact" ? contactQuery : query}
                      onChange={(e) => (activeSection === "contact" ? setContactQuery(e.target.value) : setQuery(e.target.value))}
                    />
                  </div>
                ) : (
                  <div>
                    <h1 className="text-[25px] font-semibold tracking-tight">Messaging command center</h1>
                    <p className="mt-1 max-w-3xl text-sm leading-5 text-muted-foreground">
                      Manage customer conversations, Twilio SMS, SMTP outbound email, IMAP inbox sync, notifications, templates, and contact form messages.
                    </p>
                    <div className="relative mt-3 w-full md:max-w-sm">
                      <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                      <Input
                        className="h-9 pl-9 text-sm"
                        aria-label="Search messages"
                        placeholder="Search messages, customers, orders..."
                        value={activeSection === "contact" ? contactQuery : query}
                        onChange={(e) => (activeSection === "contact" ? setContactQuery(e.target.value) : setQuery(e.target.value))}
                      />
                    </div>
                  </div>
                )}
                <div className="flex gap-2">
                  {activeSection === "inbox" ? (
                    <>
                      <Button onClick={() => setComposeOpen(true)}><Send className="h-4 w-4" /> New message</Button>
                      <Button variant="outline" onClick={syncEmailInbox} disabled={syncing || !config?.imap?.configured}>
                        <Inbox className="h-4 w-4" /> {syncing ? "Syncing..." : "Sync email"}
                      </Button>
                    </>
                  ) : activeSection === "contact" ? (
                    <Button variant="outline" onClick={refreshContacts}>
                      <RefreshCw className="h-4 w-4" /> Refresh
                    </Button>
                  ) : (
                    <Button onClick={() => { setEditingTemplate(null); setTemplateFormOpen(true); }}>
                      <Plus className="h-4 w-4" /> New template
                    </Button>
                  )}
                </div>
              </div>

              {/* Tab nav */}
              <div className="mb-5 flex border-b border-border">
                <button
                  onClick={() => setActiveSection("inbox")}
                  className={cn(
                    "flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium -mb-px transition-colors",
                    activeSection === "inbox" ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Inbox className="h-4 w-4" /> Messages
                </button>
                <button
                  onClick={() => setActiveSection("contact")}
                  className={cn(
                    "flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium -mb-px transition-colors",
                    activeSection === "contact" ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
                  )}
                >
                  <User className="h-4 w-4" /> Contact Page
                  {contactNew > 0 && (
                    <Badge className="h-4 bg-primary/20 px-1.5 text-[10px] text-foreground">{contactNew}</Badge>
                  )}
                </button>
                <button
                  onClick={() => setActiveSection("templates")}
                  className={cn(
                    "flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium -mb-px transition-colors",
                    activeSection === "templates" ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Calendar className="h-4 w-4" /> Booking Templates
                </button>
              </div>

              {notice && (
                <div className="mb-4 rounded-lg border bg-secondary/40 px-3 py-2 text-sm text-muted-foreground">{notice}</div>
              )}

              {/* ── Inbox section ── */}
              {activeSection === "inbox" && (
                <>
                  <StatCards pageKey="messages" gridClassName="md:grid-cols-2 xl:grid-cols-5" items={[
                    { label: "Unread", value: String(unread.length), hint: "Visible unread records" },
                    { label: "Inbound", value: String(inbound.length), hint: "Customer replies" },
                    { label: "Outbound", value: String(outbound.length), hint: "Admin/system sent" },
                    { label: "Channels", value: `${configuredChannels}/3`, hint: "SMS, SMTP, IMAP ready" },
                    { label: "Contacts", value: String(users.length), hint: "Reachable accounts" }
                  ]} />

                  {/* Inbox (read and reply) or every message as a collection */}
                  <div className="mb-4 flex w-fit items-center gap-0.5 rounded-lg border bg-secondary/40 p-1">
                    {([["inbox", Inbox, "Inbox"], ["all", List, "All messages"]] as const).map(([mode, Icon, label]) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setInboxMode(mode)}
                        className={cn(
                          "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                          inboxMode === mode ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                        )}
                      >
                        <Icon className="h-3.5 w-3.5" /> {label}
                      </button>
                    ))}
                  </div>

                  {inboxMode === "all" && (
                    <section className="mb-4">
                      <MessagesCollection
                        data={allMessages}
                        users={users}
                        orders={orders}
                        onOpen={openMessage}
                        onReply={replyTo}
                        markRead={markManyRead}
                      />
                    </section>
                  )}

                  {inboxMode === "inbox" && (
                  <section className="mb-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
                    <Card className="min-w-0">
                      <CardHeader className="pb-3">
                        <CardTitle className="text-base">Inbox</CardTitle>
                        <CardDescription>Unread dashboard, email, SMS, and internal messages</CardDescription>
                      </CardHeader>
                      <CardContent className="p-0">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead className="pl-4">Message</TableHead>
                              <TableHead>Channel</TableHead>
                              <TableHead>Direction</TableHead>
                              <TableHead>Order</TableHead>
                              <TableHead className="w-[150px] min-w-[150px] whitespace-nowrap">Created</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {visibleMessages.map((message) => (
                              <TableRow
                                key={message.id}
                                className="cursor-pointer hover:bg-accent/45"
                                tabIndex={0}
                                onClick={() => openMessage(message)}
                                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openMessage(message); } }}
                              >
                                <TableCell className="pl-4">
                                  <div className="flex items-center gap-2 font-medium">
                                    {!message.read_at && <span className="h-2 w-2 rounded-full bg-primary" aria-label="Unread" />}
                                    <span>{message.subject || "Untitled message"}</span>
                                  </div>
                                  <div className="line-clamp-1 text-xs text-muted-foreground">{message.body || "No body preview"}</div>
                                </TableCell>
                                <TableCell><ChannelBadge channel={message.channel} /></TableCell>
                                <TableCell>{human(message.direction)}</TableCell>
                                <TableCell className="font-mono text-xs">{message.order_id ? message.order_id.slice(0, 8) : "None"}</TableCell>
                                <TableCell className="w-[150px] min-w-[150px] whitespace-nowrap text-sm">{formatDate(message.created_at)}</TableCell>
                              </TableRow>
                            ))}
                            {!visibleMessages.length && (
                              <TableRow><TableCell className="p-6 text-center text-muted-foreground" colSpan={5}>No messages found.</TableCell></TableRow>
                            )}
                          </TableBody>
                        </Table>
                      </CardContent>
                    </Card>

                    <div className="space-y-4">
                      <ChannelCard icon={<Phone />} title="Twilio SMS" ready={Boolean(config?.twilio?.configured)} rows={[
                        ["Phone", config?.twilio?.phoneNumber || "Not set"],
                        ["Account SID", config?.twilio?.hasAccountSid ? "Configured" : "Missing"],
                        ["Auth token", config?.twilio?.hasAuthToken ? "Configured" : "Missing"],
                        ["Webhook", config?.twilio?.webhookUrl || "Set PUBLIC_APP_URL"],
                      ]} />
                      <ChannelCard icon={<Mail />} title="SMTP email" ready={Boolean(config?.smtp?.configured)} rows={[
                        ["From", config?.smtp?.from || "Not set"],
                        ["Server", [config?.smtp?.host, config?.smtp?.port].filter(Boolean).join(":") || "Missing"],
                        ["Password", config?.smtp?.hasPassword ? "Configured" : "Missing"],
                      ]} />
                      <ChannelCard icon={<Inbox />} title="IMAP inbox" ready={Boolean(config?.imap?.configured)} rows={[
                        ["User", config?.imap?.user || "Not set"],
                        ["Server", [config?.imap?.host, config?.imap?.port].filter(Boolean).join(":") || "Missing"],
                        ["Mailbox", config?.imap?.mailbox || "INBOX"],
                        ["Password", config?.imap?.hasPassword ? "Configured" : "Missing"],
                      ]} />
                    </div>
                  </section>
                  )}

                  <section className="grid gap-4 xl:grid-cols-3">
                    <TemplateCard title="Order updates" items={["Proof ready", "Order in production", "Ready for pickup", "Order shipped"]} />
                    <TemplateCard title="Billing notices" items={["Invoice sent", "Payment reminder", "Payment received", "Refund processed"]} />
                    <TemplateCard title="Support replies" items={["Artwork issue", "Quote follow-up", "Customer question", "Internal note"]} />
                  </section>
                </>
              )}

              {/* ── Contact Page section ── */}
              {activeSection === "contact" && (
                <>
                  {/* Stats */}
                  <StatCards pageKey="messages-contact" gridClassName="md:grid-cols-2 xl:grid-cols-4" items={[
                    { label: "Total", value: String(contactSubmissions.length), hint: "All contact submissions" },
                    { label: "New", value: String(contactNew), hint: "Awaiting response" },
                    { label: "Replied", value: String(contactReplied), hint: "Marked as replied" },
                    { label: "This Week", value: String(contactThisWeek), hint: "Last 7 days" }
                  ]} />

                  <ContactSubmissionsCollection
                    items={visibleContacts}
                    loading={contactsLoading}
                    onRetry={() => void refreshContacts()}
                    onOpen={openContact}
                    onReply={(s) => {
                      setComposePrefill({ channel: "email", recipient: s.email, subject: `Re: ${s.subject || "your inquiry"}` });
                      setComposeOpen(true);
                    }}
                    setStatus={setContactStatuses}
                  />
                </>
              )}

              {/* ── Booking Templates section ── */}
              {activeSection === "templates" && (
                <>
                  <StatCards pageKey="messages-templates" className="mb-4" gridClassName="md:grid-cols-3" items={[
                    { label: "Total", value: String(templates.length), hint: "All booking templates" },
                    { label: "Email", value: String(templates.filter((t) => t.channel === "email").length), hint: "Email templates" },
                    { label: "SMS", value: String(templates.filter((t) => t.channel === "sms").length), hint: "SMS templates" }
                  ]} />

                  <BookingTemplatesCollection
                    items={templates}
                    loading={templatesLoading}
                    onRetry={() => void refreshTemplates()}
                    onEdit={(template) => { setEditingTemplate(template); setTemplateFormOpen(true); }}
                    setActive={setTemplatesActive}
                    remove={removeTemplates}
                  />
                </>
              )}
            </>
          )}

        {/* Sheets */}
        <BookingTemplateSheet
          open={templateFormOpen}
          onOpenChange={setTemplateFormOpen}
          template={editingTemplate}
          onSaved={(saved) => {
            setTemplates((current) => {
              const idx = current.findIndex((t) => t.id === saved.id);
              return idx >= 0 ? current.map((t) => t.id === saved.id ? saved : t) : [saved, ...current];
            });
            setTemplateFormOpen(false);
            setEditingTemplate(null);
          }}
        />
        <ComposeMessageSheet
          open={composeOpen}
          onOpenChange={(open) => { setComposeOpen(open); if (!open) setComposePrefill(null); }}
          orders={orders}
          users={users}
          config={config}
          prefill={composePrefill}
          onMessageSent={refreshData}
        />
        <MessageDetailSheet
          message={selectedMessage}
          open={Boolean(selectedMessage)}
          onOpenChange={(open) => { if (!open) setSelectedMessageId(null); }}
          order={orders.find((o) => o.id === selectedMessage?.order_id) ?? null}
          user={users.find((u) => u.id === selectedMessage?.user_id) ?? null}
          onCompose={() => { setSelectedMessageId(null); setComposeOpen(true); }}
        />
        <ContactSubmissionSheet
          submission={selectedContact}
          open={Boolean(selectedContact)}
          onOpenChange={(open) => { if (!open) setSelectedContactId(null); }}
          onStatusChange={handleContactStatusChange}
          onCompose={(prefill) => {
            setSelectedContactId(null);
            setComposePrefill(prefill);
            setComposeOpen(true);
          }}
        />
        </>
  );
}

// ─── Auth helpers ─────────────────────────────────────────────────────────────

async function getAdminToken() {
  const db = getSupabaseBrowserClient();
  const session = db ? (await db.auth.getSession()).data.session : null;
  const token = session?.access_token;
  if (!token) throw new Error("Sign in again before using messaging.");
  return token;
}

async function loadMessagingConfig(): Promise<MessagingConfig | null> {
  const db = getSupabaseBrowserClient();
  const session = db ? (await db.auth.getSession()).data.session : null;
  if (!session) return null;
  const response = await fetch("/api/admin/messaging/config", {
    headers: { authorization: `Bearer ${session.access_token}` },
  });
  if (!response.ok) return null;
  return response.json();
}

async function loadBookingTemplates(): Promise<BookingTemplate[]> {
  try {
    const token = await getAdminToken();
    const response = await fetch("/api/admin/booking-templates", {
      headers: { authorization: `Bearer ${token}` },
    });
    if (!response.ok) return [];
    const payload = await response.json();
    return payload.templates ?? [];
  } catch {
    return [];
  }
}

async function loadContactSubmissions(): Promise<ContactSubmission[]> {
  try {
    const token = await getAdminToken();
    const response = await fetch("/api/admin/contact-submissions", {
      headers: { authorization: `Bearer ${token}` },
    });
    if (!response.ok) return [];
    const payload = await response.json();
    return payload.submissions ?? [];
  } catch {
    return [];
  }
}

async function updateContactStatus(id: string, status: string) {
  const token = await getAdminToken();
  const response = await fetch("/api/admin/contact-submissions", {
    method: "PATCH",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ id, status }),
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload.error || "Could not update the submission.");
  }
}

// ─── Shared UI atoms ──────────────────────────────────────────────────────────

function ChannelBadge({ channel }: { channel: string }) {
  const tone =
    channel === "sms"
      ? "bg-primary/15 text-foreground"
      : channel === "email"
      ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
      : channel === "contact_form"
      ? "bg-blue-500/10 text-blue-700 dark:text-blue-300"
      : "bg-secondary text-secondary-foreground";
  return <Badge className={tone}>{channel === "contact_form" ? "Contact Form" : human(channel)}</Badge>;
}


function ChannelCard({ icon, title, ready, rows }: { icon: ReactNode; title: string; ready: boolean; rows: [string, string][] }) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="text-primary [&_svg]:h-5 [&_svg]:w-5">{icon}</div>
            <CardTitle className="text-base">{title}</CardTitle>
          </div>
          <Badge className={ready ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "bg-red-500/10 text-red-700 dark:text-red-300"}>
            {ready ? "Ready" : "Missing"}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-2">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-center justify-between rounded-lg border bg-background/35 px-3 py-2 text-sm">
            <span className="text-muted-foreground">{label}</span>
            <span className="font-medium">{value}</span>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function TemplateCard({ title, items }: { title: string; items: string[] }) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {items.map((item) => <div key={item} className="rounded-lg border bg-background/35 px-3 py-2 text-sm">{item}</div>)}
      </CardContent>
    </Card>
  );
}

function MessageMeta({ label, value, subvalue }: { label: string; value: string; subvalue?: string }) {
  return (
    <div className="rounded-lg border bg-secondary/25 px-3 py-2">
      <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="mt-1 break-words text-sm font-medium">{value}</div>
      {subvalue && <div className="mt-1 break-words text-xs text-muted-foreground">{subvalue}</div>}
    </div>
  );
}

// ─── Contact view components ──────────────────────────────────────────────────

function contactInitials(s: ContactSubmission) {
  return [s.first_name[0], s.last_name?.[0]].filter(Boolean).join("").toUpperCase();
}

function contactFullName(s: ContactSubmission) {
  return [s.first_name, s.last_name].filter(Boolean).join(" ");
}

// ─── Detail sheet for contact submissions ────────────────────────────────────

const STATUS_OPTIONS = [
  { value: "new", label: "New", color: "bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-300 dark:border-blue-700" },
  { value: "read", label: "Read", color: "bg-secondary text-secondary-foreground border-border" },
  { value: "replied", label: "Replied", color: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700" },
  { value: "archived", label: "Archived", color: "bg-orange-500/10 text-orange-700 dark:text-orange-300 border-orange-300 dark:border-orange-700" },
];

function ContactSubmissionSheet({
  submission,
  open,
  onOpenChange,
  onStatusChange,
  onCompose,
}: {
  submission: ContactSubmission | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onStatusChange: (id: string, status: string) => void;
  onCompose: (prefill: ComposePrefill) => void;
}) {
  if (!submission) return null;

  const fullName = contactFullName(submission);
  const initials = contactInitials(submission);
  const currentStatus = STATUS_OPTIONS.find((s) => s.value === submission.status) ?? STATUS_OPTIONS[0];

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="overflow-y-auto sm:max-w-[64rem]">
        <SheetHeader>
          <div className="flex items-start gap-3">
            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-primary/15 text-base font-semibold text-primary">
              {initials}
            </div>
            <div className="min-w-0 flex-1">
              <SheetTitle className="text-xl">{fullName}</SheetTitle>
              <SheetDescription className="mt-0.5">
                {submission.company ? `${submission.company} · ` : ""}{submission.email}
              </SheetDescription>
            </div>
            <div className="flex flex-col items-end gap-1.5">
              <Badge className={currentStatus.color}>{currentStatus.label}</Badge>
              {submission.form_type && submission.form_type !== "general" && <FormTypeBadge type={submission.form_type} />}
            </div>
          </div>
        </SheetHeader>

        {/* Quick actions */}
        <div className="mt-5">
          <div className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Quick actions</div>
          <div className="flex flex-wrap gap-2">
            {submission.phone && (
              <Button variant="outline" size="sm" asChild>
                <a href={`tel:${submission.phone}`}>
                  <Phone className="mr-1.5 h-3.5 w-3.5" />Call
                </a>
              </Button>
            )}
            {submission.phone && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => { onOpenChange(false); onCompose({ channel: "sms", recipient: submission.phone! }); }}
              >
                <MessageSquare className="mr-1.5 h-3.5 w-3.5" />SMS
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                onOpenChange(false);
                onCompose({
                  channel: "email",
                  recipient: submission.email,
                  subject: `Re: ${submission.subject || "your inquiry"}`,
                });
              }}
            >
              <Mail className="mr-1.5 h-3.5 w-3.5" />Email
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href={`/admin/orders?customer_email=${encodeURIComponent(submission.email)}&name=${encodeURIComponent(fullName)}`}>
                <BookOpen className="mr-1.5 h-3.5 w-3.5" />Add project
              </Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href={`/admin/bookings?email=${encodeURIComponent(submission.email)}&name=${encodeURIComponent(fullName)}`}>
                <CalendarPlus className="mr-1.5 h-3.5 w-3.5" />Book appointment
              </Link>
            </Button>
          </div>
        </div>

        {/* Contact info */}
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <MessageMeta label="Email" value={submission.email} />
          <MessageMeta label="Phone" value={submission.phone || "Not provided"} />
          <MessageMeta label="Company" value={submission.company || "Not provided"} />
          <MessageMeta label="Submitted" value={formatDate(submission.created_at)} />
        </div>

        {/* Subject */}
        {submission.subject && (
          <div className="mt-4">
            <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Subject</div>
            <div className="rounded-lg border bg-secondary/25 px-3 py-2 text-sm font-medium">{submission.subject}</div>
          </div>
        )}

        {/* Message body */}
        <div className="mt-4">
          <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Message</div>
          <div className="rounded-xl border bg-background/40 p-4 whitespace-pre-wrap break-words text-sm leading-6">
            {submission.message}
          </div>
        </div>

        <ContactSubmissionDetails submission={submission} />

        {/* Status update */}
        <div className="mt-5">
          <div className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Update status</div>
          <div className="flex flex-wrap gap-2">
            {STATUS_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                onClick={() => onStatusChange(submission.id, opt.value)}
                className={cn(
                  "rounded-md border px-3 py-1.5 text-xs font-medium transition-colors",
                  submission.status === opt.value
                    ? opt.color
                    : "border-border text-muted-foreground hover:bg-accent hover:text-accent-foreground",
                )}
              >
                {opt.value === "archived" && <Archive className="mr-1 inline h-3 w-3" />}
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-5">
          <Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

// ─── Existing detail / compose sheets ────────────────────────────────────────

function MessageDetailSheet({
  message,
  open,
  onOpenChange,
  order,
  user,
  onCompose,
}: {
  message: AdminDashboardData["messages"][number] | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: AdminDashboardData["orders"][number] | null;
  user: AdminDashboardData["users"][number] | null;
  onCompose: () => void;
}) {
  if (!message) return null;
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="overflow-y-auto sm:max-w-[60rem]">
        <SheetHeader>
          <SheetTitle>{message.subject || "Untitled message"}</SheetTitle>
          <SheetDescription>
            {human(message.direction)} {human(message.channel)} message created {formatDate(message.created_at)}
          </SheetDescription>
        </SheetHeader>
        <div className="mt-6 space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <MessageMeta label="Channel" value={human(message.channel)} />
            <MessageMeta label="Direction" value={human(message.direction)} />
            <MessageMeta label="Read" value={message.read_at ? formatDate(message.read_at) : "Unread"} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <MessageMeta
              label="Customer"
              value={user?.full_name || user?.email || order?.customer_email || "Not linked"}
              subvalue={user?.company || order?.company || user?.phone || order?.customer_phone || undefined}
            />
            <MessageMeta
              label="Order"
              value={order?.order_number ? `#${order.order_number}` : message.order_id ? message.order_id : "Not linked"}
              subvalue={order ? `${human(order.status)} / ${human(order.payment_status)}` : undefined}
            />
          </div>
          <div className="rounded-xl border bg-background/40 p-4">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Full message</div>
            <div className="whitespace-pre-wrap break-words text-sm leading-6">{message.body || "No message body was saved for this record."}</div>
          </div>
          <div className="flex gap-2">
            <Button onClick={onCompose}><Send className="h-4 w-4" /> Reply or forward</Button>
            {order && (
              <Button variant="outline" asChild><Link href="/admin/orders">Open orders</Link></Button>
            )}
            <Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function ComposeMessageSheet({
  open,
  onOpenChange,
  orders,
  users,
  config,
  prefill,
  onMessageSent,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orders: AdminDashboardData["orders"];
  users: AdminDashboardData["users"];
  config: MessagingConfig | null;
  prefill?: ComposePrefill | null;
  onMessageSent: () => Promise<void>;
}) {
  const [channel, setChannel] = useState("email");
  const [mode, setMode] = useState("single");
  const [target, setTarget] = useState("manual");
  const [role, setRole] = useState("all");
  const [recipient, setRecipient] = useState("");
  const [orderId, setOrderId] = useState("none");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState("");

  // Apply prefill when sheet opens
  useEffect(() => {
    if (open && prefill) {
      setMode("single");
      setTarget("manual");
      if (prefill.channel) setChannel(prefill.channel);
      if (prefill.recipient) setRecipient(prefill.recipient);
      if (prefill.subject) setSubject(prefill.subject);
    }
    if (!open) setStatus("");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const channelReady = channel === "sms" ? config?.twilio?.configured : channel === "email" ? config?.smtp?.configured : true;
  const roles = Array.from(new Set(users.map((u) => u.role))).sort();
  const selectedUser = users.find((u) => u.id === target);
  const resolvedRecipient =
    target === "manual"
      ? recipient
      : channel === "sms"
      ? selectedUser?.phone || ""
      : selectedUser?.email || "";

  async function sendMessage() {
    setSending(true);
    setStatus("");
    try {
      const token = await getAdminToken();
      const response = await fetch("/api/admin/messaging/send", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify({
          channel,
          mode,
          recipient: mode === "single" ? resolvedRecipient : undefined,
          userIds: mode === "bulk" && target !== "manual" && target !== "role" ? [target] : undefined,
          role: mode === "bulk" ? role : undefined,
          orderId: orderId === "none" ? null : orderId,
          subject,
          body,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "Could not send message.");
      const failedCount = Array.isArray(payload.failed) ? payload.failed.length : 0;
      setStatus(`Sent ${payload.sent || 0} message${payload.sent === 1 ? "" : "s"}${failedCount ? `, ${failedCount} failed` : ""}.`);
      await onMessageSent();
      setBody("");
      setSubject("");
      if (!failedCount) onOpenChange(false);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not send message.");
    } finally {
      setSending(false);
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="overflow-y-auto sm:max-w-[60rem]">
        <SheetHeader>
          <SheetTitle>New message</SheetTitle>
          <SheetDescription>Send email, SMS, dashboard, or internal messages to one contact or a role-based audience.</SheetDescription>
        </SheetHeader>
        <div className="mt-6 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <div className="mb-1.5 text-xs font-medium text-muted-foreground">Channel</div>
              <Select value={channel} onValueChange={setChannel}>
                <SelectTrigger><SelectValue placeholder="Channel" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="email">Email</SelectItem>
                  <SelectItem value="sms">SMS</SelectItem>
                  <SelectItem value="dashboard">Dashboard</SelectItem>
                  <SelectItem value="internal">Internal</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <div className="mb-1.5 text-xs font-medium text-muted-foreground">Mode</div>
              <Select value={mode} onValueChange={setMode}>
                <SelectTrigger><SelectValue placeholder="Mode" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="single">Individual</SelectItem>
                  <SelectItem value="bulk">Bulk</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <div className="mb-1.5 text-xs font-medium text-muted-foreground">Linked order</div>
              <Select value={orderId} onValueChange={setOrderId}>
                <SelectTrigger><SelectValue placeholder="Order" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No order</SelectItem>
                  {orders.map((o) => <SelectItem key={o.id} value={o.id}>#{o.order_number || o.id.slice(0, 8)}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            {mode === "bulk" ? (
              <div>
                <div className="mb-1.5 text-xs font-medium text-muted-foreground">Audience</div>
                <Select value={role} onValueChange={setRole}>
                  <SelectTrigger><SelectValue placeholder="Audience" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All active users</SelectItem>
                    {roles.map((r) => <SelectItem key={r} value={r}>{human(r)}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            ) : (
              <div>
                <div className="mb-1.5 text-xs font-medium text-muted-foreground">Saved contact</div>
                <Select value={target} onValueChange={setTarget}>
                  <SelectTrigger><SelectValue placeholder="Contact" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="manual">Manual recipient</SelectItem>
                    {users.map((u) => (
                      <SelectItem key={u.id} value={u.id}>
                        {u.full_name || u.email || u.phone || u.id.slice(0, 8)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
          {mode === "single" && (
            <div>
              <div className="mb-1.5 text-xs font-medium text-muted-foreground">Recipient</div>
              <Input
                value={target === "manual" ? recipient : resolvedRecipient}
                onChange={(e) => setRecipient(e.target.value)}
                disabled={target !== "manual"}
                placeholder={channel === "sms" ? "+14805551212" : "customer@example.com"}
              />
            </div>
          )}
          {mode === "bulk" && (
            <div className="rounded-lg border bg-secondary/30 p-3 text-sm text-muted-foreground">
              Bulk {human(channel)} will target active {role === "all" ? "users across every role" : human(role)} with a saved {channel === "sms" ? "phone number" : "email address"}.
            </div>
          )}
          {target !== "manual" && selectedUser && mode === "single" && (
            <div className="rounded-lg border bg-secondary/30 p-3 text-sm text-muted-foreground">
              Connected to {selectedUser.full_name || selectedUser.email || "selected user"}: {selectedUser.email || "no email"} / {selectedUser.phone || "no phone"}.
            </div>
          )}
          {channel === "sms" && (
            <div className="rounded-lg border bg-secondary/30 p-3 text-xs text-muted-foreground">
              SMS replies should point Twilio Messaging webhook to {config?.twilio?.webhookUrl || "/api/webhooks/twilio/sms"}.
            </div>
          )}
          {channel === "email" && (
            <div className="rounded-lg border bg-secondary/30 p-3 text-xs text-muted-foreground">
              Email replies are pulled from {config?.imap?.mailbox || "INBOX"} with the Sync email action.
            </div>
          )}
          <div>
            <div className="mb-1.5 text-xs font-medium text-muted-foreground">Subject</div>
            <Input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Order update" disabled={channel === "sms"} />
          </div>
          <div>
            <div className="mb-1.5 text-xs font-medium text-muted-foreground">Message</div>
            <Textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder="Write the message..." />
          </div>
          <div className="rounded-lg border bg-secondary/30 p-3 text-sm text-muted-foreground">
            {channelReady ? "This channel is configured and ready to send." : "This channel is missing environment variables."}
          </div>
          {status && <div className="rounded-lg border bg-background px-3 py-2 text-sm text-muted-foreground">{status}</div>}
          <div className="flex gap-2">
            <Button className="flex-1" onClick={sendMessage} disabled={sending || !channelReady || !body.trim()}>
              {sending ? "Sending..." : mode === "bulk" ? "Send bulk message" : "Send message"}
            </Button>
            <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

// ─── Booking template sheet ───────────────────────────────────────────────────

const NOTIFICATION_TYPES = [
  { value: "booking_confirmation", label: "Booking Confirmation" },
  { value: "appointment_reminder", label: "Appointment Reminder" },
  { value: "appointment_rescheduled", label: "Appointment Rescheduled" },
  { value: "appointment_cancelled", label: "Appointment Cancelled" },
  { value: "appointment_follow_up", label: "Follow-up" },
  { value: "custom", label: "Custom" },
];

function BookingTemplateSheet({
  open,
  onOpenChange,
  template,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  template: BookingTemplate | null;
  onSaved: (template: BookingTemplate) => void;
}) {
  const isEdit = Boolean(template);
  const [name, setName] = useState("");
  const [channel, setChannel] = useState<"email" | "sms">("email");
  const [notificationType, setNotificationType] = useState("booking_confirmation");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("");

  useEffect(() => {
    if (template) {
      setName(template.name);
      setChannel(template.channel);
      setNotificationType(template.notification_type);
      setSubject(template.subject || "");
      setBody(template.body);
      setIsActive(template.is_active);
    } else {
      setName(""); setChannel("email"); setNotificationType("booking_confirmation"); setSubject(""); setBody(""); setIsActive(true);
    }
    setStatus("");
  }, [template, open]);

  async function save() {
    setSaving(true);
    setStatus("");
    try {
      const token = await getAdminToken();
      const method = isEdit ? "PATCH" : "POST";
      const payload = {
        ...(isEdit ? { id: template!.id } : {}),
        name, channel, notification_type: notificationType,
        subject: channel === "email" ? subject : undefined,
        body, is_active: isActive,
      };
      const response = await fetch("/api/admin/booking-templates", {
        method,
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Could not save template.");
      onSaved(result.template);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not save template.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="overflow-y-auto sm:max-w-[56rem]">
        <SheetHeader>
          <SheetTitle>{isEdit ? "Edit template" : "New booking template"}</SheetTitle>
          <SheetDescription>
            {isEdit ? "Update the content and settings for this template." : "Create an email or SMS template for booking notifications."}
          </SheetDescription>
        </SheetHeader>
        <div className="mt-6 space-y-5">
          <div>
            <div className="mb-1.5 text-xs font-medium text-muted-foreground">Template name</div>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Booking Confirmation Email" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <div className="mb-1.5 text-xs font-medium text-muted-foreground">Channel</div>
              <Select value={channel} onValueChange={(v) => setChannel(v as "email" | "sms")}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="email">Email</SelectItem>
                  <SelectItem value="sms">SMS</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <div className="mb-1.5 text-xs font-medium text-muted-foreground">Notification type</div>
              <Select value={notificationType} onValueChange={setNotificationType}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {NOTIFICATION_TYPES.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          {channel === "email" && (
            <div>
              <div className="mb-1.5 text-xs font-medium text-muted-foreground">Subject line</div>
              <Input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Your appointment is confirmed" />
            </div>
          )}
          <div>
            <div className="mb-1.5 text-xs font-medium text-muted-foreground">
              {channel === "email" ? "Email body" : "SMS message"}
            </div>
            <Textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="min-h-[180px]"
              placeholder={channel === "sms"
                ? "ControlP.io: Your {{typeName}} is confirmed for {{date}} at {{time}}. Reply STOP to opt out."
                : "Hi {{firstName}},\n\nYour {{typeName}} appointment is confirmed for {{date}} at {{time}}.\n\nSee you soon!"}
            />
            <p className="mt-1.5 text-[11px] text-muted-foreground">
              Available: {"{{firstName}}"}, {"{{lastName}}"}, {"{{typeName}}"}, {"{{date}}"}, {"{{time}}"}, {"{{location}}"}
            </p>
          </div>
          <div className="flex items-center gap-3 rounded-lg border bg-secondary/30 px-4 py-3">
            <input id="template-active" type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} className="h-4 w-4 accent-primary" />
            <label htmlFor="template-active" className="text-sm">Active — use this template for automated notifications</label>
          </div>
          {status && <div className="rounded-lg border bg-background px-3 py-2 text-sm text-muted-foreground">{status}</div>}
          <div className="flex gap-2">
            <Button className="flex-1" onClick={save} disabled={saving || !name.trim() || !body.trim()}>
              {saving ? "Saving..." : isEdit ? "Save changes" : "Create template"}
            </Button>
            <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
