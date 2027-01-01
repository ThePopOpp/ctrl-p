"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Building2, CircleDot, Copy, DollarSign, Download, Mail, MapPin, PanelRightOpen, Phone, Repeat, RefreshCw, ShoppingBag, Trash2, UserRoundPlus, Users } from "lucide-react";

import { getCurrentAdminProfile, loadAdminDashboardData, removeAdminUser, updateAdminUser } from "@/lib/admin/admin-api";
import type { AdminDashboardData, AdminProfile, AdminUser } from "@/lib/admin/types";
import { ACCOUNT_ADMIN_ROLES, FINANCE_ROLES, ROLES, roleIn } from "@/lib/rbac/roles";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import {
  CollectionView,
  errorText,
  type CollectionAction,
  type CollectionBoard,
  type CollectionColumn,
  type CollectionDate,
  type CollectionFilter,
  type CollectionMessage,
  type CollectionStat,
} from "@/components/admin/collection/collection-view";
import { exportCsv, loadUserAddresses, runEach } from "@/components/admin/orders/collection-helpers";
import { AdminShell } from "@/components/admin/shell/admin-shell";

const customerStatuses = ["active", "pending", "inactive", "suspended"];
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

type CustomerRow = AdminUser & {
  orderCount: number;
  spent: number;
  /** Saved address (default shipping first) from the addresses table. */
  address: string | null;
  segment: "repeat" | "one" | "none";
};

function human(value: string | null | undefined) {
  return String(value || "unknown").replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function initials(value: string | null | undefined) {
  return String(value || "CP").split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("");
}

function formatDate(value: string | null | undefined) {
  if (!value) return "Not available";
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(new Date(value));
}

function statusTone(status: string) {
  if (status === "active") return "border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
  if (["pending", "inactive"].includes(status)) return "border-primary/20 bg-primary/15 text-lime-800 dark:text-lime-200";
  if (status === "suspended") return "border-red-500/20 bg-red-500/10 text-red-700 dark:text-red-300";
  return "border-border bg-secondary text-secondary-foreground";
}

const SEGMENTS = [
  { id: "repeat", label: "Repeat (2+ orders)" },
  { id: "one", label: "One order" },
  { id: "none", label: "No orders yet" },
] as const;

const customerName = (customer: AdminUser) => customer.full_name || customer.email || "Unnamed customer";

async function adminToken() {
  const db = getSupabaseBrowserClient();
  const session = db ? (await db.auth.getSession()).data.session : null;
  if (!session?.access_token) throw new Error("Sign in again before managing customers.");
  return session.access_token;
}

export function AdminCustomers() {
  const [authState, setAuthState] = useState<"checking" | "allowed" | "denied">("checking");
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [addresses, setAddresses] = useState<Map<string, string>>(() => new Map());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [profile, setProfile] = useState<AdminProfile | null>(null);
  const [selectedCustomer, setSelectedCustomer] = useState<AdminUser | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [message, setMessage] = useState<CollectionMessage | null>(null);
  const isAdmin = roleIn(profile?.role, ACCOUNT_ADMIN_ROLES);
  // Paid totals are money: only finance roles see them (office staff still manage the customer).
  const canSeeMoney = roleIn(profile?.role, FINANCE_ROLES);

  const refresh = useCallback(async (openCustomerId?: string) => {
    setLoading(true);
    try {
      const nextData = await loadAdminDashboardData();
      setData(nextData);
      setLoadError(null);
      if (openCustomerId) setSelectedCustomer(nextData.users.find((user) => user.id === openCustomerId) ?? null);
      setAddresses(await loadUserAddresses(nextData.users.filter((user) => user.role === ROLES.CUSTOMER).map((user) => user.id)));
    } catch (error) {
      setLoadError(errorText(error));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    async function boot() {
      const currentProfile = await getCurrentAdminProfile();
      if (!currentProfile && process.env.NEXT_PUBLIC_SUPABASE_URL) {
        setAuthState("denied");
        return;
      }
      setProfile(currentProfile);
      setAuthState("allowed");
      await refresh();
    }
    boot();
  }, [refresh]);

  const users = useMemo(() => data?.users ?? [], [data]);
  const orders = useMemo(() => data?.orders ?? [], [data]);
  const customers = useMemo(() => users.filter((user) => user.role === ROLES.CUSTOMER), [users]);

  const rows: CustomerRow[] = useMemo(
    () =>
      customers.map((customer) => {
        const linked = orders.filter((order) => order.user_id === customer.id || (customer.email && order.customer_email === customer.email));
        return {
          ...customer,
          orderCount: linked.length,
          spent: linked.filter((order) => order.payment_status === "paid").reduce((sum, order) => sum + Number(order.total || 0), 0),
          address: addresses.get(customer.id) ?? null,
          segment: linked.length >= 2 ? "repeat" : linked.length === 1 ? "one" : "none",
        };
      }),
    [customers, orders, addresses],
  );

  const patchLocal = (ids: string[], patch: Partial<AdminUser>) =>
    setData((current) => (current ? { ...current, users: current.users.map((user) => (ids.includes(user.id) ? { ...user, ...patch } : user)) } : current));

  const setStatus = async (targets: CustomerRow[], status: string) => {
    patchLocal(targets.map((customer) => customer.id), { status });
    try {
      return await runEach(targets, (customer) => updateAdminUser(customer.id, { role: ROLES.CUSTOMER, status }), { verb: `Set ${human(status).toLowerCase()} on`, noun: ["customer", "customers"], label: customerName });
    } finally {
      void refresh();
    }
  };

  const presentStatuses = [...new Set(customers.map((customer) => customer.status))];

  const columns: CollectionColumn<CustomerRow>[] = [
    {
      id: "name",
      label: "Customer",
      sort: (customer) => customerName(customer).toLowerCase(),
      className: "min-w-[14rem]",
      cell: (customer) => (
        <div className="flex items-center gap-2">
          <Avatar customer={customer} />
          <div className="min-w-0">
            <div className="truncate font-medium">{customerName(customer)}</div>
            <div className="text-xs text-muted-foreground">Created {formatDate(customer.created_at)}</div>
          </div>
        </div>
      ),
    },
    { id: "phone", label: "Phone", sort: (customer) => customer.phone, cell: (customer) => customer.phone || <span className="text-red-600 dark:text-red-300">Missing</span> },
    { id: "email", label: "Email", sort: (customer) => customer.email?.toLowerCase(), cell: (customer) => customer.email || <span className="text-red-600 dark:text-red-300">Missing</span> },
    { id: "company", label: "Company", sort: (customer) => customer.company?.toLowerCase(), cell: (customer) => customer.company || <span className="text-muted-foreground">Not set</span> },
    { id: "status", label: "Status", sort: (customer) => customerStatuses.indexOf(customer.status), cell: (customer) => <StatusBadge status={customer.status} /> },
    { id: "orders", label: "Orders", sort: (customer) => customer.orderCount, className: "text-right tabular-nums", cell: (customer) => customer.orderCount },
    ...(canSeeMoney ? [{ id: "spent", label: "Paid", sort: (customer: CustomerRow) => customer.spent, className: "text-right tabular-nums", cell: (customer: CustomerRow) => (customer.spent ? money.format(customer.spent) : <span className="text-muted-foreground">—</span>) } satisfies CollectionColumn<CustomerRow>] : []),
    { id: "address", label: "Address", sort: (customer) => customer.address, cell: (customer) => <span className="line-clamp-1 text-xs text-muted-foreground">{customer.address || "—"}</span> },
    { id: "last_login", label: "Last sign-in", sort: (customer) => customer.last_login_at, className: "whitespace-nowrap text-muted-foreground", cell: (customer) => (customer.last_login_at ? formatDate(customer.last_login_at) : "Never") },
  ];

  const filters: CollectionFilter<CustomerRow>[] = [
    ...presentStatuses.sort((a, b) => customerStatuses.indexOf(a) - customerStatuses.indexOf(b)).map((status) => ({ id: `status-${status}`, label: human(status), group: "Status", test: (customer: CustomerRow) => customer.status === status })),
    ...SEGMENTS.map((segment) => ({ id: `segment-${segment.id}`, label: segment.label, group: "Orders", test: (customer: CustomerRow) => customer.segment === segment.id })),
    { id: "no-phone", label: "Missing phone", icon: Phone, test: (customer) => !customer.phone },
    { id: "no-email", label: "Missing email", icon: Mail, test: (customer) => !customer.email },
    { id: "company", label: "Has company", icon: Building2, test: (customer) => Boolean(customer.company) },
    { id: "address", label: "Has address", icon: MapPin, test: (customer) => Boolean(customer.address) },
    { id: "recent-login", label: "Signed in last 30 days", test: (customer) => Boolean(customer.last_login_at) && Date.now() - new Date(customer.last_login_at as string).getTime() < 30 * 86400 * 1000 },
  ];

  const boards: CollectionBoard<CustomerRow>[] = [
    {
      id: "status",
      label: "Status",
      lanes: [...customerStatuses, ...presentStatuses.filter((status) => !customerStatuses.includes(status))].map((status) => ({ id: status, label: <StatusBadge status={status} />, droppable: customerStatuses.includes(status) })),
      lane: (customer) => customer.status,
      onMove: (targets, status) => setStatus(targets, status),
    },
    { id: "segment", label: "Order history", lanes: SEGMENTS.map((segment) => ({ id: segment.id, label: segment.label })), lane: (customer) => customer.segment },
  ];

  const dates: CollectionDate<CustomerRow>[] = [
    { id: "created", label: "Created", get: (customer) => customer.created_at },
    { id: "last_login", label: "Last sign-in", get: (customer) => customer.last_login_at ?? null },
  ];

  const share = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}% of ${whole}` : "None yet");
  const stats: CollectionStat<CustomerRow>[] = [
    { id: "customers", label: "Customers", icon: Users, value: (shown, all) => (shown.length === all.length ? all.length : `${shown.length} / ${all.length}`), hint: (shown) => `${shown.filter((c) => c.status === "active").length} active` },
    { id: "sms", label: "Missing phone", icon: Phone, filter: "no-phone", tone: "warn", value: (shown) => shown.filter((c) => !c.phone).length, hint: (shown) => `SMS ready: ${share(shown.filter((c) => c.phone).length, shown.length)}` },
    { id: "email", label: "Missing email", icon: Mail, filter: "no-email", tone: "warn", value: (shown) => shown.filter((c) => !c.email).length, hint: (shown) => `Email ready: ${share(shown.filter((c) => c.email).length, shown.length)}` },
    { id: "repeat", label: "Repeat customers", icon: Repeat, filter: "segment-repeat", tone: "good", value: (shown) => shown.filter((c) => c.segment === "repeat").length, hint: (shown) => `${shown.filter((c) => c.orderCount > 0).length} have orders` },
    ...(canSeeMoney
      ? [{ id: "paid", label: "Paid to date", icon: DollarSign, value: (shown: CustomerRow[]) => money.format(shown.reduce((sum, c) => sum + c.spent, 0)), hint: (shown: CustomerRow[]) => `From ${shown.filter((c) => c.spent > 0).length} paying customers` } satisfies CollectionStat<CustomerRow>]
      : []),
  ];

  const actions: CollectionAction<CustomerRow>[] = [
    { label: "Open", icon: PanelRightOpen, single: true, run: (targets) => setSelectedCustomer(targets[0]) },
    { label: "Status", icon: CircleDot, options: customerStatuses.map((status) => ({ value: status, label: `Set ${human(status).toLowerCase()}` })), pick: (targets, status) => setStatus(targets, status) },
    {
      label: "Copy emails",
      icon: Copy,
      disabled: (targets) => (targets.some((c) => c.email) ? false : "None of these have an email address."),
      run: async (targets) => {
        const emails = [...new Set(targets.map((c) => c.email).filter(Boolean))];
        await navigator.clipboard.writeText(emails.join(", "));
        return `Copied ${emails.length} email address${emails.length === 1 ? "" : "es"}.`;
      },
    },
    {
      label: "Export CSV",
      icon: Download,
      run: (targets) =>
        exportCsv(
          "customers",
          targets,
          [
            ["full_name", (c) => c.full_name],
            ["email", (c) => c.email],
            ["phone", (c) => c.phone],
            ["company", (c) => c.company],
            ["status", (c) => c.status],
            ["orders", (c) => c.orderCount],
            ...(canSeeMoney ? [["paid_total", (c: CustomerRow) => c.spent] as [string, (c: CustomerRow) => unknown]] : []),
            ["address", (c) => c.address],
            ["created_at", (c) => c.created_at],
            ["last_login_at", (c) => c.last_login_at],
          ],
          ["customer", "customers"],
        ),
    },
    {
      label: "Remove",
      icon: Trash2,
      destructive: true,
      more: true,
      // Removing an account is admin-only (/api/admin/users DELETE).
      show: () => isAdmin,
      confirm: {
        title: (targets) => `Remove ${targets.length === 1 ? customerName(targets[0]) : `${targets.length} customers`}?`,
        description: "This suspends each profile, marks it deleted and removes the login when possible. Existing orders and records stay for audit history.",
        confirmLabel: "Remove",
      },
      run: async (targets) => {
        try {
          return await runEach(targets, (customer) => removeAdminUser(customer.id), { verb: "Removed", noun: ["customer", "customers"], label: customerName });
        } finally {
          void refresh();
        }
      },
    },
  ];

  return (
    <AdminShell crumb={["Customers"]}>
      {() => (
        <>
          {authState === "checking" && <Card><CardContent className="p-5 text-sm text-muted-foreground">Checking admin access...</CardContent></Card>}
          {authState === "denied" && <Card className="border-red-500/30"><CardContent className="p-5"><div className="font-semibold text-red-600 dark:text-red-300">Admin access required</div><Button className="mt-4" asChild><a href="/login?redirect=/admin/customers">Go to login</a></Button></CardContent></Card>}
          {authState === "allowed" && <>
            <div className="mb-5 flex flex-col gap-3 md:flex-row md:items-end md:justify-between"><div><h1 className="text-[25px] font-semibold tracking-tight">Customer command center</h1><p className="mt-1 max-w-3xl text-sm leading-5 text-muted-foreground">Create and manage customer profiles with required phone numbers for SMS, payment links, shipping updates, artwork reviews, and order communication.</p></div><div className="flex gap-2"><Button variant="outline" size="icon" aria-label="Refresh customers" title="Refresh" onClick={() => void refresh()} disabled={loading}><RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} /></Button><Button onClick={() => setAddOpen(true)}><UserRoundPlus className="h-4 w-4" /> Add customer</Button></div></div>
            <CollectionView<CustomerRow>
              items={rows}
              getId={(customer) => customer.id}
              title={customerName}
              subtitle={(customer) => [customer.email, customer.phone, customer.company].filter(Boolean).join(" · ") || "No contact details"}
              media={(customer) => <Avatar customer={customer} />}
              badge={(customer) => <StatusBadge status={customer.status} />}
              meta={(customer) => (
                <span className="flex items-center gap-1">
                  <ShoppingBag className="h-3 w-3" /> {customer.orderCount} order{customer.orderCount === 1 ? "" : "s"}
                </span>
              )}
              columns={columns}
              sorts={[{ id: "created", label: "Created", get: (customer) => customer.created_at }]}
              defaultSort={{ id: "created", dir: "desc" }}
              searchText={(customer) => [customer.full_name, customer.email, customer.phone, customer.company, customer.status, customer.address].filter(Boolean).join(" ")}
              filters={filters}
              stats={stats}
              boards={boards}
              dates={dates}
              map={{ getLocation: (customer) => (customer.address ? { address: customer.address } : null), color: (customer) => (customer.status === "active" ? undefined : "#64748b") }}
              actions={actions}
              onOpen={(customer) => setSelectedCustomer(customer)}
              storageKey="admin-customers"
              defaultView="table"
              noun={["customer", "customers"]}
              empty="No customers yet. Add one to get started."
              loading={loading}
              error={loadError}
              onRetry={() => void refresh()}
              message={message}
            />
          </>}

        <CustomerSheet customer={selectedCustomer} open={Boolean(selectedCustomer)} onOpenChange={(open) => !open && setSelectedCustomer(null)} onRefresh={refresh} orders={orders} canEditEmail={isAdmin} showMoney={canSeeMoney} />
        <AddCustomerSheet open={addOpen} onOpenChange={setAddOpen} onCreated={async () => { await refresh(); setMessage({ text: "Customer saved." }); }} profile={profile} />
        </>
      )}
    </AdminShell>
  );
}

function Avatar({ customer }: { customer: AdminUser }) {
  return <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-secondary text-[11px] font-semibold">{initials(customer.full_name || customer.email)}</div>;
}

function StatusBadge({ status }: { status: string }) {
  return <Badge className={cn("border", statusTone(status))}>{human(status)}</Badge>;
}

function CustomerSheet({ customer, open, onOpenChange, onRefresh, orders, canEditEmail, showMoney }: { customer: AdminUser | null; open: boolean; onOpenChange: (open: boolean) => void; onRefresh: (openCustomerId?: string) => Promise<void>; orders: AdminDashboardData["orders"]; canEditEmail: boolean; showMoney: boolean }) {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [company, setCompany] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!customer) return;
    setFullName(customer.full_name || "");
    setEmail(customer.email || "");
    setPhone(customer.phone || "");
    setCompany(customer.company || "");
    setMessage("");
  }, [customer]);

  if (!customer) return <Sheet open={open} onOpenChange={onOpenChange}><SheetContent /></Sheet>;

  const customerOrders = orders.filter((order) => order.user_id === customer.id || order.customer_email === customer.email);
  const canSave = fullName.trim().length >= 2 && email.trim().includes("@") && phone.trim().length >= 7 && !saving;

  async function save() {
    const activeCustomer = customer;
    if (!activeCustomer) return;
    setSaving(true);
    setMessage("Saving customer...");
    try {
      await updateAdminUser(activeCustomer.id, { role: ROLES.CUSTOMER, status: activeCustomer.status, full_name: fullName, email, phone, company });
      setMessage("Customer saved.");
      await onRefresh(activeCustomer.id);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save customer.");
    } finally {
      setSaving(false);
    }
  }

  return <Sheet open={open} onOpenChange={onOpenChange}><SheetContent className="overflow-y-auto sm:max-w-[60rem]"><SheetHeader><SheetTitle>{customer.full_name || customer.email || "Customer"}</SheetTitle><SheetDescription>Customer contact profile and connected orders.</SheetDescription></SheetHeader><div className="mt-6 space-y-5"><div className="grid gap-3 sm:grid-cols-2"><div><div className="mb-1.5 text-xs font-medium text-muted-foreground">Full name</div><Input value={fullName} onChange={(event) => setFullName(event.target.value)} /></div><div><div className="mb-1.5 text-xs font-medium text-muted-foreground">Email</div><Input type="email" value={email} onChange={(event) => setEmail(event.target.value)} disabled={!canEditEmail} title={canEditEmail ? undefined : "The sign-in email can only be changed by an admin."} />{!canEditEmail && <div className="mt-1 text-[11px] text-muted-foreground">Sign-in email: only an admin can change it.</div>}</div><div><div className="mb-1.5 text-xs font-medium text-muted-foreground">Phone number</div><Input type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} /></div><div><div className="mb-1.5 text-xs font-medium text-muted-foreground">Company</div><Input value={company} onChange={(event) => setCompany(event.target.value)} /></div></div><div className="rounded-lg border bg-secondary/30 p-3 text-sm text-muted-foreground"><Phone className="mr-2 inline h-4 w-4" />This phone number powers SMS campaigns, payment links, proof notifications, order updates, and shipping tracking.</div>{message && <div className="rounded-lg border bg-background/35 p-3 text-sm text-muted-foreground">{message}</div>}<Button className="w-full" disabled={!canSave} onClick={save}>{saving ? "Saving..." : "Save customer"}</Button><Card><CardHeader className="pb-3"><CardTitle className="text-base">Connected orders</CardTitle><CardDescription>{customerOrders.length} orders linked by customer id or email.</CardDescription></CardHeader><CardContent className="space-y-2">{customerOrders.slice(0, 8).map((order) => <div key={order.id} className="flex items-center justify-between rounded-lg border bg-background/35 p-3 text-sm"><div><div className="font-medium">{order.order_number || order.id.slice(0, 8)}</div><div className="text-xs text-muted-foreground">{human(order.status)} - {human(order.payment_status)}</div></div>{showMoney && <Badge variant="outline">{order.total ? `$${Number(order.total).toFixed(2)}` : "$0.00"}</Badge>}</div>)}{!customerOrders.length && <div className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">No orders connected yet.</div>}</CardContent></Card></div></SheetContent></Sheet>;
}

function AddCustomerSheet({ open, onOpenChange, onCreated, profile }: { open: boolean; onOpenChange: (open: boolean) => void; onCreated: () => Promise<void>; profile: AdminProfile | null }) {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [company, setCompany] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const canSubmit = fullName.trim().length >= 2 && email.trim().includes("@") && phone.trim().length >= 7 && !saving;

  async function createCustomer(sendInvite: boolean) {
    setSaving(true);
    setMessage(sendInvite ? "Creating customer and sending invite..." : "Creating customer...");
    try {
      if (!profile) throw new Error("Admin session is required.");
      const token = await adminToken();
      const response = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify({ full_name: fullName, email, phone, company, role: ROLES.CUSTOMER, status: "active", send_invite: sendInvite }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "Could not create customer.");
      setFullName("");
      setEmail("");
      setPhone("");
      setCompany("");
      setMessage(sendInvite ? "Customer invite sent." : "Customer created.");
      await onCreated();
      onOpenChange(false);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not create customer.");
    } finally {
      setSaving(false);
    }
  }

  return <Sheet open={open} onOpenChange={onOpenChange}><SheetContent className="overflow-y-auto sm:max-w-[60rem]"><SheetHeader><SheetTitle>Add customer</SheetTitle><SheetDescription>Create a customer profile with required phone and email communication fields.</SheetDescription></SheetHeader><div className="mt-6 space-y-4"><div className="grid gap-3 sm:grid-cols-2"><div><div className="mb-1.5 text-xs font-medium text-muted-foreground">Full name</div><Input value={fullName} onChange={(event) => setFullName(event.target.value)} placeholder="Jane Customer" /></div><div><div className="mb-1.5 text-xs font-medium text-muted-foreground">Email</div><Input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="jane@example.com" /></div><div><div className="mb-1.5 text-xs font-medium text-muted-foreground">Phone number</div><Input type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="+14805550123" /></div><div><div className="mb-1.5 text-xs font-medium text-muted-foreground">Company</div><Input value={company} onChange={(event) => setCompany(event.target.value)} placeholder="Company or organization" /></div></div><div className="rounded-lg border bg-secondary/30 p-3 text-sm text-muted-foreground"><Mail className="mr-2 inline h-4 w-4" /><Phone className="mr-2 inline h-4 w-4" />Customer email and phone are required so Marketing, Messages, Orders, Payments, Artwork, and Shipping can all reach the same contact record.</div>{message && <div className="rounded-lg border bg-background/35 p-3 text-sm text-muted-foreground">{message}</div>}<div className="flex flex-col gap-2 sm:flex-row"><Button className="flex-1" disabled={!canSubmit} onClick={() => createCustomer(false)}>{saving ? "Creating..." : "Create customer"}</Button><Button className="flex-1" variant="outline" disabled={!canSubmit} onClick={() => createCustomer(true)}>Create and invite</Button><Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button></div></div></SheetContent></Sheet>;
}
