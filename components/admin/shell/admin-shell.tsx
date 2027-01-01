"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { ChevronDown, ChevronRight, LogOut, Moon, PanelLeftClose, PanelLeftOpen, Settings, Sun } from "lucide-react";

import { AdminNotificationBell } from "@/components/admin/admin-notification-bell";
import { human, initials } from "@/components/admin/pipeline/pipeline-ui";
import { applyAdminThemeToDocument, adminThemeInitScript, readAdminTheme, restoreSiteTheme, useAdminTheme } from "@/components/admin/shell/admin-theme";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { getCurrentAdminProfile } from "@/lib/admin/admin-api";
import { adminNavGroups, adminNavGroupsFor, isAdminNavActive } from "@/lib/admin/navigation";
import type { AdminProfile } from "@/lib/admin/types";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import { cn } from "@/lib/utils";

export async function adminSignOut() {
  const db = getSupabaseBrowserClient();
  if (db) await db.auth.signOut();
  cachedProfile = null;
  window.location.href = "/login";
}

/* ------------------------------------------------------------------ */
/* Sidebar collapse (persisted, read synchronously so pages don't jump) */
/* ------------------------------------------------------------------ */

const COLLAPSE_KEY = "cp-admin-sidebar-collapsed";
const COLLAPSE_EVENT = "ctrlp:admin-sidebar";

function readCollapsed() {
  try {
    return window.localStorage.getItem(COLLAPSE_KEY) === "1";
  } catch {
    return false;
  }
}

function subscribeCollapsed(onChange: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === COLLAPSE_KEY) onChange();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(COLLAPSE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(COLLAPSE_EVENT, onChange);
  };
}

function setCollapsedStored(value: boolean) {
  try {
    window.localStorage.setItem(COLLAPSE_KEY, value ? "1" : "0");
  } catch {
    /* a per-browser preference only */
  }
  window.dispatchEvent(new Event(COLLAPSE_EVENT));
}

const SidebarContext = createContext<{ collapsed: boolean }>({ collapsed: false });

/** Whether the main admin sidebar is collapsed to a rail — the workspace moves its quick actions beside the content then. */
export const useAdminSidebar = () => useContext(SidebarContext);

/* ------------------------------------------------------------------ */
/* Session-level caches so moving between admin pages doesn't re-flash */
/* ------------------------------------------------------------------ */

let cachedProfile: AdminProfile | null = null;
let shellHydrated = false;
let mountedShells = 0;

type NavCounts = Partial<Record<string, number>>;
let navCountsCache: { at: number; counts: NavCounts } | null = null;
let navCountsInflight: Promise<NavCounts> | null = null;
const NAV_COUNTS_TTL = 60_000;

async function fetchNavCounts(): Promise<NavCounts> {
  const db = getSupabaseBrowserClient();
  if (!db) return {};
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const [orders, payments, messages] = await Promise.all([
    db.from("orders").select("id", { count: "exact", head: true }).not("status", "in", "(completed,delivered,cancelled,refunded)"),
    db.from("payments").select("id", { count: "exact", head: true }).gte("created_at", weekAgo),
    db.from("messages").select("id", { count: "exact", head: true }).is("read_at", null),
  ]);
  const counts: NavCounts = {};
  if (!orders.error && typeof orders.count === "number") counts.Orders = orders.count;
  if (!payments.error && typeof payments.count === "number") counts.Payments = payments.count;
  if (!messages.error && typeof messages.count === "number") counts.Communications = messages.count; // unread messages now live under Communications → Messages
  return counts;
}

function useNavCounts(enabled: boolean) {
  const [counts, setCounts] = useState<NavCounts>(() => navCountsCache?.counts ?? {});
  useEffect(() => {
    if (!enabled) return;
    if (navCountsCache && Date.now() - navCountsCache.at < NAV_COUNTS_TTL) {
      setCounts(navCountsCache.counts);
      return;
    }
    let alive = true;
    navCountsInflight ??= fetchNavCounts()
      .then((next) => {
        navCountsCache = { at: Date.now(), counts: next };
        return next;
      })
      .catch(() => ({}))
      .finally(() => {
        navCountsInflight = null;
      });
    navCountsInflight.then((next) => {
      if (alive) setCounts(next);
    });
    return () => {
      alive = false;
    };
  }, [enabled]);
  return counts;
}

/* ------------------------------------------------------------------ */
/* Shell                                                               */
/* ------------------------------------------------------------------ */

export type AdminShellProps = {
  /** Breadcrumb after "Admin". The last part is the current page. */
  crumb: string[];
  /** Where the first crumb links (when there's more than one). Defaults to /admin/pipeline for backward compatibility. */
  crumbHref?: string;
  /** Optional top-bar slot left of the bell, e.g. a page's search <Input>. Hidden below md unless the slot handles it. */
  search?: ReactNode;
  /** Optional top-bar slot for compact page actions, rendered before the bell. */
  actions?: ReactNode;
  /** Extra or overriding nav badges keyed by nav label, e.g. { Agent: "SA" }. Orders/Payments/Communications (unread messages) are loaded by the shell. */
  navBadges?: Partial<Record<string, ReactNode>>;
  /** Full-bleed main area: no padding, only the sidebar offset (for split-pane / full-height pages). */
  bleed?: boolean;
  /** Extra classes on <main>, e.g. "flex h-[calc(100vh-48px)]" with bleed. */
  mainClassName?: string;
  /** Page body. Rendered only after the admin check passes. */
  children: ReactNode | ((profile: AdminProfile) => ReactNode);
};

/** The one admin console frame: sidebar, top bar (search/actions, bell, theme, account), access check. */
export function AdminShell({ crumb, crumbHref = "/admin/pipeline", search, actions, navBadges, bleed = false, mainClassName, children }: AdminShellProps) {
  const pathname = usePathname();
  const [theme, setTheme] = useAdminTheme();
  const collapsed = useSyncExternalStore(subscribeCollapsed, readCollapsed, () => false);
  const [profile, setProfile] = useState<AdminProfile | null>(() => cachedProfile);
  const [authState, setAuthState] = useState<"checking" | "allowed" | "denied">(() => (cachedProfile ? "allowed" : "checking"));
  // Inline the pre-paint theme script only in the server HTML / first hydration (React never runs scripts it creates later).
  const [withThemeScript] = useState(() => !shellHydrated);
  const counts = useNavCounts(authState === "allowed");

  useEffect(() => {
    shellHydrated = true;
    let alive = true;
    (async () => {
      const current = await getCurrentAdminProfile();
      if (!alive) return;
      cachedProfile = current;
      if (!current) {
        setProfile(null);
        setAuthState("denied");
        return;
      }
      setProfile(current);
      setAuthState("allowed");
    })();
    return () => {
      alive = false;
    };
  }, []);

  // The admin theme lives on <html> so portalled sheets, dialogs and menus follow it.
  // Read the stored value rather than `theme`: during hydration `theme` is still the server snapshot ("dark")
  // and applying it would undo the pre-paint script for a stored "light" choice.
  useLayoutEffect(() => {
    applyAdminThemeToDocument(readAdminTheme());
  }, [theme]);

  // Hand <html> back to the public site's theme once no admin page is mounted.
  useLayoutEffect(() => {
    mountedShells += 1;
    return () => {
      mountedShells -= 1;
      queueMicrotask(() => {
        if (mountedShells === 0 && !window.location.pathname.startsWith("/admin")) restoreSiteTheme();
      });
    };
  }, []);

  const toggleCollapsed = useCallback(() => setCollapsedStored(!readCollapsed()), []);

  // A section stays lit on its sub-pages, unless a sub-page has its own nav item (/admin/products/compare).
  const ownItem = adminNavGroups.some((group) => group.items.some(([, , href]) => href === pathname));
  const isActive = (label: string, href: string) =>
    isAdminNavActive(label, pathname) || (!ownItem && href !== "/admin" && pathname.startsWith(`${href}/`));

  const badgeFor = (label: string): ReactNode => {
    if (navBadges && label in navBadges) return navBadges[label];
    const count = counts[label];
    return count ? count : null;
  };

  const displayName = profile?.full_name || profile?.email || "Signed in";

  return (
    <div style={{ ["--admin-sidebar-width" as string]: collapsed ? "76px" : "238px" }}>
      {withThemeScript && <script dangerouslySetInnerHTML={{ __html: adminThemeInitScript }} />}
      <div className="min-h-screen bg-background text-foreground">
        <aside className={cn("fixed inset-y-0 left-0 z-20 hidden flex-col border-r bg-card/95 py-3 transition-[width] duration-200 lg:flex", collapsed ? "w-[76px] px-2" : "w-[238px] px-3")}>
          <div className={cn("pt-[5px]", collapsed ? "mb-6 flex justify-center" : "mb-[45px] px-2")}>
            <a href="/admin" aria-label="ControlP.io admin">
              {collapsed ? (
                <span className="grid h-9 w-9 place-items-center rounded-lg bg-primary text-sm font-bold text-primary-foreground">P</span>
              ) : (
                <>
                  <img src="/logos/logo-light-lime.svg" alt="ControlP.io" className="h-auto w-[125px] dark:hidden" />
                  <img src="/logos/logo-darkgreen-lime.svg" alt="ControlP.io" className="hidden h-auto w-[125px] dark:block" />
                </>
              )}
            </a>
          </div>
          <nav className="min-h-0 flex-1 space-y-4 overflow-y-auto pb-4" aria-label="Admin">
            {adminNavGroupsFor(profile?.role).map((group) => (
              <div key={group.label}>
                {!collapsed && group.label !== "Main" && <div className="mb-1.5 px-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{group.label}</div>}
                {collapsed && group.label !== "Main" && <div className="mx-auto mb-2 h-px w-8 bg-border" />}
                <div className="space-y-0.5">
                  {group.items.map(([label, Icon, href]) => {
                    const active = isActive(label, href);
                    const badge = badgeFor(label);
                    const alert = label === "Communications";
                    return (
                      <Link
                        key={label}
                        href={href}
                        title={collapsed ? label : undefined}
                        aria-label={collapsed ? label : undefined}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "relative flex h-8 w-full items-center gap-2 rounded-md text-[13px] text-muted-foreground hover:bg-accent hover:text-accent-foreground",
                          collapsed ? "justify-center px-0" : "px-2.5 text-left",
                          active && "bg-accent font-medium text-accent-foreground",
                        )}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        {!collapsed && label}
                        {badge !== null && badge !== undefined && badge !== false && (
                          collapsed ? (
                            <span className={cn("absolute right-2 top-1.5 h-1.5 w-1.5 rounded-full", alert ? "bg-red-500" : "bg-primary")} aria-hidden />
                          ) : (
                            <span
                              className={cn(
                                "ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[10px] font-semibold",
                                alert ? "bg-red-500/10 text-red-600 dark:text-red-300" : "bg-primary/20 text-foreground",
                              )}
                            >
                              {badge}
                            </span>
                          )
                        )}
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>
          <div className="border-t pt-3">
            <button
              type="button"
              onClick={toggleCollapsed}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              title={collapsed ? "Expand sidebar" : undefined}
              className={cn("mb-2 flex h-8 w-full items-center gap-2 rounded-md text-[13px] text-muted-foreground hover:bg-accent hover:text-foreground", collapsed ? "justify-center" : "px-2.5")}
            >
              {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <><PanelLeftClose className="h-4 w-4" /> Collapse</>}
            </button>
            {collapsed ? (
              <button onClick={adminSignOut} aria-label="Sign out" title="Sign out" className="mx-auto grid h-8 w-8 place-items-center rounded-full bg-secondary text-[11px] font-semibold text-secondary-foreground">
                {initials(profile?.full_name || profile?.email)}
              </button>
            ) : (
              <div className="flex items-center gap-2 rounded-lg border bg-background/60 p-2">
                <div className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-secondary text-[11px] font-semibold text-secondary-foreground">{initials(profile?.full_name || profile?.email)}</div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-medium">{displayName}</div>
                  <div className="truncate text-[10px] text-muted-foreground">{profile ? human(profile.role) : ""}</div>
                </div>
                <button onClick={adminSignOut} aria-label="Sign out" className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground">
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        </aside>

        <header className="sticky top-0 z-10 border-b bg-background/90 backdrop-blur transition-[padding] duration-200 lg:pl-[var(--admin-sidebar-width)]">
          <div className="flex h-12 items-center gap-3 px-5">
            <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
              <Link href="/admin" className="hidden hover:text-foreground sm:inline">Admin</Link>
              {crumb.map((part, index) => (
                <span key={`${part}-${index}`} className="flex min-w-0 items-center gap-2">
                  <ChevronRight className="hidden h-3.5 w-3.5 shrink-0 sm:inline" />
                  {index === 0 && crumb.length > 1 ? (
                    <Link href={crumbHref} className="hover:text-foreground">{part}</Link>
                  ) : (
                    <span className={cn("truncate", index === crumb.length - 1 && "font-medium text-foreground")}>{part}</span>
                  )}
                </span>
              ))}
            </nav>
            <div className="ml-auto flex min-w-0 items-center gap-2">
              {search}
              {actions}
              <Link href="/admin" className="text-xs text-muted-foreground hover:text-foreground lg:hidden">Menu</Link>
              <AdminNotificationBell />
              <Button
                variant="outline"
                size="icon"
                aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
                title={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
                className="h-8 w-8"
                onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              >
                {theme === "dark" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
              </Button>
              {profile ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      aria-label="Account menu"
                      className="flex h-8 max-w-[240px] items-center gap-2 rounded-lg border bg-background px-1.5 text-xs hover:bg-accent md:pr-2.5"
                    >
                      <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary/20 text-[10px] font-semibold text-foreground">{initials(displayName)}</span>
                      <span className="hidden min-w-0 truncate font-medium md:inline">{displayName}</span>
                      <ChevronDown className="hidden h-3.5 w-3.5 shrink-0 text-muted-foreground md:inline" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-60">
                    <DropdownMenuLabel className="font-normal">
                      <div className="truncate text-sm font-medium text-foreground">{profile.full_name || profile.email}</div>
                      {profile.full_name && profile.email && <div className="truncate text-xs text-muted-foreground">{profile.email}</div>}
                      <div className="mt-0.5 text-[10px] uppercase tracking-wide text-muted-foreground">{human(profile.role)}</div>
                    </DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem asChild>
                      <Link href="/admin/settings">
                        <Settings className="h-4 w-4" /> Profile &amp; settings
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setTheme(theme === "dark" ? "light" : "dark")}>
                      {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />} {theme === "dark" ? "Light theme" : "Dark theme"}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onSelect={() => void adminSignOut()}>
                      <LogOut className="h-4 w-4" /> Sign out
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : (
                <span className="h-8 w-8 shrink-0 animate-pulse rounded-lg border bg-muted/50" aria-hidden />
              )}
            </div>
          </div>
        </header>

        <main
          className={cn(
            "transition-[padding] duration-200",
            bleed ? "lg:pl-[var(--admin-sidebar-width)]" : "px-4 py-5 lg:pl-[calc(var(--admin-sidebar-width)_+_20px)] lg:pr-6",
            mainClassName,
          )}
        >
          {authState === "checking" && (
            <div className={cn(bleed && "w-full px-4 py-5 lg:px-5")}>
              <Card><CardContent className="p-5 text-sm text-muted-foreground">Checking admin access...</CardContent></Card>
            </div>
          )}
          {authState === "denied" && (
            <div className={cn(bleed && "w-full px-4 py-5 lg:px-5")}>
              <Card className="border-red-500/30">
                <CardContent className="p-5">
                  <div className="font-semibold text-red-600 dark:text-red-300">Admin access required</div>
                  <p className="mt-2 text-sm text-muted-foreground">Sign in with an active staff or admin account to open the admin console.</p>
                  <Button className="mt-4" asChild><a href={`/login?redirect=${encodeURIComponent(pathname)}`}>Go to login</a></Button>
                </CardContent>
              </Card>
            </div>
          )}
          {authState === "allowed" && profile && (
            <SidebarContext.Provider value={{ collapsed }}>{typeof children === "function" ? children(profile) : children}</SidebarContext.Provider>
          )}
        </main>
      </div>
    </div>
  );
}
