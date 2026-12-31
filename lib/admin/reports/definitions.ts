// The reports in Admin -> Reports (ported from Redial's report list and
// adapted to a print shop). Each is computed in lib/admin/reports/aggregate.ts
// from orders, order items, payments, customers and pipeline rows; columns say
// how to show and export each field. Money is in dollars.

export type ColumnFormat = "text" | "count" | "money" | "percent" | "date";
export type ReportColumn = { key: string; label: string; format: ColumnFormat };
export type ReportKind =
  | "sales_by_period"
  | "sales_by_product"
  | "sales_by_category"
  | "top_customers"
  | "order_status"
  | "payments_by_method"
  | "unpaid_orders"
  | "new_customers"
  | "pipeline_by_stage"
  | "coupon_usage";

export type ReportDef = { kind: ReportKind; title: string; group: string; description: string; columns: ReportColumn[] };
export type ReportRow = Record<string, string | number | null>;

export const REPORTS: ReportDef[] = [
  {
    kind: "sales_by_period", title: "Sales over time", group: "Sales",
    description: "Booked orders (not drafts, quotes or cancelled) placed in the period, by day or month.",
    columns: [
      { key: "period", label: "Period", format: "text" },
      { key: "orders", label: "Orders", format: "count" },
      { key: "revenue", label: "Revenue", format: "money" },
      { key: "avg_order", label: "Avg. order", format: "money" },
      { key: "discounts", label: "Discounts", format: "money" },
      { key: "shipping", label: "Shipping", format: "money" },
      { key: "tax", label: "Tax", format: "money" },
    ],
  },
  {
    kind: "sales_by_product", title: "Sales by product", group: "Sales",
    description: "Units and revenue per product on booked orders placed in the period.",
    columns: [
      { key: "product", label: "Product", format: "text" },
      { key: "category", label: "Category", format: "text" },
      { key: "orders", label: "Orders", format: "count" },
      { key: "units", label: "Units", format: "count" },
      { key: "revenue", label: "Revenue", format: "money" },
      { key: "share", label: "Share", format: "percent" },
    ],
  },
  {
    kind: "sales_by_category", title: "Sales by category", group: "Sales",
    description: "Units and revenue per product category on booked orders placed in the period.",
    columns: [
      { key: "category", label: "Category", format: "text" },
      { key: "orders", label: "Orders", format: "count" },
      { key: "units", label: "Units", format: "count" },
      { key: "revenue", label: "Revenue", format: "money" },
      { key: "share", label: "Share", format: "percent" },
    ],
  },
  {
    kind: "top_customers", title: "Top customers", group: "Customers",
    description: "Customers ranked by revenue on booked orders placed in the period.",
    columns: [
      { key: "customer", label: "Customer", format: "text" },
      { key: "email", label: "Email", format: "text" },
      { key: "orders", label: "Orders", format: "count" },
      { key: "revenue", label: "Revenue", format: "money" },
      { key: "avg_order", label: "Avg. order", format: "money" },
      { key: "last_order", label: "Last order", format: "date" },
    ],
  },
  {
    kind: "new_customers", title: "New customers", group: "Customers",
    description: "Customer accounts created in the period, and how many of them ordered.",
    columns: [
      { key: "period", label: "Period", format: "text" },
      { key: "signups", label: "New accounts", format: "count" },
      { key: "ordered", label: "Placed an order", format: "count" },
      { key: "conversion", label: "Conversion", format: "percent" },
    ],
  },
  {
    kind: "order_status", title: "Orders by status", group: "Operations",
    description: "Every order placed in the period (quotes and drafts too), by its current status.",
    columns: [
      { key: "status", label: "Status", format: "text" },
      { key: "orders", label: "Orders", format: "count" },
      { key: "value", label: "Value", format: "money" },
      { key: "share", label: "Share", format: "percent" },
    ],
  },
  {
    kind: "unpaid_orders", title: "Unpaid balances", group: "Money",
    description: "Booked orders placed in the period that aren't fully paid, with what's still owed.",
    columns: [
      { key: "order", label: "Order", format: "text" },
      { key: "customer", label: "Customer", format: "text" },
      { key: "placed", label: "Placed", format: "date" },
      { key: "payment_status", label: "Payment", format: "text" },
      { key: "total", label: "Total", format: "money" },
      { key: "paid", label: "Paid", format: "money" },
      { key: "balance", label: "Balance", format: "money" },
    ],
  },
  {
    kind: "payments_by_method", title: "Payments by method", group: "Money",
    description: "Payments recorded in the period, by method, with refunds.",
    columns: [
      { key: "method", label: "Method", format: "text" },
      { key: "payments", label: "Payments", format: "count" },
      { key: "collected", label: "Collected", format: "money" },
      { key: "refunded", label: "Refunded", format: "money" },
      { key: "net", label: "Net", format: "money" },
    ],
  },
  {
    kind: "coupon_usage", title: "Coupon usage", group: "Money",
    description: "Booked orders placed in the period with a discount, by coupon.",
    columns: [
      { key: "coupon", label: "Coupon", format: "text" },
      { key: "orders", label: "Orders", format: "count" },
      { key: "discounts", label: "Discount given", format: "money" },
      { key: "revenue", label: "Order revenue", format: "money" },
    ],
  },
  {
    kind: "pipeline_by_stage", title: "Pipeline by stage", group: "Sales",
    description: "Opportunities added in the period, by the stage they're in now. Weighted = value x probability.",
    columns: [
      { key: "stage", label: "Stage", format: "text" },
      { key: "opportunities", label: "Opportunities", format: "count" },
      { key: "value", label: "Value", format: "money" },
      { key: "weighted", label: "Weighted", format: "money" },
    ],
  },
];

export const reportDef = (kind: string | null | undefined) => REPORTS.find((report) => report.kind === kind);

export type SavedReport = {
  id: string;
  name: string;
  kind: string;
  range: string;
  since: string | null;
  until: string | null;
  shared: boolean;
  created_by: string | null;
  created_at?: string;
};
