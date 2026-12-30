"use client";

import { useEffect, useMemo, useState } from "react";
import { Megaphone, Send, Users, X } from "lucide-react";

import { getCurrentAdminProfile, loadAdminDashboardData } from "@/lib/admin/admin-api";
import type { AdminDashboardData } from "@/lib/admin/types";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { AdminShell } from "@/components/admin/shell/admin-shell";
import { StatCards } from "@/components/admin/shell/stat-cards";
import { AudienceCollection, CampaignsCollection, useSentCampaigns, type Campaign } from "@/components/admin/marketing/marketing-collections";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

function human(value: string | null | undefined) {
  return String(value || "unknown").replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function channelLabel(value: string) {
  if (value === "email_sms") return "Email + SMS";
  return human(value);
}

function numberValue(value: number | string | null | undefined) {
  return Number(value || 0);
}

async function adminToken() {
  const db = getSupabaseBrowserClient();
  const session = db ? (await db.auth.getSession()).data.session : null;
  if (!session?.access_token) throw new Error("Sign in again before sending a campaign.");
  return session.access_token;
}

export function AdminMarketing() {
  const [authState, setAuthState] = useState<"checking" | "allowed" | "denied">("checking");
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [campaignOpen, setCampaignOpen] = useState(false);
  // Set when the sheet is opened from the audience list (these people) or a past send (its copy).
  const [presetUsers, setPresetUsers] = useState<AdminDashboardData["users"] | null>(null);
  const [presetCopy, setPresetCopy] = useState<Campaign | null>(null);
  const [loadingData, setLoadingData] = useState(true);
  const sent = useSentCampaigns();

  useEffect(() => {
    async function boot() {
      const profile = await getCurrentAdminProfile();
      if (!profile && process.env.NEXT_PUBLIC_SUPABASE_URL) {
        setAuthState("denied");
        return;
      }
      setAuthState("allowed");
      setData(await loadAdminDashboardData());
      setLoadingData(false);
    }
    boot();
  }, []);

  async function refresh() {
    setLoadingData(true);
    try {
      setData(await loadAdminDashboardData());
    } finally {
      setLoadingData(false);
    }
    await sent.reload();
  }

  function openCampaign(options: { users?: AdminDashboardData["users"]; copy?: Campaign } = {}) {
    setPresetUsers(options.users ?? null);
    setPresetCopy(options.copy ?? null);
    setCampaignOpen(true);
  }

  const users = data?.users ?? [];
  const orders = data?.orders ?? [];
  const payments = data?.payments ?? [];
  const messages = data?.messages ?? [];
  const products = data?.products ?? [];
  const customers = users.filter((user) => user.role === "customer");
  const referrals = users.filter((user) => user.role === "referral");
  const resellers = users.filter((user) => user.role === "reseller");
  const paidRevenue = payments.filter((payment) => payment.status === "paid").reduce((sum, payment) => sum + numberValue(payment.amount), 0);
  const productSegments = useMemo(() => Array.from(new Set(products.map((product) => product.category).filter(Boolean))).slice(0, 8), [products]);

  return (
    <AdminShell crumb={["Marketing"]}>
      {() => (
        <>
          {authState === "checking" && <Card><CardContent className="p-5 text-sm text-muted-foreground">Checking admin access...</CardContent></Card>}
          {authState === "denied" && <Card className="border-red-500/30"><CardContent className="p-5"><div className="font-semibold text-red-600 dark:text-red-300">Admin access required</div><Button className="mt-4" asChild><a href="/login?redirect=/admin/marketing">Go to login</a></Button></CardContent></Card>}
          {authState === "allowed" && <>
            <div className="mb-5 flex flex-col gap-3 md:flex-row md:items-end md:justify-between"><div><h1 className="text-[25px] font-semibold tracking-tight">Marketing command center</h1><p className="mt-1 max-w-3xl text-sm leading-5 text-muted-foreground">Manage campaigns, customer segments, referral/reseller outreach, promotions, and outbound email/SMS/dashboard messaging.</p></div><Button onClick={() => openCampaign()}><Megaphone className="h-4 w-4" /> New campaign</Button></div>
            <StatCards pageKey="marketing" gridClassName="md:grid-cols-2 xl:grid-cols-5" items={[{ label: "Customers", value: String(customers.length), hint: "Campaign audience" }, { label: "Referrals", value: String(referrals.length), hint: "Referral partners" }, { label: "Resellers", value: String(resellers.length), hint: "Reseller channel" }, { label: "Messages", value: String(messages.length), hint: "Campaign + support history" }, { label: "Revenue", value: money.format(paidRevenue), hint: "Paid attribution input" }]} />
            <section className="mb-6"><Card><CardHeader className="pb-3"><CardTitle className="text-base">Segments</CardTitle><CardDescription>Fast audience views for the next campaign.</CardDescription></CardHeader><CardContent className="grid gap-3 md:grid-cols-2 xl:grid-cols-4"><Segment title="All customers" count={customers.length} detail="Customer role accounts" /><Segment title="Payment pending" count={orders.filter((order) => ["unpaid", "pending", "partially_paid"].includes(order.payment_status)).length} detail="Billing follow-up" /><Segment title="Proof pending" count={orders.filter((order) => ["file_review", "proofing"].includes(order.status)).length} detail="Approval reminders" /><Segment title="Recent buyers" count={orders.length} detail="Order-linked audience" />{productSegments.map((segment) => <Segment key={segment} title={segment} count={orders.filter((order) => orderItemsForOrder(data, order.id).some((item) => item.products?.category === segment)).length} detail="Product category buyers" />)}</CardContent></Card></section>
            <section className="mb-6">
              <div className="mb-3"><h2 className="text-base font-semibold">Audience</h2><p className="text-sm text-muted-foreground">Everyone you can reach. Tick people and choose Send campaign to message just them.</p></div>
              <AudienceCollection users={users} loading={loadingData && !data} onRetry={() => void refresh()} onCampaign={(people) => openCampaign({ users: people })} />
            </section>
            <section>
              <div className="mb-3"><h2 className="text-base font-semibold">Sent campaigns</h2><p className="text-sm text-muted-foreground">Every outbound send, grouped by send: open one to see who got it, or send it again.</p></div>
              <CampaignsCollection data={sent} users={users} onResend={(copy) => openCampaign({ copy })} />
            </section>
          </>}
        <CampaignSheet open={campaignOpen} onOpenChange={(open) => { setCampaignOpen(open); if (!open) { setPresetUsers(null); setPresetCopy(null); } }} users={users} presetUsers={presetUsers} presetCopy={presetCopy} onClearPreset={() => setPresetUsers(null)} onSent={refresh} />
        </>
      )}
    </AdminShell>
  );
}

function orderItemsForOrder(data: AdminDashboardData | null, orderId: string) {
  return (data?.orderItems ?? []).filter((item) => item.order_id === orderId);
}

function CampaignSheet({ open, onOpenChange, users, presetUsers, presetCopy, onClearPreset, onSent }: { open: boolean; onOpenChange: (open: boolean) => void; users: AdminDashboardData["users"]; presetUsers?: AdminDashboardData["users"] | null; presetCopy?: Campaign | null; onClearPreset?: () => void; onSent: () => Promise<void> }) {
  const [channel, setChannel] = useState("email_sms");
  const [role, setRole] = useState("all");
  const [subject, setSubject] = useState("ControlP.io update");
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState("");
  const roles = Array.from(new Set(users.map((user) => user.role))).sort();
  // Picked people are sent to as chosen; a role audience is its active accounts.
  const audienceUsers = useMemo(() => presetUsers?.length ? presetUsers : (role === "all" ? users : users.filter((user) => user.role === role)).filter((user) => user.status === "active"), [role, users, presetUsers]);
  const emailReachable = audienceUsers.filter((user) => user.email);
  const smsReachable = audienceUsers.filter((user) => user.phone);
  const combinedReachable = audienceUsers.filter((user) => user.email || user.phone);
  const reachableCount = channel === "sms" ? smsReachable.length : channel === "email" ? emailReachable.length : channel === "email_sms" ? combinedReachable.length : audienceUsers.length;
  const canSend = body.trim().length > 0 && reachableCount > 0 && !sending;

  useEffect(() => {
    setMessage("");
  }, [channel, role]);

  // "Send again": start from the earlier send's copy.
  useEffect(() => {
    if (!open || !presetCopy) return;
    setChannel(["email", "sms", "email_sms", "dashboard", "internal"].includes(presetCopy.channel) ? presetCopy.channel : "email_sms");
    setSubject(presetCopy.subject ?? "");
    setBody(presetCopy.body);
  }, [open, presetCopy]);

  async function send() {
    setSending(true);
    setMessage("Sending campaign...");
    try {
      const token = await adminToken();
      const targetUsers = channel === "sms" ? smsReachable : channel === "email" ? emailReachable : channel === "email_sms" ? combinedReachable : audienceUsers;
      const response = await fetch("/api/admin/messaging/send", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify({ channel, mode: "bulk", role: presetUsers?.length ? "all" : role, userIds: targetUsers.map((user) => user.id), subject, body }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "Could not send campaign.");
      setMessage(`Sent ${payload.sent || 0} message${payload.sent === 1 ? "" : "s"}.`);
      await onSent();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not send campaign.");
    } finally {
      setSending(false);
    }
  }

  return <Sheet open={open} onOpenChange={onOpenChange}><SheetContent className="overflow-y-auto sm:max-w-[60rem]"><SheetHeader><SheetTitle>New campaign</SheetTitle><SheetDescription>Send a bulk email, SMS, dashboard, or internal campaign to a role-based audience.</SheetDescription></SheetHeader><div className="mt-6 space-y-4"><div className="grid gap-3 sm:grid-cols-2"><FieldSelect label="Channel" value={channel} onChange={setChannel} items={["email_sms", "email", "sms", "dashboard", "internal"].map((item) => ({ value: item, label: channelLabel(item) }))} />{presetUsers?.length ? <div><div className="mb-1.5 text-xs font-medium text-muted-foreground">Audience</div><div className="flex h-10 items-center justify-between gap-2 rounded-md border bg-secondary/30 px-3 text-sm"><span className="truncate">{presetUsers.length === 1 ? presetUsers[0].full_name || presetUsers[0].email || "1 person" : `${presetUsers.length} people picked`}</span>{onClearPreset && <button type="button" onClick={onClearPreset} className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground hover:text-foreground"><X className="h-3 w-3" />Use a role instead</button>}</div></div> : <FieldSelect label="Audience" value={role} onChange={setRole} items={[{ value: "all", label: "All active users" }, ...roles.map((item) => ({ value: item, label: human(item) }))]} />}</div><div><div className="mb-1.5 text-xs font-medium text-muted-foreground">Subject</div><Input value={subject} onChange={(event) => setSubject(event.target.value)} disabled={channel === "sms"} /></div><div><div className="mb-1.5 text-xs font-medium text-muted-foreground">Message</div><Textarea value={body} onChange={(event) => setBody(event.target.value)} placeholder="Campaign copy, offer details, reminder, or announcement..." /></div><div className="rounded-lg border bg-secondary/30 p-3 text-sm text-muted-foreground"><Users className="mr-2 inline h-4 w-4" />Audience preview: {reachableCount}/{audienceUsers.length} reachable by {channelLabel(channel)}. {channel === "sms" ? "SMS uses phone numbers saved on any user or customer." : channel === "email" ? "Email uses addresses saved on any user or customer." : channel === "email_sms" ? `${emailReachable.length} email-ready and ${smsReachable.length} SMS-ready contacts. Users with both receive both.` : "Dashboard/internal messages use active user records."}</div>{(channel === "sms" || channel === "email_sms") && <div className={cn("rounded-lg border p-3 text-sm", smsReachable.length ? "bg-background/35 text-muted-foreground" : "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300")}><div className="font-medium">{smsReachable.length ? "SMS recipients ready" : "No SMS recipients for this audience"}</div><div className="mt-1 text-xs">{smsReachable.length ? smsReachable.slice(0, 6).map((user) => `${user.full_name || user.email || "Unnamed"} ${user.phone}`).join(" | ") : "Add phone numbers from Users or Customers before sending SMS."}</div></div>}{(channel === "email" || channel === "email_sms") && <div className={cn("rounded-lg border p-3 text-sm", emailReachable.length ? "bg-background/35 text-muted-foreground" : "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300")}><div className="font-medium">{emailReachable.length ? "Email recipients ready" : "No email recipients for this audience"}</div><div className="mt-1 text-xs">{emailReachable.length ? emailReachable.slice(0, 6).map((user) => `${user.full_name || user.email || "Unnamed"} ${user.email}`).join(" | ") : "Add email addresses from Users or Customers before sending email."}</div></div>}{message && <div className="rounded-lg border bg-background/35 p-3 text-sm text-muted-foreground">{message}</div>}<div className="flex gap-2"><Button className="flex-1" disabled={!canSend} onClick={send}><Send className="h-4 w-4" /> {sending ? "Sending..." : "Send campaign"}</Button><Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button></div></div></SheetContent></Sheet>;
}

function Segment({ title, count, detail }: { title: string; count: number; detail: string }) {
  return <div className="rounded-lg border bg-background/35 p-3"><div className="flex items-center justify-between gap-3"><div className="font-medium">{title}</div><Badge variant="outline">{count}</Badge></div><div className="mt-1 text-xs text-muted-foreground">{detail}</div></div>;
}


function FieldSelect({ label, value, onChange, items }: { label: string; value: string; onChange: (value: string) => void; items: { value: string; label: string }[] }) {
  return <div><div className="mb-1.5 text-xs font-medium text-muted-foreground">{label}</div><Select value={value} onValueChange={onChange}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{items.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectContent></Select></div>;
}
