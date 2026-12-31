// Who sees what on /checkout/confirmation (app/api/checkout/confirmation).
//
// Square sends every buyer back to /checkout/confirmation?order_id=<uuid>,
// guests included, so the page has to load without a sign-in. Without a
// session that proves the order is theirs, the response is the receipt view
// only: order number, statuses, items and totals, and a masked email. The
// phone number, company, notes and coupon are left out. The order's owner
// (signed in as the buyer, or by the confirmed email the order was placed
// under) and staff get the full record.

export type ConfirmationOrder = {
  id: string;
  order_number: string | null;
  status: string | null;
  payment_status: string | null;
  production_status: string | null;
  customer_email: string | null;
  customer_phone?: string | null;
  company?: string | null;
  subtotal: number | string | null;
  discount_amount: number | string | null;
  total: number | string | null;
  coupon_id?: string | null;
  shipping_method: string | null;
  customer_notes?: string | null;
  created_at: string | null;
  user_id?: string | null;
};

/** "jane.doe@example.com" -> "j•••e@example.com". Anything without an @ is fully masked. */
export function maskEmail(email: string | null | undefined) {
  const value = String(email || "").trim();
  const at = value.lastIndexOf("@");
  if (at < 1) return value ? "•••" : "";
  const local = value.slice(0, at);
  const domain = value.slice(at + 1);
  const shown = local.length <= 2 ? `${local[0]}•••` : `${local[0]}•••${local[local.length - 1]}`;
  return `${shown}@${domain}`;
}

/** May this signed-in user see the whole order? (owner by account or confirmed email, or staff) */
export function canViewFullOrder(
  order: Pick<ConfirmationOrder, "user_id" | "customer_email">,
  viewer: { userId: string; confirmedEmail: string; isStaff: boolean } | null,
) {
  if (!viewer) return false;
  if (viewer.isStaff) return true;
  if (order.user_id && order.user_id === viewer.userId) return true;
  const orderEmail = String(order.customer_email || "").trim().toLowerCase();
  return Boolean(viewer.confirmedEmail && orderEmail && orderEmail === viewer.confirmedEmail);
}

/** The receipt fields a guest holding the link may see. Same shape the page reads, private fields removed. */
export function guestConfirmationView(order: ConfirmationOrder) {
  return {
    id: order.id,
    order_number: order.order_number,
    status: order.status,
    payment_status: order.payment_status,
    production_status: order.production_status,
    customer_email: maskEmail(order.customer_email),
    subtotal: order.subtotal,
    discount_amount: order.discount_amount,
    total: order.total,
    shipping_method: order.shipping_method,
    customer_notes: null,
    created_at: order.created_at,
  };
}

/** The full record for the owner or staff, without the internal user_id. */
export function fullConfirmationView(order: ConfirmationOrder) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { user_id, ...rest } = order;
  return rest;
}
