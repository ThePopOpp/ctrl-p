// Shared between the production schedule page and its Items collection:
// the schedule item shape, the option lists and the label / colour helpers.

export type ScheduleItem = {
  source_type?: "schedule" | "appointment";
  id: string;
  order_id: string | null;
  order_item_id: string | null;
  production_job_id: string | null;
  product_id: string | null;
  customer_id: string | null;
  schedule_group_id: string | null;
  project_name: string | null;
  workflow_template_slug: string | null;
  workflow_template_name: string | null;
  hidden_from_schedule: boolean;
  parent_item_id: string | null;
  title: string;
  description: string | null;
  item_type: string;
  phase: string | null;
  status: string;
  priority: string;
  assigned_to_user_id: string | null;
  assigned_department: string | null;
  start_date: string | null;
  start_offset_minutes: number | null;
  end_date: string | null;
  due_date: string | null;
  estimated_duration_days: number | string | null;
  progress_percent: number | null;
  customer_visible: boolean;
  internal_only: boolean;
  is_blocked: boolean;
  blocker_type: string | null;
  blocker_reason: string | null;
  artwork_review_status: string | null;
  proof_status: string | null;
  production_status: string | null;
  sort_order: number | null;
  internal_notes: string | null;
  customer_notes: string | null;
  created_at: string | null;
  updated_at: string | null;
  orders?: {
    id: string;
    order_number: string | null;
    company: string | null;
    customer_email: string | null;
    customer_phone: string | null;
    status: string | null;
    production_status: string | null;
    payment_status: string | null;
    due_at: string | null;
  } | null;
  order_items?: {
    id: string;
    quantity: number | null;
    products?: { id: string; name: string | null; category: string | null } | null;
  } | null;
  products?: { id: string; name: string | null; category: string | null; product_type?: string | null } | null;
  users?: { id: string; full_name: string | null; email: string | null; phone?: string | null; company?: string | null } | null;
  assignee?: { id: string; full_name: string | null; email: string | null; role: string | null } | null;
  production_jobs?: { id: string; status: string | null; station: string | null; due_at: string | null } | null;
  appointment?: BookingAppointment | null;
};

export type BookingAppointment = {
  id: string;
  appointment_type_id: string | null;
  customer_id: string | null;
  assigned_staff_id: string | null;
  related_order_id: string | null;
  related_job_id: string | null;
  title: string;
  customer_first_name: string | null;
  customer_last_name: string | null;
  customer_email: string | null;
  customer_phone: string | null;
  company_name: string | null;
  start_time: string;
  end_time: string;
  timezone: string | null;
  status: string;
  location_type: string;
  customer_notes: string | null;
  internal_notes: string | null;
  booking_appointment_types?: { name: string | null; color: string | null } | null;
};

export const itemTypes = ["phase", "task", "milestone", "approval", "artwork_review", "proof", "production_step", "qc_check", "delivery", "installation", "customer_action"];
export const statuses = ["not_started", "in_progress", "waiting_on_customer", "waiting_on_artwork", "waiting_on_proof_approval", "waiting_on_materials", "waiting_on_vendor", "needs_internal_review", "needs_customer_review", "ready_for_production", "in_production", "quality_check", "completed", "approved", "reopened", "blocked", "on_hold"];
export const priorities = ["low", "normal", "high", "rush", "critical", "blocking_production", "blocking_delivery_install"];
export const phases = ["Intake / Quote", "Artwork / Design", "File Review", "Proofing / Approval", "Materials / Procurement", "Pre-Production", "Print Production", "Fabrication", "Finishing", "Quality Check", "Packaging", "Pickup / Shipping / Delivery", "Installation", "Customer Sign-Off", "Closeout"];
export const departments = ["Design", "Prepress", "Production", "Print", "Embroidery", "Screen Printing", "DTF / DTG", "Vinyl", "Fabrication", "QC", "Shipping", "Install", "Customer Support"];

export function human(value: string | null | undefined) {
  return String(value || "none").replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function formatDate(value: string | null | undefined) {
  if (!value) return "Not set";
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(new Date(`${value}T12:00:00`));
}

export function statusTone(status: string) {
  if (["completed", "approved"].includes(status)) return "border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
  if (["blocked", "on_hold", "reopened"].includes(status)) return "border-red-500/20 bg-red-500/10 text-red-700 dark:text-red-300";
  if (status.startsWith("waiting_on") || status.includes("review")) return "border-amber-500/20 bg-amber-500/10 text-amber-700 dark:text-amber-300";
  if (["in_progress", "ready_for_production", "in_production", "quality_check"].includes(status)) return "border-primary/20 bg-primary/15 text-lime-800 dark:text-lime-200";
  return "border-border bg-secondary text-secondary-foreground";
}

export function priorityTone(priority: string) {
  if (["critical", "blocking_production", "blocking_delivery_install"].includes(priority)) return "border-red-500/20 bg-red-500/10 text-red-700 dark:text-red-300";
  if (["rush", "high"].includes(priority)) return "border-amber-500/20 bg-amber-500/10 text-amber-700 dark:text-amber-300";
  if (priority === "low") return "border-sky-500/20 bg-sky-500/10 text-sky-700 dark:text-sky-300";
  return "border-border bg-secondary text-secondary-foreground";
}

export function itemTypeLabel(item: ScheduleItem) {
  if (item.source_type === "appointment") return "Appointment";
  if (item.item_type === "production_step" && item.assigned_department) return item.assigned_department;
  return human(item.item_type);
}
