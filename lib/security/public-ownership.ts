// Who a record from a public (guest-friendly) form belongs to.
//
// Rule: a guest checkout, booking or form submission is linked to an account
// (user_id / customer_id) only when the request carries a valid session token
// for that account. It is never linked by looking up the email that was typed
// in, or a stranger could put orders and appointments into someone else's
// dashboard. Guest records keep customer_email only; the customer dashboard
// shows them to whoever has that CONFIRMED auth email
// (lib/customer-dashboard/server.ts confirmedEmail), so real customers still
// see them.

import type { SupabaseClient } from "@supabase/supabase-js";

import { confirmedEmail } from "@/lib/customer-dashboard/server";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type RequestUser = { id: string; confirmedEmail: string };

type AuthUser = { id?: string; email?: string | null; email_confirmed_at?: string | null };
type AuthLike = { auth: { getUser(token: string): PromiseLike<{ data: { user: AuthUser | null }; error?: unknown }> } };

/** The bearer token on the request, or "". */
export function bearerToken(request: Request) {
  return (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
}

/** The signed-in caller when the request has a valid session token, otherwise null. */
export async function requestUser(request: Request, client: AuthLike): Promise<RequestUser | null> {
  const token = bearerToken(request);
  if (!token) return null;
  try {
    const result = await client.auth.getUser(token);
    const user = result.error ? null : result.data.user;
    if (!user?.id) return null;
    return { id: user.id, confirmedEmail: confirmedEmail(user) };
  } catch {
    return null;
  }
}

/** The signed-in caller's id, or null. */
export async function requestUserId(request: Request, client: AuthLike): Promise<string | null> {
  return (await requestUser(request, client))?.id ?? null;
}

/**
 * The account a record the caller places for themselves (checkout, Wall Studio
 * booking) is attached to: the verified caller, or nobody. The typed email is
 * deliberately not an input; see the note at the top.
 */
export function publicRecordOwner(authUserId: string | null | undefined): string | null {
  return authUserId || null;
}

/**
 * The account a record about the person named in the form (an appointment) is
 * attached to: the verified caller, and only when the form's email is the
 * caller's own confirmed email. Staff booking on a customer's behalf send their
 * own token, so their id must not land on the customer's appointment.
 */
export function publicRecordOwnerForEmail(user: RequestUser | null | undefined, typedEmail: string | null | undefined): string | null {
  const email = String(typedEmail ?? "").trim().toLowerCase();
  if (!user?.id || !email || !user.confirmedEmail) return null;
  return user.confirmedEmail === email ? user.id : null;
}

type OrderRow = { id: string; user_id: string | null; customer_email: string | null };

/**
 * An order id submitted with a public form, kept only when the caller owns that
 * order: the signed-in account it belongs to, or (for a guest order, no account)
 * the same email the order was placed with. Anything else returns null so the
 * form still goes through, just without the link.
 */
export async function verifiedOrderLink(
  db: Pick<SupabaseClient, "from">,
  input: { orderId: unknown; userId: string | null; email: string | null | undefined },
): Promise<string | null> {
  const orderId = String(input.orderId ?? "").trim();
  if (!UUID_RE.test(orderId)) return null;

  const result = await db.from("orders").select("id, user_id, customer_email").eq("id", orderId).maybeSingle();
  const order = (result.error ? null : result.data) as OrderRow | null;
  if (!order) return null;

  if (input.userId && order.user_id === input.userId) return order.id;

  const email = String(input.email ?? "").trim().toLowerCase();
  const orderEmail = String(order.customer_email ?? "").trim().toLowerCase();
  if (!order.user_id && email && orderEmail && email === orderEmail) return order.id;

  return null;
}
