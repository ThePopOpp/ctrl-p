import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

import { getServerSupabaseConfig, jsonError } from "@/lib/admin/server-auth";
import { canViewFullOrder, fullConfirmationView, guestConfirmationView, type ConfirmationOrder } from "@/lib/checkout/confirmation-access";
import { confirmedEmail, UUID_RE } from "@/lib/customer-dashboard/server";
import { ADMIN_CONSOLE_ROLES } from "@/lib/rbac/roles";

// GET /api/checkout/confirmation?order_id=<uuid>
// Square returns every buyer here, guests included, so no sign-in is required.
// Without a session that owns the order, only the receipt view is returned
// (lib/checkout/confirmation-access): no phone, company, notes or coupon, and a
// masked email. The buyer (or staff) sending their Bearer token gets the full order.
export async function GET(request: Request) {
  const config = getServerSupabaseConfig();
  if (config.error) return config.error;

  const url = new URL(request.url);
  const orderId = (url.searchParams.get("order_id") || "").trim();
  if (!orderId) return jsonError("order_id is required.", 400);
  if (!UUID_RE.test(orderId)) return jsonError("Order not found.", 404);

  const db = createClient(config.supabaseUrl, config.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const orderResult = await db
    .from("orders")
    .select("id, order_number, status, payment_status, production_status, customer_email, customer_phone, company, subtotal, discount_amount, total, coupon_id, shipping_method, customer_notes, created_at, user_id")
    .eq("id", orderId)
    .maybeSingle();

  if (orderResult.error) return jsonError("Could not load the order.", 400);
  if (!orderResult.data) return jsonError("Order not found.", 404);

  const order = orderResult.data as ConfirmationOrder;

  // Optional session: the buyer or staff see the whole order.
  let viewer: { userId: string; confirmedEmail: string; isStaff: boolean } | null = null;
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (token) {
    const auth = await db.auth.getUser(token).catch(() => null);
    const user = auth?.data.user;
    if (user?.id) {
      const profile = await db.from("users").select("role, status, deleted_at").eq("id", user.id).maybeSingle();
      const p = profile.data as { role: string | null; status: string | null; deleted_at: string | null } | null;
      const isStaff = !!p && !p.deleted_at && p.status === "active" && (ADMIN_CONSOLE_ROLES as readonly string[]).includes(String(p.role));
      viewer = { userId: user.id, confirmedEmail: confirmedEmail(user), isStaff };
    }
  }

  const [itemsResult, paymentsResult] = await Promise.all([
    db
      .from("order_items")
      .select("id, quantity, unit_price, line_total, products(id, name, sku, category)")
      .eq("order_id", orderId),
    db
      .from("payments")
      .select("id, status, amount, provider, method, payment_link_url, created_at")
      .eq("order_id", orderId)
      .order("created_at", { ascending: false })
      .limit(1),
  ]);

  const view = canViewFullOrder(order, viewer) ? fullConfirmationView(order) : guestConfirmationView(order);

  return NextResponse.json(
    {
      order: {
        ...view,
        items: itemsResult.data ?? [],
        payment: paymentsResult.data?.[0] ?? null,
      },
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
