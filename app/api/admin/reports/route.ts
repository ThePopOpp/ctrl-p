import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";

import { runReport, reportSources, type ReportInput, type ReportOrder } from "@/lib/admin/reports/aggregate";
import { REPORTS, reportDef } from "@/lib/admin/reports/definitions";
import { isRange, rangeDates, rangeInstants, safeTimeZone, todayIn } from "@/lib/admin/reports/ranges";
import { loadOrgSettings } from "@/lib/org/settings";
import { jsonError, verifyAdminRequest } from "@/lib/admin/server-auth";
import { FINANCE_ROLES } from "@/lib/rbac/roles";

// Admin -> Reports: runs one report over a date range.
// GET ?kind=sales_by_period&range=90d (or range=custom&since=YYYY-MM-DD&until=YYYY-MM-DD)
// Answers { report, rows, since, until, bucket }. Rows are computed in
// lib/admin/reports/aggregate.ts; CSV export happens in the browser.

export const dynamic = "force-dynamic";

const PAGE = 1000;
const MAX_ROWS = 20_000;

async function fetchAll<T>(build: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < MAX_ROWS; from += PAGE) {
    const { data, error } = await build(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < PAGE) break;
  }
  return out;
}

function chunks<T>(values: T[], size = 200) {
  const out: T[][] = [];
  for (let index = 0; index < values.length; index += size) out.push(values.slice(index, index + size));
  return out;
}

async function loadInput(db: SupabaseClient, sources: (keyof ReportInput)[], from: string, to: string): Promise<ReportInput> {
  const input: ReportInput = {};
  if (sources.includes("orders")) {
    input.orders = await fetchAll<ReportOrder>((a, b) =>
      db.from("orders")
        .select("id, order_number, user_id, status, payment_status, total, subtotal, discount_amount, shipping_cost, tax, coupon_id, company, customer_email, created_at")
        .gte("created_at", from).lt("created_at", to).order("created_at", { ascending: true }).range(a, b));
  }
  const orderIds = (input.orders ?? []).map((order) => order.id);

  if (sources.includes("items") && orderIds.length) {
    input.items = [];
    for (const ids of chunks(orderIds)) {
      const { data, error } = await db.from("order_items").select("order_id, product_id, quantity, line_total, products(name, category)").in("order_id", ids);
      if (error) throw new Error(error.message);
      input.items.push(...((data ?? []) as unknown as NonNullable<ReportInput["items"]>));
    }
  }

  if (sources.includes("payments")) {
    // Payments made in the period, plus every payment on the period's orders (for balances).
    const inPeriod = await fetchAll<NonNullable<ReportInput["payments"]>[number]>((a, b) =>
      db.from("payments").select("id, order_id, method, provider, status, amount, created_at").gte("created_at", from).lt("created_at", to).range(a, b));
    const seen = new Set(inPeriod.map((payment) => payment.id));
    const onOrders: NonNullable<ReportInput["payments"]> = [];
    for (const ids of chunks(orderIds)) {
      const { data, error } = await db.from("payments").select("id, order_id, method, provider, status, amount, created_at").in("order_id", ids);
      if (error) throw new Error(error.message);
      for (const payment of (data ?? []) as NonNullable<ReportInput["payments"]>) if (!seen.has(payment.id)) onOrders.push(payment);
    }
    input.payments = [...inPeriod, ...onOrders];
  }

  if (sources.includes("customers")) {
    const created = await fetchAll<NonNullable<ReportInput["customers"]>[number]>((a, b) =>
      db.from("users").select("id, email, full_name, company, role, created_at").gte("created_at", from).lt("created_at", to).range(a, b));
    const have = new Set(created.map((user) => user.id));
    const missing = Array.from(new Set((input.orders ?? []).map((order) => order.user_id).filter((id): id is string => !!id && !have.has(id))));
    const linked: NonNullable<ReportInput["customers"]> = [];
    for (const ids of chunks(missing)) {
      const { data, error } = await db.from("users").select("id, email, full_name, company, role, created_at").in("id", ids);
      if (error) throw new Error(error.message);
      linked.push(...((data ?? []) as NonNullable<ReportInput["customers"]>));
    }
    input.customers = [...created, ...linked];
  }

  if (sources.includes("opportunities")) {
    input.opportunities = await fetchAll((a, b) =>
      db.from("pipeline_opportunities").select("stage, estimated_value, probability, created_at").gte("created_at", from).lt("created_at", to).range(a, b));
  }

  if (sources.includes("coupons")) {
    const ids = Array.from(new Set((input.orders ?? []).map((order) => order.coupon_id).filter((id): id is string => !!id)));
    input.coupons = [];
    for (const group of chunks(ids)) {
      const { data, error } = await db.from("coupons").select("id, code").in("id", group);
      if (error) throw new Error(error.message);
      input.coupons.push(...((data ?? []) as NonNullable<ReportInput["coupons"]>));
    }
  }
  return input;
}

export async function GET(request: Request) {
  const verified = await verifyAdminRequest(request, FINANCE_ROLES);
  if (verified.error) return verified.error;

  const url = new URL(request.url);
  const def = reportDef(url.searchParams.get("kind")) ?? REPORTS[0];
  const rangeParam = url.searchParams.get("range");
  const range = isRange(rangeParam) ? rangeParam : "90d";
  // Days are counted in the organization's time zone (Settings -> Organization).
  const timeZone = safeTimeZone((await loadOrgSettings({ db: verified.adminClient })).time_zone);
  const { since, until, bucket } = rangeDates(range, todayIn(timeZone), { since: url.searchParams.get("since"), until: url.searchParams.get("until") });
  const { from, to } = rangeInstants(since, until, timeZone);

  try {
    const input = await loadInput(verified.adminClient, reportSources(def.kind), from, to);
    const rows = runReport(def.kind, input, { since, until, bucket, timeZone });
    return NextResponse.json({ report: def, rows, since, until, bucket, range, timeZone });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Couldn't run that report.", 500);
  }
}
