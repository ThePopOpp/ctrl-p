import { MessageSquare, MessageSquareQuote, type LucideIcon } from "lucide-react";
import { adminNavGroups, canSeeAdminNavItem, communicationsTabHref } from "@/lib/admin/navigation";
import { CARDS } from "./cards";
import type { AdminCardType } from "./templates";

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
  "/admin/affiliates": "Affiliate program sign-ups from the contact page.",
  "/admin/payments": "Payments, invoices, payment links and refunds.",
  "/admin/communications": "Calls, texts, email, messages, reviews and form submissions.",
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
  "/admin/blog": "Blog posts: write, deploy, hide and email.",
  "/admin/prospects": "Businesses to pitch: find them on Google Places, import a list, work them and add them to the Pipeline.",
  "/admin/media": "Pictures, video and PDFs in storage: upload, organize in folders and copy links for posts and emails.",
  "/admin/plans": "Task boards for big jobs, installs, trade shows and launches, started from print-shop templates.",
  "/admin/reports": "Sales, product, customer, payment and pipeline reports over any dates, with CSV export and saved reports.",
  "/admin/documents": "Private business files: contracts, W-9s, vendor price sheets and policies, with 7-day share links.",
  "/admin/knowledge": "The shop's answers (pricing, turnaround, file setup, policies) for staff and the admin agent.",
  "/admin/agent": "The admin AI agent and its tools.",
  "/admin/settings": "Store, team and integration settings.",
};

// Pages that are tabs of another page now, still offered as their own shortcuts.
const TAB_FEATURES: AdminFeature[] = [
  { href: communicationsTabHref("messages"), title: "Messages", icon: MessageSquare, group: "Main", what: "Customer and internal messages on orders (in Communications)." },
  { href: communicationsTabHref("reviews"), title: "Reviews", icon: MessageSquareQuote, group: "Catalog", what: "Website, Google and App Store reviews: approve, reply and feature them (in Communications)." },
];

export const ADMIN_FEATURES: AdminFeature[] = [
  ...adminNavGroups.flatMap((group) =>
    group.items.map(([title, icon, href]) => ({ href, title, icon, group: group.label, what: WHAT[href] ?? `Open ${title}.` })),
  ),
  ...TAB_FEATURES,
];

/** Features that make sense as dashboard shortcuts (not the dashboard itself). */
export const SHORTCUT_FEATURES = ADMIN_FEATURES.filter((feature) => feature.href !== "/admin");

export const FEATURE_GROUPS = adminNavGroups.map((group) => group.label);

/** The features one role can open (same rule as the sidebar, adminNavGroupsFor). */
export function featuresForRole(role: string | null | undefined) {
  return ADMIN_FEATURES.filter((feature) => canSeeAdminNavItem(role, feature.href));
}

/** A dashboard card is shown only to roles that can open the page behind it. */
export function canSeeCard(role: string | null | undefined, type: AdminCardType) {
  const meta = CARDS[type];
  const target = meta?.access ?? meta?.href;
  return !target || canSeeAdminNavItem(role, target);
}

/** Dashboard shortcut tiles one role can use. */
export function shortcutFeaturesForRole(role: string | null | undefined) {
  return SHORTCUT_FEATURES.filter((feature) => canSeeAdminNavItem(role, feature.href));
}
