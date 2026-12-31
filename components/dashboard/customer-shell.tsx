"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BarChart3, Bell, Box, CalendarClock, CreditCard, FileCheck2, History,
  Home, IdCard, LogOut, Menu, MessageSquare, Moon, Palette, PenTool, Search, Settings, Sun, Truck, UserCircle, X,
  type LucideIcon,
} from "lucide-react";

import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DownloadAppButton } from "@/components/pwa/download-app-button";

// ─── Shared Types ───────────────────────────────────────────────────────────

export type CustomerProfile = {
  id: string;
  email: string | null;
  full_name: string | null;
  phone: string | null;
  company: string | null;
  profile_photo_url?: string | null;
  role: string;
  status: string;
  created_at?: string | null;
};

export type CustomerOrder = {
  id: string;
  order_number: string | null;
  status: string;
  production_status: string;
  payment_status: string;
  total: number | string | null;
  customer_email: string | null;
  customer_phone: string | null;
  customer_notes: string | null;
  due_at: string | null;
  created_at: string | null;
};

export type CustomerOrderItem = {
  id: string;
  order_id: string;
  quantity: number | null;
  unit_price: number | string | null;
  line_total: number | string | null;
  proof_required: boolean;
  products?: { id: string; name: string | null; category: string | null } | null;
};

export type CustomerPayment = {
  id: string;
  order_id: string | null;
  amount: number | string | null;
  balance_due: number | string | null;
  status: string;
  provider: string | null;
  method: string | null;
  currency: string | null;
  invoice_number?: string | null;
  invoice_due_at?: string | null;
  payment_link_url?: string | null;
  delivery_status?: string | null;
  received_at: string | null;
  created_at: string | null;
};

export type CustomerMessage = {
  id: string;
  order_id: string | null;
  subject: string | null;
  body: string | null;
  channel: string;
  direction: string;
  read_at: string | null;
  sent_at: string | null;
  created_at: string | null;
};

export type CustomerArtwork = {
  id: string;
  order_id: string | null;
  filename: string;
  mime_type?: string | null;
  file_size_bytes?: number | null;
  thumbnail_url?: string | null;
  review_status?: string | null;
  proof_version?: number | null;
  admin_comments?: string | null;
  customer_comments?: string | null;
  created_at: string | null;
};

export type CustomerDesignDraft = {
  id: string;
  product_id: string | null;
  product_key: string | null;
  product_label: string | null;
  title: string | null;
  status: string | null;
  preview_svg?: string | null;
  preview_image_url?: string | null;
  order_id?: string | null;
  order_item_id?: string | null;
  last_saved_at: string | null;
  created_at: string | null;
  products?: { id: string; name: string | null; slug: string | null; category: string | null } | null;
};

export type CustomerProof = {
  id: string;
  order_item_id: string;
  proof_url: string | null;
  revision_number: number | null;
  status?: string | null;
  admin_comments?: string | null;
  customer_comments?: string | null;
  sent_at: string | null;
  customer_approved_at: string | null;
  created_at: string | null;
};

export type CustomerShipment = {
  id: string;
  order_id: string;
  carrier: string | null;
  tracking_number: string | null;
  tracking_url: string | null;
  status: string | null;
  shipped_at: string | null;
  estimated_delivery_at: string | null;
  delivered_at: string | null;
};

export type CustomerBooking = {
  id: string;
  title: string | null;
  start_time: string;
  end_time: string | null;
  status: string | null;
  appointment_type_id: string | null;
  customer_first_name: string | null;
  customer_last_name: string | null;
  customer_email: string | null;
  customer_phone: string | null;
  customer_notes: string | null;
  location_type: string | null;
  meeting_url: string | null;
  phone_number: string | null;
  cancellation_reason: string | null;
  created_at: string | null;
  booking_appointment_types: { name: string; color: string | null } | null;
};

export type CustomerData = {
  profile: CustomerProfile;
  orders: CustomerOrder[];
  orderItems: CustomerOrderItem[];
  payments: CustomerPayment[];
  messages: CustomerMessage[];
  artworkFiles: CustomerArtwork[];
  designDrafts: CustomerDesignDraft[];
  proofs: CustomerProof[];
  shipments: CustomerShipment[];
};

// ─── Utility Functions ───────────────────────────────────────────────────────

const _money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export function human(value: string | null | undefined) {
  return String(value || "unknown").replace(/_/g, " ").replace(/\b\w/g, (l) => l.toUpperCase());
}

export function amount(value: number | string | null | undefined) {
  return _money.format(Number(value || 0));
}

export function fmtDate(value: string | null | undefined) {
  if (!value) return "Not set";
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(new Date(value));
}

export function fmtDateTime(value: string | null | undefined) {
  if (!value) return "Not set";
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(value));
}

export function statusTone(value: string | null | undefined) {
  const s = String(value || "");
  if (["paid", "approved", "completed", "delivered"].includes(s)) return "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
  if (["failed", "cancelled", "rejected", "refunded", "revision_requested", "needs_changes"].includes(s)) return "border-red-500/25 bg-red-500/10 text-red-700 dark:text-red-300";
  return "border-primary/20 bg-primary/15 text-lime-800 dark:text-lime-200";
}

// ─── Nav ─────────────────────────────────────────────────────────────────────

type CustomerNavItem = { label: string; icon: LucideIcon; href: string; /** Other activePage values that highlight this item. */ aliases?: string[] };

export const customerNavGroups: { title: string | null; items: CustomerNavItem[] }[] = [
  { title: null, items: [{ label: "Overview", icon: Home, href: "/dashboard/customer" }] },
  {
    title: "Orders",
    items: [
      { label: "Orders", icon: Box, href: "/dashboard/customer/orders", aliases: ["Order"] },
      { label: "Payments", icon: CreditCard, href: "/dashboard/customer/payments", aliases: ["Invoices"] },
      { label: "Shipping", icon: Truck, href: "/dashboard/customer/shipping" },
      { label: "History", icon: History, href: "/dashboard/customer/history" },
    ],
  },
  {
    title: "Design",
    items: [
      { label: "Designs", icon: PenTool, href: "/dashboard/customer/designs" },
      { label: "Design systems", icon: Palette, href: "/dashboard/customer/design-systems" },
      { label: "Artwork", icon: FileCheck2, href: "/dashboard/customer/artwork" },
    ],
  },
  {
    title: "Products & services",
    items: [
      { label: "My Products", icon: IdCard, href: "/dashboard/customer/manage-products" },
      { label: "Bookings", icon: CalendarClock, href: "/dashboard/customer/bookings" },
      { label: "Analytics", icon: BarChart3, href: "/dashboard/customer/analytics" },
    ],
  },
  {
    title: "Account",
    items: [
      { label: "Messages", icon: MessageSquare, href: "/dashboard/customer/messages" },
      { label: "Profile", icon: UserCircle, href: "/dashboard/customer/profile" },
      { label: "Settings", icon: Settings, href: "/dashboard/customer/settings" },
    ],
  },
];

/** Flat list of every nav item (kept for existing imports). */
export const customerNavItems: CustomerNavItem[] = customerNavGroups.flatMap((g) => g.items);

// ─── Shared session hook ─────────────────────────────────────────────────────

export function useCustomerSession() {
  const router = useRouter();
  const [data, setData] = useState<CustomerData | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "denied">("loading");
  const [errorMessage, setErrorMessage] = useState("");
  const [theme, setThemeState] = useState<"light" | "dark">("dark");
  const [messages, setMessages] = useState<CustomerMessage[]>([]);
  const [bookings, setBookings] = useState<CustomerBooking[]>([]);

  useEffect(() => {
    const stored = window.localStorage.getItem("controlp_customer_theme");
    if (stored === "light" || stored === "dark") setThemeState(stored);
  }, []);

  useEffect(() => {
    async function load() {
      const db = getSupabaseBrowserClient();
      const session = db ? (await db.auth.getSession()).data.session : null;
      if (!session?.access_token) {
        router.replace(`/login?redirect=${encodeURIComponent(window.location.pathname || "/dashboard/customer")}`);
        return;
      }
      const headers = { authorization: `Bearer ${session.access_token}` };
      const [dashRes, bookingsRes] = await Promise.all([
        fetch("/api/dashboard/customer", { headers }),
        fetch("/api/dashboard/customer/bookings", { headers }),
      ]);
      const payload = await dashRes.json().catch(() => ({}));
      if (!dashRes.ok) {
        setErrorMessage(payload.error || "Could not load your dashboard.");
        setState("denied");
        return;
      }
      const dashData = payload as CustomerData;
      setData(dashData);
      setMessages(dashData.messages ?? []);
      setState("ready");
      const bPayload = await bookingsRes.json().catch(() => ({}));
      if (bookingsRes.ok) setBookings(bPayload.bookings ?? []);
    }
    load();
  }, [router]);

  const getToken = useCallback(async () => {
    const db = getSupabaseBrowserClient();
    return (await db?.auth.getSession())?.data.session?.access_token ?? null;
  }, []);

  function setTheme(next: "light" | "dark") {
    setThemeState(next);
    window.localStorage.setItem("controlp_customer_theme", next);
  }

  async function signOut() {
    const db = getSupabaseBrowserClient();
    await db?.auth.signOut();
    router.replace("/login");
  }

  return { data, setData, state, errorMessage, theme, setTheme, messages, setMessages, bookings, setBookings, getToken, signOut };
}

// ─── CustomerShell layout ────────────────────────────────────────────────────

type ShellProps = {
  children: React.ReactNode;
  profile: CustomerProfile | null | undefined;
  unreadCount: number;
  upcomingBookingsCount: number;
  theme: "light" | "dark";
  onThemeChange: () => void;
  onSignOut: () => void;
  activePage: string;
  searchQuery?: string;
  onSearchChange?: (q: string) => void;
  searchPlaceholder?: string;
  state: "loading" | "ready" | "denied";
  errorMessage?: string;
  messages?: CustomerMessage[];
  onOpenNotifications?: () => void;
  notifOpen?: boolean;
  notifRef?: React.RefObject<HTMLDivElement | null>;
  onCloseNotif?: () => void;
};

export function CustomerShell({
  children,
  profile,
  unreadCount,
  upcomingBookingsCount,
  theme,
  onThemeChange,
  onSignOut,
  activePage,
  searchQuery = "",
  onSearchChange,
  searchPlaceholder = "Search...",
  state,
  errorMessage = "",
  messages = [],
  onOpenNotifications,
  notifOpen = false,
  notifRef,
  onCloseNotif,
}: ShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  function NavItems({ onNavigate }: { onNavigate?: () => void }) {
    return (
      <>
        {customerNavGroups.map((group, gi) => (
          <div key={group.title ?? gi} className={cn(gi > 0 && "pt-3")}>
            {group.title && (
              <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/70">{group.title}</div>
            )}
            <div className="space-y-0.5">
              {group.items.map(({ label, icon: Icon, href, aliases }) => {
                const active = activePage === label || !!aliases?.includes(activePage);
                return (
                  <a
                    key={label}
                    href={href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex h-8 items-center gap-2.5 rounded-md px-2.5 text-[13px] text-muted-foreground hover:bg-accent hover:text-accent-foreground",
                      active && "bg-accent font-medium text-accent-foreground",
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    {label}
                    {label === "Bookings" && upcomingBookingsCount > 0 && (
                      <Badge className="ml-auto h-5 bg-primary/20 px-1.5 text-[10px] text-foreground">{upcomingBookingsCount}</Badge>
                    )}
                    {label === "Messages" && unreadCount > 0 && (
                      <Badge className="ml-auto h-5 bg-red-500/10 px-1.5 text-[10px] text-red-600 dark:text-red-300">{unreadCount}</Badge>
                    )}
                  </a>
                );
              })}
            </div>
          </div>
        ))}
      </>
    );
  }

  function ProfileCard() {
    if (!profile) return null;
    return (
      <div className="flex items-center gap-2 rounded-lg border bg-background/60 p-2">
        {profile.profile_photo_url
          ? <img className="h-7 w-7 shrink-0 rounded-full object-cover" src={profile.profile_photo_url} alt="" />
          : <div className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground">{(profile.full_name || profile.email || "C").slice(0, 1).toUpperCase()}</div>
        }
        <div className="min-w-0 flex-1">
          <div className="truncate text-xs font-medium">{profile.full_name || "Customer"}</div>
          <div className="truncate text-[10px] text-muted-foreground">Customer</div>
        </div>
        <button onClick={onSignOut} aria-label="Sign out" className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"><LogOut className="h-3.5 w-3.5" /></button>
      </div>
    );
  }

  return (
    <div className={cn(theme === "dark" && "dark", "min-h-screen overflow-x-hidden bg-background text-foreground")}>
      {/* ── Desktop sidebar ── */}
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-[238px] flex-col border-r bg-card/95 px-3 py-3 lg:flex">
        <a className="mb-6 block shrink-0 px-2 pt-[5px]" href="/dashboard/customer">
          <img src="/logos/logo-light-lime.svg" alt="ControlP.io" className="h-auto w-[125px] dark:hidden" />
          <img src="/logos/logo-darkgreen-lime.svg" alt="ControlP.io" className="hidden h-auto w-[125px] dark:block" />
        </a>
        <nav className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1 pb-3" aria-label="Customer dashboard">
          <NavItems />
        </nav>
        {profile && (
          <div className="shrink-0">
            <div className="mb-3 border-t border-border" />
            <ProfileCard />
          </div>
        )}
      </aside>

      {/* ── Mobile drawer backdrop ── */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* ── Mobile drawer ── */}
      <div className={cn(
        "fixed inset-y-0 left-0 z-40 flex w-72 flex-col border-r bg-card transition-transform duration-200 ease-in-out lg:hidden",
        mobileOpen ? "translate-x-0" : "-translate-x-full",
      )}>
        <div className="flex h-14 items-center justify-between border-b px-4">
          <a href="/dashboard/customer">
            <img src="/logos/logo-light-lime.svg" alt="ControlP.io" className="h-auto w-[110px] dark:hidden" />
            <img src="/logos/logo-darkgreen-lime.svg" alt="ControlP.io" className="hidden h-auto w-[110px] dark:block" />
          </a>
          <button
            type="button"
            aria-label="Close menu"
            onClick={() => setMobileOpen(false)}
            className="grid h-7 w-7 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <nav className="flex-1 overflow-y-auto px-3 py-3" aria-label="Customer dashboard">
          <NavItems onNavigate={() => setMobileOpen(false)} />
        </nav>
        <div className="border-t px-3 py-3">
          <ProfileCard />
        </div>
      </div>

      <header className="fixed inset-x-0 top-0 z-10 border-b bg-background/90 backdrop-blur lg:left-[238px]">
        <div className="flex h-12 items-center gap-3 px-4">
          <button
            type="button"
            aria-label="Open menu"
            onClick={() => setMobileOpen(true)}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-md border text-muted-foreground hover:bg-accent hover:text-foreground lg:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>
          <div className="text-xs text-muted-foreground">Customer <span className="mx-2">/</span><span className="font-medium text-foreground">{activePage}</span></div>
          <div className="ml-auto flex items-center gap-2">
            {onSearchChange && (
              <div className="relative hidden w-[340px] md:block">
                <Search className="absolute left-3 top-2 h-4 w-4 text-muted-foreground" />
                <Input className="h-8 rounded-lg pl-9 text-xs" placeholder={searchPlaceholder} value={searchQuery} onChange={(e) => onSearchChange(e.target.value)} />
              </div>
            )}
            <DownloadAppButton
              label="Get app"
              responsiveLabel
              className="inline-flex h-8 items-center justify-center gap-1.5 rounded-md border border-input bg-background px-2.5 text-xs font-medium text-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
            />
            {onOpenNotifications && (
              <div ref={notifRef} className="relative">
                <Button variant="outline" size="icon" className="relative h-8 w-8" aria-label="Notifications" onClick={onOpenNotifications}>
                  <Bell className="h-4 w-4" />
                  {unreadCount > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-[10px] font-bold text-white">
                      {unreadCount > 9 ? "9+" : unreadCount}
                    </span>
                  )}
                </Button>
                {notifOpen && (
                  <div className="absolute right-0 top-10 z-50 w-80 rounded-xl border bg-card shadow-xl">
                    <div className="flex items-center justify-between border-b px-4 py-3">
                      <div className="text-sm font-semibold">Notifications</div>
                      <Button variant="ghost" size="icon" className="h-6 w-6" onClick={onCloseNotif}><X className="h-3.5 w-3.5" /></Button>
                    </div>
                    <div className="max-h-80 overflow-y-auto">
                      {messages.slice(0, 8).map((msg) => (
                        <div key={msg.id} className={cn("border-b px-4 py-3 last:border-0", !msg.read_at && msg.direction === "outbound" && "bg-primary/5")}>
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="truncate text-xs font-medium">{msg.subject || human(msg.channel)}</div>
                              <div className="mt-0.5 line-clamp-2 text-[11px] text-muted-foreground">{msg.body || "No body."}</div>
                            </div>
                            {!msg.read_at && msg.direction === "outbound" && <div className="mt-1 h-2 w-2 shrink-0 rounded-full bg-primary" />}
                          </div>
                          <div className="mt-1 text-[10px] text-muted-foreground">{fmtDate(msg.created_at)}</div>
                        </div>
                      ))}
                      {!messages.length && <div className="px-4 py-6 text-center text-xs text-muted-foreground">No notifications yet.</div>}
                    </div>
                    <div className="border-t px-4 py-2">
                      <a href="/dashboard/customer/messages" className="block text-center text-xs text-primary hover:underline">View all messages →</a>
                    </div>
                  </div>
                )}
              </div>
            )}
            <Button variant="outline" size="icon" className="h-8 w-8" aria-label="Toggle theme" onClick={onThemeChange}>
              {theme === "dark" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </Button>
            <Button variant="outline" className="hidden h-8 text-xs lg:flex" onClick={onSignOut}><LogOut className="h-4 w-4" />Sign out</Button>
          </div>
        </div>
      </header>

      <main className="px-4 pb-5 pt-14 lg:pl-[258px] lg:pr-6">
        {state === "loading" && (
          <div className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">Loading your dashboard...</div>
        )}
        {state === "denied" && (
          <div className="rounded-xl border border-red-500/30 bg-card p-6">
            <div className="font-semibold text-red-600 dark:text-red-300">Dashboard unavailable</div>
            <p className="mt-2 text-sm text-muted-foreground">{errorMessage}</p>
            <Button className="mt-4" asChild><a href="/login?redirect=/dashboard/customer">Go to login</a></Button>
          </div>
        )}
        {state === "ready" && children}
      </main>
    </div>
  );
}

// ─── Shared UI atoms ─────────────────────────────────────────────────────────

export function StatusBadge({ value }: { value: string }) {
  return <Badge className={`border ${statusTone(value)}`}>{human(value)}</Badge>;
}

export function EmptyState({ text }: { text: string }) {
  return <div className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">{text}</div>;
}

// ─── Page hook: session + notification menu wiring ───────────────────────────

/**
 * useCustomerSession plus the notification dropdown state every page repeats.
 * Spread `shellProps` into <CustomerShell>.
 */
export function useCustomerPage(activePage: string) {
  const session = useCustomerSession();
  const { data, state, errorMessage, theme, setTheme, messages, setMessages, bookings, getToken, signOut } = session;
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) setNotifOpen(false);
    }
    if (notifOpen) document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [notifOpen]);

  async function openNotifications() {
    setNotifOpen((o) => !o);
    const unread = messages.filter((m) => !m.read_at && m.direction === "outbound");
    if (!unread.length) return;
    setMessages((prev) => prev.map((m) => (!m.read_at && m.direction === "outbound" ? { ...m, read_at: new Date().toISOString() } : m)));
    const token = await getToken();
    if (!token) return;
    await fetch("/api/dashboard/customer/notifications/read", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ ids: unread.map((m) => m.id) }),
    }).catch(() => null);
  }

  const now = Date.now();
  const shellProps = {
    profile: data?.profile,
    unreadCount: messages.filter((m) => !m.read_at && m.direction === "outbound").length,
    upcomingBookingsCount: bookings.filter((b) => new Date(b.start_time).getTime() >= now).length,
    theme,
    onThemeChange: () => setTheme(theme === "dark" ? "light" : "dark"),
    onSignOut: signOut,
    activePage,
    state,
    errorMessage,
    messages,
    onOpenNotifications: openNotifications,
    notifOpen,
    notifRef,
    onCloseNotif: () => setNotifOpen(false),
  };

  return { ...session, shellProps };
}

/** Authenticated JSON fetch against the customer API. Throws with the API's error message. */
export async function customerFetch<T = unknown>(getToken: () => Promise<string | null>, url: string, init: RequestInit = {}): Promise<T> {
  const token = await getToken();
  if (!token) throw new Error("Your session expired. Please sign in again.");
  const headers = new Headers(init.headers);
  headers.set("authorization", `Bearer ${token}`);
  // JSON bodies only: FormData must keep the browser's multipart boundary header.
  if (typeof init.body === "string" && !headers.has("content-type")) headers.set("content-type", "application/json");
  const res = await fetch(url, { ...init, headers });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((payload as { error?: string }).error || "Something went wrong. Please try again.");
  return payload as T;
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: React.ReactNode }) {
  return (
    <section className="mb-5 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0">
        <h1 className="text-[25px] font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-1 max-w-3xl text-sm leading-5 text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </section>
  );
}

export function ErrorBanner({ text, onRetry }: { text: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-500/30 bg-red-500/5 px-4 py-3 text-sm text-red-700 dark:text-red-300">
      <span>{text}</span>
      {onRetry && <Button size="sm" variant="outline" onClick={onRetry}>Try again</Button>}
    </div>
  );
}

export function SkeletonRows({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-2" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => <div key={i} className="h-12 animate-pulse rounded-lg bg-muted/60" />)}
    </div>
  );
}

/** Thumbnail for a saved design: its rendered preview image, else its SVG, else a placeholder. */
export function DesignPreview({ draft, className }: { draft: { preview_image_url?: string | null; preview_svg?: string | null; title?: string | null }; className?: string }) {
  const svgSrc = draft.preview_svg && /^\s*<svg[\s>]/i.test(draft.preview_svg)
    ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(draft.preview_svg)}`
    : null;
  const src = draft.preview_image_url || svgSrc;
  return (
    <div className={cn("grid place-items-center overflow-hidden bg-muted/40", className)}>
      {src
        ? <img src={src} alt={draft.title || "Design preview"} className="h-full w-full object-contain" loading="lazy" />
        : <PenTool className="h-6 w-6 text-muted-foreground/50" aria-hidden />}
    </div>
  );
}
