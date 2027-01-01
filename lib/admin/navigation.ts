import {
  BookOpen,
  Handshake,
  Bot,
  Boxes,
  Building2,
  CalendarCheck,
  ChartColumn,
  FolderOpen,
  Images,
  Library,
  ListChecks,
  CalendarRange,
  CircleDollarSign,
  FileText,
  GitCompareArrows,
  LayoutDashboard,
  Megaphone,
  PackageCheck,
  Palette,
  Phone,
  LayoutTemplate,
  Radio,
  Settings,
  ShoppingBag,
  SwatchBook,
  Tag,
  TrendingUp,
  Truck,
  UserCog,
  Users,
  WandSparkles,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

import {
  ACCOUNT_ADMIN_ROLES,
  ADMIN_CONSOLE_ROLES,
  CATALOG_ROLES,
  FINANCE_ROLES,
  OFFICE_STAFF_ROLES,
  PRODUCTION_ROLES,
  ROLES,
  roleIn,
} from "@/lib/rbac/roles";

export type AdminNavItem = readonly [label: string, Icon: LucideIcon, href: string];

export const adminNavGroups: readonly {
  label: string;
  items: readonly AdminNavItem[];
}[] = [
  {
    label: "Main",
    items: [
      ["Dashboard", LayoutDashboard, "/admin"],
      ["Analytics", Radio, "/admin/analytics"],
      ["Pipeline", TrendingUp, "/admin/pipeline"],
      ["Prospects", Building2, "/admin/prospects"],
      ["Orders", ShoppingBag, "/admin/orders"],
      ["Projects", CalendarRange, "/admin/production-schedule"],
      ["Production", Boxes, "/admin/production"],
      ["Bookings", CalendarCheck, "/admin/bookings"],
      ["Designers", Palette, "/admin/designers"],
      ["Affiliates", Handshake, "/admin/affiliates"],
      ["Payments", CircleDollarSign, "/admin/payments"],
      ["Communications", Phone, "/admin/communications"],
      ["Customers", Users, "/admin/customers"],
      ["Users", UserCog, "/admin/users"],
    ],
  },
  {
    label: "Catalog",
    items: [
      ["Products", PackageCheck, "/admin/products"],
      ["4over vs B2Sign", GitCompareArrows, "/admin/products/compare"],
      ["Wall Studio", LayoutTemplate, "/admin/wall-studio"],
      ["Coupons", Tag, "/admin/coupons"],
      ["Artwork", FileText, "/admin/artwork"],
      ["Shipping", Truck, "/admin/shipments"],
      ["Marketing", Megaphone, "/admin/marketing"],
      ["Brand Kits", SwatchBook, "/admin/design/brands"],
      ["Design Styles", WandSparkles, "/admin/design/styles"],
      ["Blog Posts", BookOpen, "/admin/blog"],
      ["Media Library", Images, "/admin/media"],
    ],
  },
  {
    label: "Work",
    items: [
      ["Plans", ListChecks, "/admin/plans"],
      ["Reports", ChartColumn, "/admin/reports"],
      ["Documents", FolderOpen, "/admin/documents"],
      ["Knowledge", Library, "/admin/knowledge"],
    ],
  },
  {
    label: "System",
    items: [
      ["Agent", Bot, "/admin/agent"],
      ["Settings", Settings, "/admin/settings"],
    ],
  },
];

// Who sees each sidebar item: the tier its page's API routes check (lib/rbac/roles.ts).
// Unlisted items are OFFICE_STAFF_ROLES, so installers and production managers
// only see the dashboard, production, projects, artwork, shipping and products.
const NAV_ROLES: Record<string, readonly string[]> = {
  "/admin": ADMIN_CONSOLE_ROLES,
  "/admin/production": PRODUCTION_ROLES,
  "/admin/production-schedule": ADMIN_CONSOLE_ROLES,
  "/admin/artwork": ADMIN_CONSOLE_ROLES,
  "/admin/shipments": ADMIN_CONSOLE_ROLES,
  "/admin/bookings": OFFICE_STAFF_ROLES,
  "/admin/products": CATALOG_ROLES,
  "/admin/products/compare": CATALOG_ROLES,
  "/admin/payments": FINANCE_ROLES,
  "/admin/coupons": FINANCE_ROLES,
  "/admin/reports": FINANCE_ROLES,
  "/admin/users": ACCOUNT_ADMIN_ROLES,
  "/admin/settings": ACCOUNT_ADMIN_ROLES,
  "/admin/agent": ACCOUNT_ADMIN_ROLES,
  // /api/admin/content is owners and admins only.
  "/admin/blog": ACCOUNT_ADMIN_ROLES,
  "/admin/marketing": ACCOUNT_ADMIN_ROLES,
  // Messages and Reviews are tabs of Communications now (the old paths
  // redirect there), all on the same office tier as their API routes.
  "/admin/communications": OFFICE_STAFF_ROLES,
  "/admin/messages": OFFICE_STAFF_ROLES,
  "/admin/reviews": OFFICE_STAFF_ROLES,
};

/** Tabs inside Communications, for links: /admin/communications?tab=<tab>. */
export const COMMUNICATIONS_TABS = ["calls", "sms", "contacts", "ai-voice", "email", "messages", "reviews"] as const;
export type CommunicationsTabId = (typeof COMMUNICATIONS_TABS)[number];
export const communicationsTabHref = (tab: CommunicationsTabId) => `/admin/communications?tab=${tab}`;

/**
 * Where an old page that became a Communications tab (/admin/messages,
 * /admin/reviews) sends people: the tab, keeping every other query param
 * (collection filters, deep links).
 */
export function communicationsTabRedirect(tab: CommunicationsTabId, query: Record<string, string | string[] | undefined> = {}) {
  const params = new URLSearchParams();
  params.set("tab", tab);
  for (const [key, value] of Object.entries(query)) {
    if (key === "tab" || value === undefined) continue;
    for (const v of Array.isArray(value) ? value : [value]) params.append(key, v);
  }
  return `/admin/communications?${params.toString()}`;
}

/** Whether a role may open an admin page. Query strings (?tab=…) don't change the answer. */
export function canSeeAdminNavItem(role: string | null | undefined, href: string) {
  const path = href.split(/[?#]/)[0];
  return roleIn(role, NAV_ROLES[path] ?? OFFICE_STAFF_ROLES);
}

/** The sidebar for one role: items it can't use are left out, and so are empty groups. */
export function adminNavGroupsFor(role: string | null | undefined) {
  return adminNavGroups
    .map((group) => ({ ...group, items: group.items.filter(([, , href]) => canSeeAdminNavItem(role, href)) }))
    .filter((group) => group.items.length > 0);
}

export function isAdminNavActive(label: string, pathname: string) {
  if (label === "Dashboard") return pathname === "/admin";
  return adminNavGroups
    .flatMap((group) => group.items)
    .some(([itemLabel, , href]) => itemLabel === label && pathname === href);
}
