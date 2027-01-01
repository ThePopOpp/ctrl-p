"use client";

import { useEffect, useState, type ReactNode } from "react";
import { getCurrentAdminProfile, loadAdminDashboardData } from "@/lib/admin/admin-api";
import type { AdminDashboardData } from "@/lib/admin/types";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AdminShell } from "@/components/admin/shell/admin-shell";
import { StatCards } from "@/components/admin/shell/stat-cards";

type MessagingConfig = {
  twilio?: { configured: boolean; phoneNumber: string; webhookUrl?: string };
  smtp?: { configured: boolean; host: string; port: string; from: string };
  imap?: { configured: boolean; host: string; port: string; mailbox?: string };
};

function human(value: string | null | undefined) {
  return String(value || "unknown").replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

async function loadMessagingConfig(): Promise<MessagingConfig | null> {
  const db = getSupabaseBrowserClient();
  const session = db ? (await db.auth.getSession()).data.session : null;
  if (!session) return null;
  const response = await fetch("/api/admin/messaging/config", { headers: { authorization: `Bearer ${session.access_token}` } });
  if (!response.ok) return null;
  return response.json();
}


/**
 * Settings -> Organization: the organization form (name, contact, address,
 * time zone, brand; app/admin/settings/organization-form.tsx, passed in as
 * `form`), with integration readiness and recent audit activity beside it on
 * wide screens and account and workflow counts above. Rendered inside the tabbed settings
 * page (app/admin/settings), which supplies the admin shell.
 */
export function OrganizationSettings({ form }: { form?: ReactNode } = {}) {
  const [authState, setAuthState] = useState<"checking" | "allowed" | "denied">("checking");
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [config, setConfig] = useState<MessagingConfig | null>(null);

  useEffect(() => {
    async function boot() {
      const profile = await getCurrentAdminProfile();
      if (!profile && process.env.NEXT_PUBLIC_SUPABASE_URL) {
        setAuthState("denied");
        return;
      }
      setAuthState("allowed");
      const [nextData, nextConfig] = await Promise.all([loadAdminDashboardData(), loadMessagingConfig()]);
      setData(nextData);
      setConfig(nextConfig);
    }
    boot();
  }, []);

  const users = data?.users ?? [];
  const orders = data?.orders ?? [];
  const payments = data?.payments ?? [];
  const messages = data?.messages ?? [];
  const activity = data?.activityLogs ?? [];
  const internalCount = users.filter((user) => ["super_admin", "admin", "employee", "staff", "production_manager", "installer", "customer_support"].includes(user.role)).length;

  if (authState === "checking") return <Card><CardContent className="p-5 text-sm text-muted-foreground">Checking admin access...</CardContent></Card>;
  if (authState === "denied") return <Card className="border-red-500/30"><CardContent className="p-5"><div className="font-semibold text-red-600 dark:text-red-300">Admin access required</div><Button className="mt-4" asChild><a href="/login?redirect=/admin/settings">Go to login</a></Button></CardContent></Card>;

  return (
    <>
      <StatCards pageKey="settings" gridClassName="md:grid-cols-2 xl:grid-cols-5" items={[{ label: "Users", value: String(users.length), hint: "Accounts governed" }, { label: "Internal", value: String(internalCount), hint: "Admin console roles" }, { label: "Orders", value: String(orders.length), hint: "Workflow records" }, { label: "Payments", value: String(payments.length), hint: "Billing records" }, { label: "Messages", value: String(messages.length), hint: "Notification context" }]} />
      <div className={form ? "grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_360px]" : undefined}>
      {form}
      <section className={form ? "grid gap-4 md:grid-cols-2 xl:grid-cols-1" : "grid gap-4 xl:grid-cols-2"}><Card><CardHeader className="pb-3"><CardTitle className="text-base">Integration readiness</CardTitle><CardDescription>Details and keys in the Integrations tab.</CardDescription></CardHeader><CardContent className="space-y-2"><ReadyRow title="Twilio SMS" detail={config?.twilio?.phoneNumber || "TWILIO_* env vars"} ready={Boolean(config?.twilio?.configured)} /><ReadyRow title="SMTP email" detail={`${config?.smtp?.host || "SMTP_HOST"}:${config?.smtp?.port || "465"}`} ready={Boolean(config?.smtp?.configured)} /><ReadyRow title="IMAP inbox" detail={`${config?.imap?.host || "IMAP_HOST"} / ${config?.imap?.mailbox || "INBOX"}`} ready={Boolean(config?.imap?.configured)} /><ReadyRow title="Square payments" detail="SQUARE_* env vars configured in Coolify" ready /><ReadyRow title="UPS / USPS" detail="UPS_* and USPS_* ready for live rate wiring" ready /></CardContent></Card><Card><CardHeader className="pb-3"><CardTitle className="text-base">Recent audit activity</CardTitle><CardDescription>The full record is in the Audit log tab.</CardDescription></CardHeader><CardContent className="space-y-2">{activity.slice(0, 8).map((item) => <div key={item.id} className="rounded-lg border bg-background/35 p-3"><div className="text-sm font-medium">{human(item.action)}</div><div className="text-xs text-muted-foreground">{human(item.entity_type)} - {new Date(item.created_at).toLocaleString()}</div></div>)}{!activity.length && <div className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">No recent audit activity loaded.</div>}</CardContent></Card></section>
      </div>
    </>
  );
}

/** The pre-tabs settings page (kept for compatibility; /admin/settings now uses app/admin/settings/settings-view.tsx). */
export function AdminSettings() {
  return (
    <AdminShell crumb={["Settings"]}>
      {() => (
        <>
          <div className="mb-5"><h1 className="text-[25px] font-semibold tracking-tight">Settings</h1></div>
          <OrganizationSettings />
        </>
      )}
    </AdminShell>
  );
}


function ReadyRow({ title, detail, ready }: { title: string; detail: string; ready: boolean }) {
  return <div className="flex items-center justify-between gap-3 rounded-lg border bg-background/35 p-3"><div className="min-w-0"><div className="truncate text-sm font-medium">{title}</div><div className="truncate text-xs text-muted-foreground">{detail}</div></div><Badge className={ready ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "bg-red-500/10 text-red-700 dark:text-red-300"}>{ready ? "Ready" : "Missing"}</Badge></div>;
}
