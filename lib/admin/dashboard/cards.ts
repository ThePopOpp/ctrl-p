import {
  AlarmClock, Boxes, CalendarClock, CalendarDays, ChartArea, ChartColumn, CircleAlert, CircleDollarSign, Compass, FileCheck2, Gauge,
  Hourglass, LayoutGrid, ListChecks, MessageSquare, NotebookPen, Package, Percent, Printer, Receipt, ShoppingBag, SquareArrowOutUpRight,
  TrendingUp, Trophy, Users, Wallet, Zap, type LucideIcon,
} from "lucide-react";
import type { Size } from "./layout";
import type { AdminCardType } from "./templates";

// What each card is, where it sits in the Features panel, its starting size,
// and whether you can have more than one.

export const CATEGORIES = ["Stats", "Orders", "Production", "Sales", "Messages", "Charts", "Schedule", "Tools"] as const;
export type Category = (typeof CATEGORIES)[number];

// href: where the card links. access: the page a role must be able to open to
// see the card (defaults to href); money cards use /admin/payments.
export type CardMeta = { title: string; what: string; icon: LucideIcon; category: Category; size: Size; repeat?: boolean; href?: string; access?: string };

export const CARDS: Record<AdminCardType, CardMeta> = {
  stat_revenue: { title: "Revenue", what: "Paid payments this week.", icon: CircleDollarSign, category: "Stats", size: "xs", href: "/admin/payments" },
  stat_orders: { title: "Orders", what: "Live orders and payment holds.", icon: ShoppingBag, category: "Stats", size: "xs", href: "/admin/orders" },
  stat_aov: { title: "AOV", what: "Average order value.", icon: Receipt, category: "Stats", size: "xs", access: "/admin/payments" },
  stat_jobs: { title: "Jobs", what: "Production jobs, and how many are active.", icon: Boxes, category: "Stats", size: "xs", href: "/admin/production" },
  stat_print_ready: { title: "Print ready", what: "Jobs queued next for print.", icon: Printer, category: "Stats", size: "xs", href: "/admin/production" },
  stat_proofing: { title: "Proofing", what: "Jobs waiting in the customer proof lane.", icon: FileCheck2, category: "Stats", size: "xs", href: "/admin/artwork" },
  stat_approvals: { title: "Approvals", what: "Orders in file review or proofing.", icon: ListChecks, category: "Stats", size: "xs", href: "/admin/artwork" },
  stat_messages: { title: "Messages", what: "Unread customer and internal messages.", icon: MessageSquare, category: "Stats", size: "xs", href: "/admin/communications?tab=messages" },
  stat_completion: { title: "Completion", what: "Share of production jobs closed out.", icon: Percent, category: "Stats", size: "xs" },
  stat_products: { title: "Products", what: "Products selling in live orders.", icon: Package, category: "Stats", size: "xs", href: "/admin/products" },
  stat_payment_holds: { title: "Payment holds", what: "Orders with open payment follow-up.", icon: Wallet, category: "Stats", size: "xs", href: "/admin/payments" },
  stat_customers: { title: "Customers", what: "Customer accounts on file.", icon: Users, category: "Stats", size: "xs", href: "/admin/customers" },
  stat_due_week: { title: "Due this week", what: "Orders and jobs due in the next 7 days.", icon: Hourglass, category: "Stats", size: "xs", href: "/admin/production-schedule" },

  recent_orders: { title: "Recent orders", what: "The newest orders; click one for its detail sheet.", icon: ShoppingBag, category: "Orders", size: "lg", href: "/admin/orders" },
  order_pipeline: { title: "Order pipeline", what: "Status distribution across live orders.", icon: TrendingUp, category: "Orders", size: "md", href: "/admin/orders" },
  approvals: { title: "Proofing and approvals", what: "Orders waiting on artwork review or a customer proof.", icon: FileCheck2, category: "Orders", size: "md", href: "/admin/artwork" },

  production_health: { title: "Production health", what: "Live posture across the shop floor.", icon: Zap, category: "Production", size: "md", href: "/admin/production" },
  production_queue: { title: "Production queue", what: "Priority-weighted job lane.", icon: Boxes, category: "Production", size: "md", href: "/admin/production" },

  top_products: { title: "Top products", what: "Revenue-weighted live order mix.", icon: Trophy, category: "Sales", size: "md", href: "/admin/products", access: "/admin/payments" },
  pipeline_summary: { title: "Sales pipeline", what: "Open opportunities, value and the weighted forecast by stage.", icon: TrendingUp, category: "Sales", size: "md", href: "/admin/pipeline" },

  recent_messages: { title: "Recent messages", what: "Unread customer and internal notes.", icon: MessageSquare, category: "Messages", size: "md", href: "/admin/communications?tab=messages" },
  alerts: { title: "Alerts and errors", what: "Operational triage: approvals, payment follow-up, unread messages.", icon: CircleAlert, category: "Messages", size: "xl" },

  chart_revenue: { title: "Payments by day", what: "Paid payments over the last 7 days.", icon: ChartColumn, category: "Charts", size: "md", repeat: true, href: "/admin/payments" },
  chart_production: { title: "Jobs by status", what: "Production jobs at each status.", icon: ChartArea, category: "Charts", size: "md", repeat: true, href: "/admin/production" },

  schedule_calendar: { title: "Production calendar", what: "This month, with orders and jobs due each day.", icon: CalendarDays, category: "Schedule", size: "md", href: "/admin/production-schedule" },
  upcoming: { title: "Upcoming", what: "The next orders and jobs coming due.", icon: CalendarClock, category: "Schedule", size: "md", href: "/admin/production-schedule" },

  quick_actions: { title: "Quick actions", what: "New order, new opportunity, export and more.", icon: Gauge, category: "Tools", size: "md" },
  notepad: { title: "Notepad", what: "Quick notes that save as you type (this browser).", icon: NotebookPen, category: "Tools", size: "md", repeat: true },
  clock: { title: "Date and time", what: "Today's date and the time.", icon: AlarmClock, category: "Tools", size: "xs", repeat: true },
  all_features: { title: "All features", what: "Every admin page, one click away.", icon: LayoutGrid, category: "Tools", size: "xs" },
  shortcut: { title: "Shortcut", what: "A tile that opens one admin page.", icon: SquareArrowOutUpRight, category: "Tools", size: "xs", repeat: true },
};

export const CATEGORY_ICON: Record<Category, LucideIcon> = {
  Stats: ChartColumn, Orders: ShoppingBag, Production: Boxes, Sales: TrendingUp, Messages: MessageSquare, Charts: ChartArea, Schedule: CalendarDays, Tools: Compass,
};
