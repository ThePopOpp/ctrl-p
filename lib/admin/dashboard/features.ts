import type { LucideIcon } from "lucide-react";
import { adminNavGroups } from "@/lib/admin/navigation";

// Every admin feature (the sidebar's pages), with a line on what it's for.
// The dashboard's Features panel offers each as a shortcut tile, and the All
// features menu lists them. Built from the sidebar list so the two agree: a
// page added to the sidebar shows up here too (with a generic description).

export type AdminFeature = { href: string; title: string; what: string; group: string; icon: LucideIcon };

const WHAT: Record<string, string> = {
  "/admin": "The command center: KPIs, orders, production and messages.",
  "/admin/analytics": "Traffic, conversion and sales trends.",
  "/admin/pipeline": "Sales opportunities and quotes from inquiry to won.",
  "/admin/orders": "Every order: status, payment, production and detail.",
  "/admin/production-schedule": "Project timelines and the production schedule.",
  "/admin/production": "Jobs on the shop floor, by station and status.",
  "/admin/bookings": "Installs, consultations and other bookings.",
  "/admin/designers": "Designer profiles and design requests.",
  "/admin/payments": "Payments, invoices, payment links and refunds.",
  "/admin/messages": "Customer and internal messages on orders.",
  "/admin/communications": "Calls, texts, email and form submissions.",
  "/admin/customers": "Customer accounts and their history.",
  "/admin/users": "Staff and customer users, roles and access.",
  "/admin/products": "The product catalog, pricing and options.",
  "/admin/wall-studio": "Wall Studio templates, bookings and commerce.",
  "/admin/coupons": "Discount codes and their rules.",
  "/admin/artwork": "Artwork files, file review and proofs.",
  "/admin/shipments": "Shipments, carriers and tracking.",
  "/admin/marketing": "Campaigns, email and social content.",
  "/admin/products/compare": "4over vs B2Sign: the same products from both vendors priced side by side, with publish buttons for the B2Sign drafts.",
  "/admin/design/brands": "Client brand kits: logos, colors and sample words used on product photos and in the designer.",
  "/admin/design/styles": "Design styles: the looks customers can pick in the designer, with their AI recipes and previews.",
  "/admin/reviews": "Real Google reviews: paste, publish and feature them on the site.",
  "/admin/blog": "Blog posts: write, deploy, hide and email.",
  "/admin/agent": "The admin AI agent and its tools.",
  "/admin/settings": "Store, team and integration settings.",
};

export const ADMIN_FEATURES: AdminFeature[] = adminNavGroups.flatMap((group) =>
  group.items.map(([title, icon, href]) => ({ href, title, icon, group: group.label, what: WHAT[href] ?? `Open ${title}.` })),
);

/** Features that make sense as dashboard shortcuts (not the dashboard itself). */
export const SHORTCUT_FEATURES = ADMIN_FEATURES.filter((feature) => feature.href !== "/admin");

export const FEATURE_GROUPS = adminNavGroups.map((group) => group.label);
