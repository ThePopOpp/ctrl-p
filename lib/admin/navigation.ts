import {
  BookOpen,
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
  MessageSquare,
  MessageSquareQuote,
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
      ["Payments", CircleDollarSign, "/admin/payments"],
      ["Messages", MessageSquare, "/admin/messages"],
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
      ["Reviews", MessageSquareQuote, "/admin/reviews"],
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

export function isAdminNavActive(label: string, pathname: string) {
  if (label === "Dashboard") return pathname === "/admin";
  return adminNavGroups
    .flatMap((group) => group.items)
    .some(([itemLabel, , href]) => itemLabel === label && pathname === href);
}
