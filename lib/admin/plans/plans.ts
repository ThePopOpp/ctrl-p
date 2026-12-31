// Plans: internal task boards (ported from Redial's Plans, which came from
// Channel Cast's Plan Builder), with starter templates for a print shop.
// Tables: admin_plans, admin_plan_tasks (20261231000004_admin_tools.sql).

export const TASK_STATUSES = [
  { id: "not_started", label: "Not started", tone: "bg-muted text-muted-foreground" },
  { id: "in_progress", label: "In progress", tone: "bg-sky-500/15 text-sky-700 dark:text-sky-300" },
  { id: "waiting", label: "Waiting", tone: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
  { id: "blocked", label: "Blocked", tone: "bg-rose-500/15 text-rose-700 dark:text-rose-300" },
  { id: "complete", label: "Complete", tone: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number]["id"];
export const isTaskStatus = (value: unknown): value is TaskStatus => TASK_STATUSES.some((status) => status.id === value);
export const statusMeta = (value: string) => TASK_STATUSES.find((status) => status.id === value) ?? TASK_STATUSES[0];

export const PRIORITIES = [
  { id: "low", label: "Low", tone: "text-muted-foreground" },
  { id: "medium", label: "Medium", tone: "text-foreground" },
  { id: "high", label: "High", tone: "text-amber-700 dark:text-amber-300" },
  { id: "urgent", label: "Urgent", tone: "text-rose-700 dark:text-rose-300" },
] as const;
export type Priority = (typeof PRIORITIES)[number]["id"];
export const isPriority = (value: unknown): value is Priority => PRIORITIES.some((priority) => priority.id === value);
export const priorityMeta = (value: string) => PRIORITIES.find((priority) => priority.id === value) ?? PRIORITIES[1];

export const PLAN_COLORS = [
  { id: "slate", dot: "bg-slate-400" },
  { id: "sky", dot: "bg-sky-500" },
  { id: "violet", dot: "bg-violet-500" },
  { id: "amber", dot: "bg-amber-500" },
  { id: "emerald", dot: "bg-emerald-500" },
  { id: "rose", dot: "bg-rose-500" },
] as const;
export const isPlanColor = (value: unknown) => PLAN_COLORS.some((color) => color.id === value);
export const colorDot = (value: string) => PLAN_COLORS.find((color) => color.id === value)?.dot ?? "bg-slate-400";

export type Plan = {
  id: string;
  name: string;
  description: string | null;
  color: string;
  status: "active" | "archived";
  template: string | null;
  owner_id: string | null;
  customer_user_id: string | null;
  order_id: string | null;
  start_date: string | null;
  due_date: string | null;
  created_at: string;
  updated_at: string;
};
export type PlanSummary = Plan & { tasks: number; done: number; overdue: number };

export type PlanTask = {
  id: string;
  plan_id: string;
  title: string;
  notes: string | null;
  status: TaskStatus;
  priority: Priority;
  assignee_id: string | null;
  due_date: string | null;
  position: number;
  is_milestone: boolean;
  labels: string[];
  completed_at: string | null;
  created_at: string;
  updated_at: string;
};

export type TemplateTask = { title: string; priority?: Priority; due?: number; milestone?: boolean; labels?: string[] };
export type PlanTemplate = { id: string; name: string; category: string; description: string; color: string; tasks: TemplateTask[] };

// `due` is days after the plan starts.
export const PLAN_TEMPLATES: PlanTemplate[] = [
  { id: "blank", name: "Blank plan", category: "Simple", description: "An empty board. Add your own tasks.", color: "slate", tasks: [] },
  {
    id: "large_job", name: "Large print job", category: "Production", color: "sky",
    description: "A big or multi-part order from approved quote to delivery.",
    tasks: [
      { title: "Confirm specs, quantities and deadline with the customer", priority: "high", due: 1, labels: ["customer"] },
      { title: "Collect deposit", priority: "high", due: 2, labels: ["billing"] },
      { title: "Receive and preflight artwork", priority: "high", due: 3, labels: ["artwork"] },
      { title: "Send proof and get sign-off", priority: "high", due: 5, labels: ["artwork"], milestone: true },
      { title: "Order materials / place vendor job", due: 6, labels: ["production"] },
      { title: "Print and finish", priority: "high", due: 10, labels: ["production"] },
      { title: "Quality check and pack", due: 11, labels: ["production"] },
      { title: "Ship, deliver or schedule pickup", priority: "high", due: 12, labels: ["fulfillment"], milestone: true },
      { title: "Final invoice and follow-up for a review", due: 14, labels: ["billing"] },
    ],
  },
  {
    id: "install", name: "Signage install", category: "Production", color: "amber",
    description: "Site survey, permits, fabrication and on-site install.",
    tasks: [
      { title: "Site survey and measurements", priority: "high", due: 2, labels: ["site"] },
      { title: "Check permit / landlord approval", priority: "high", due: 4, labels: ["permits"] },
      { title: "Design and proof", due: 6, labels: ["artwork"], milestone: true },
      { title: "Fabricate", priority: "high", due: 12, labels: ["production"] },
      { title: "Book install crew and equipment", due: 12, labels: ["install"] },
      { title: "Install on site", priority: "urgent", due: 15, labels: ["install"], milestone: true },
      { title: "Photos and customer walkthrough", due: 15, labels: ["install"] },
    ],
  },
  {
    id: "trade_show", name: "Trade show / event", category: "Customers", color: "violet",
    description: "Booth graphics, banners and handouts delivered before the show.",
    tasks: [
      { title: "Get booth size, show rules and ship-to address", priority: "high", due: 1 },
      { title: "Collect logos and brand kit", due: 2, labels: ["artwork"] },
      { title: "Design backdrop, banners and table throw", priority: "high", due: 7, labels: ["artwork"] },
      { title: "Proof approval", priority: "high", due: 9, labels: ["artwork"], milestone: true },
      { title: "Print large format and hardware", due: 14, labels: ["production"] },
      { title: "Print cards, flyers and handouts", due: 14, labels: ["production"] },
      { title: "Ship to venue (allow carrier time)", priority: "urgent", due: 17, labels: ["fulfillment"], milestone: true },
    ],
  },
  {
    id: "product_launch", name: "New product launch", category: "Catalog", color: "emerald",
    description: "Add a new product to the store: pricing, photos and promotion.",
    tasks: [
      { title: "Choose vendor and confirm costs", priority: "high", due: 3 },
      { title: "Set options, sizes and price tiers", priority: "high", due: 5 },
      { title: "Product photos and mockups", due: 7 },
      { title: "Write product page copy and SEO", due: 8 },
      { title: "Test order end to end", priority: "high", due: 9 },
      { title: "Publish product", priority: "high", due: 10, milestone: true },
      { title: "Announce: email, blog and social", due: 12 },
    ],
  },
  {
    id: "campaign", name: "Marketing campaign", category: "Marketing", color: "rose",
    description: "A seasonal promotion, from offer to results.",
    tasks: [
      { title: "Pick the offer and audience", priority: "high", due: 2 },
      { title: "Create coupon code", due: 3 },
      { title: "Email and SMS copy", due: 5 },
      { title: "Blog post / landing page", due: 6 },
      { title: "Social posts", due: 6 },
      { title: "Launch", priority: "high", due: 7, milestone: true },
      { title: "Review results in Reports", due: 21 },
    ],
  },
  {
    id: "vendor_onboarding", name: "Vendor onboarding", category: "Operations", color: "slate",
    description: "Set up a new print vendor or supplier.",
    tasks: [
      { title: "Collect W-9 and payment terms", priority: "high", due: 2, labels: ["documents"] },
      { title: "Get price lists and turnaround times", due: 4 },
      { title: "Order samples", due: 5 },
      { title: "Review sample quality", priority: "high", due: 12, milestone: true },
      { title: "Add vendor prices to products", due: 14 },
    ],
  },
];

export const planTemplate = (id: string | null | undefined) => PLAN_TEMPLATES.find((template) => template.id === id);

function addDays(day: string, days: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** The rows a template adds to a new plan starting on `startDate` (YYYY-MM-DD). */
export function templateTaskRows(template: PlanTemplate, planId: string, startDate: string, createdBy: string | null) {
  return template.tasks.map((task, index) => ({
    plan_id: planId,
    title: task.title,
    priority: task.priority ?? "medium",
    status: "not_started" as const,
    due_date: typeof task.due === "number" ? addDays(startDate, task.due) : null,
    is_milestone: task.milestone === true,
    labels: task.labels ?? [],
    position: (index + 1) * 1000,
    created_by: createdBy,
  }));
}

/** Task counts for a plan card. `today` is YYYY-MM-DD. */
export function summarizeTasks(tasks: { status: string; due_date: string | null }[], today: string) {
  let done = 0;
  let overdue = 0;
  for (const task of tasks) {
    if (task.status === "complete") done += 1;
    else if (task.due_date && task.due_date < today) overdue += 1;
  }
  return { tasks: tasks.length, done, overdue };
}

/** completed_at to store when a task moves to `status` (keeps an existing stamp). */
export function completedAtFor(status: TaskStatus, previous: string | null, now = new Date().toISOString()) {
  if (status !== "complete") return null;
  return previous ?? now;
}
