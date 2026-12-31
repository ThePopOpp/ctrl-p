import { NextResponse } from "next/server";

import { jsonError } from "@/lib/admin/server-auth";
import { ownOrdersFilter, verifyCustomer } from "@/lib/customer-dashboard/server";

// Extra rows for the customer's History timeline that the main dashboard
// payload (/api/dashboard/customer) doesn't include: order status changes and
// refunds. Everything else on the timeline comes from that payload.
export async function GET(request: Request) {
  const verified = await verifyCustomer(request);
  if (verified.error) return verified.error;
  const { db } = verified.customer;

  const ordersResult = await db.from("orders").select("id").or(ownOrdersFilter(verified.customer)).order("created_at", { ascending: false }).limit(100);
  if (ordersResult.error) return jsonError(ordersResult.error.message, 400);
  const orderIds = (ordersResult.data ?? []).map((o) => o.id as string);
  if (!orderIds.length) return NextResponse.json({ statusHistory: [], refunds: [] });

  const [history, refunds] = await Promise.all([
    db
      .from("order_status_history")
      .select("id, order_id, previous_status, new_status, previous_production_status, new_production_status, note, created_at")
      .in("order_id", orderIds)
      .order("created_at", { ascending: false })
      .limit(300),
    db.from("refunds").select("id, order_id, amount, status, created_at").in("order_id", orderIds).order("created_at", { ascending: false }).limit(100),
  ]);

  // Staff notes on status changes are internal; the customer sees the change only.
  const statusHistory = (history.error ? [] : history.data ?? []).map((h) => ({ ...h, note: null }));
  return NextResponse.json({ statusHistory, refunds: refunds.error ? [] : refunds.data ?? [] });
}
