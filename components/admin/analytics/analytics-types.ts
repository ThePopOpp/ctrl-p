// What GET /api/admin/analytics returns. Money fields are only present for
// FINANCE_ROLES (owners and admins); everyone else gets null.

export type PerformanceTier = "top" | "selling" | "slowing" | "interest" | "idle";

export type ProductPerformance = {
  id: string;
  name: string;
  sku: string | null;
  slug: string | null;
  category: string;
  status: string | null;
  active: boolean;
  image_url: string | null;
  created_at: string | null;
  /** Orders (not quotes, cancelled or refunded) with this product. */
  orders: number;
  units: number;
  /** Units ordered in the last 90 days. */
  units_90d: number;
  /** Units ordered in the 90 days before that. */
  units_prev_90d: number;
  /** Quote requests that include this product. */
  quotes: number;
  /** Sum of line totals on those orders. FINANCE_ROLES only. */
  revenue: number | null;
  /** Successful AI designs customers generated in the designer (ai_mockups kind ai_design). */
  ai_designs: number;
  /** Successful AI mockups of a customer's design on this product (kind customer_mockup). */
  ai_mockups: number;
  drafts: number;
  /** Drafts that became part of an order. */
  drafts_ordered: number;
  reviews: number;
  /** Average approved review rating, 1 to 5. */
  rating: number | null;
  first_ordered_at: string | null;
  last_ordered_at: string | null;
  tier: PerformanceTier;
};

export type AnalyticsSummary = {
  /** Orders that count as sales (not quotes, cancelled or refunded). */
  orders: number;
  orders_30d: number;
  quotes: number;
  /** Paid payment records. FINANCE_ROLES only. */
  revenue: number | null;
  revenue_30d: number | null;
  /** Average order value (order totals / orders). FINANCE_ROLES only. */
  aov: number | null;
  jobs: number | null;
  active_jobs: number | null;
  messages: number | null;
  unread_messages: number | null;
  new_customers_30d: number | null;
  ai_designs_30d: number | null;
  drafts_30d: number | null;
  card_views_30d: number | null;
  card_leads_30d: number | null;
};

export type AnalyticsResponse = {
  finance: boolean;
  summary: AnalyticsSummary;
  products: ProductPerformance[];
  /** Set when a table couldn't be read or hit the row cap; the page still shows what loaded. */
  warnings: string[];
  generated_at: string;
};
