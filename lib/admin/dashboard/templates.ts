import type { Card, Layout, Size } from "./layout";

// Every card the admin dashboard can show, and the two starting layouts.
// Kept free of icons and React so the API route and tests can import it.
// Adding a type here (and to CARDS in cards.ts, and to STANDARD if it should
// appear by default) is all it takes: saved dashboards pick it up through
// mergeTemplate the next time they load.

export const ADMIN_CARD_TYPES = [
  // Stats: the command center's KPI tiles, and a few more
  "stat_revenue", "stat_orders", "stat_aov", "stat_jobs", "stat_print_ready", "stat_proofing",
  "stat_approvals", "stat_messages", "stat_completion", "stat_products",
  "stat_payment_holds", "stat_customers", "stat_due_week",
  // Orders
  "recent_orders", "order_pipeline", "approvals",
  // Production
  "production_health", "production_queue",
  // Sales
  "top_products", "pipeline_summary",
  // Messages and alerts
  "recent_messages", "alerts",
  // Charts
  "chart_revenue", "chart_production",
  // Schedule
  "schedule_calendar", "upcoming",
  // Tools
  "quick_actions", "notepad", "clock", "all_features", "shortcut",
] as const;
export type AdminCardType = (typeof ADMIN_CARD_TYPES)[number];

/** The card type that holds a shortcut to one admin page (settings.href). */
export const SHORTCUT_TYPE: AdminCardType = "shortcut";

const card = (type: AdminCardType, size: Size, extra: Partial<Card<AdminCardType>> = {}): Card<AdminCardType> => ({ id: `${type}-1`, type, size, ...extra });

/** Today's command center, card for card, plus the schedule and sales row. */
export const ADMIN_STANDARD: Layout<AdminCardType> = {
  v: 1,
  template: "standard",
  sections: [
    {
      id: "metrics", title: "Key metrics", style: "grid", columns: 5, cards: [
        card("stat_revenue", "xs"), card("stat_orders", "xs"), card("stat_aov", "xs"), card("stat_jobs", "xs"), card("stat_print_ready", "xs"),
        card("stat_proofing", "xs"), card("stat_approvals", "xs"), card("stat_messages", "xs"), card("stat_completion", "xs"), card("stat_products", "xs"),
      ],
    },
    { id: "health", title: "Production and orders", style: "grid", columns: 2, cards: [card("production_health", "lg"), card("order_pipeline", "lg")] },
    { id: "alerts", title: "Alerts and errors", style: "grid", columns: 1, cards: [card("alerts", "xl")] },
    { id: "orders", title: "Orders and messages", style: "grid", columns: 3, cards: [card("recent_orders", "lg", { span: 2 }), card("recent_messages", "md")] },
    { id: "leaders", title: "Products and production", style: "grid", columns: 2, cards: [card("top_products", "lg"), card("production_queue", "lg")] },
    { id: "planning", title: "Schedule and sales", style: "grid", columns: 3, cards: [card("chart_revenue", "md"), card("schedule_calendar", "md"), card("pipeline_summary", "md")] },
  ],
};

/** A guided start: one empty section and quick-add buttons. */
export const ADMIN_BLANK: Layout<AdminCardType> = {
  v: 1,
  template: "blank",
  sections: [{ id: "mine", title: "My dashboard", style: "grid", cards: [] }],
};

/** Quick picks offered on a blank dashboard. */
export const QUICK_PICKS: AdminCardType[] = [
  "stat_revenue", "stat_orders", "recent_orders", "production_queue", "approvals", "recent_messages",
  "chart_revenue", "schedule_calendar", "pipeline_summary", "quick_actions", "notepad",
];
