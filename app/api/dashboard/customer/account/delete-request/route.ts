import { NextResponse } from "next/server";

import { jsonError } from "@/lib/admin/server-auth";
import { verifyCustomer } from "@/lib/customer-dashboard/server";

// A request to delete the customer's account. Nothing is deleted here: the
// request is recorded for staff (a dashboard message, an admin notification and,
// once migration 20261231000003 is applied, users.deletion_requested_at) and the
// team completes it after checking open orders and balances.
export async function POST(request: Request) {
  const verified = await verifyCustomer(request);
  if (verified.error) return verified.error;
  const { db, actorId, email, fullName } = verified.customer;

  const body = (await request.json().catch(() => ({}))) as { reason?: unknown };
  const reason = String(body.reason ?? "").trim().slice(0, 1000);
  const now = new Date().toISOString();

  const message = await db.from("messages").insert({
    user_id: actorId,
    channel: "dashboard",
    direction: "inbound",
    subject: "Account deletion request",
    body: `${fullName || email || "This customer"} asked us to delete their account (${email}).${reason ? `\n\nReason: ${reason}` : ""}`,
    internal_only: false,
    sent_at: now,
    created_by: actorId,
  });
  if (message.error) return jsonError("We couldn't send your request. Please contact us directly.", 400);

  try {
    await db.from("admin_notifications").insert({
      type: "account_deletion_request",
      title: `Account deletion requested: ${fullName || email}`,
      body: reason || null,
      user_id: actorId,
      meta: { email, requested_at: now },
    });
  } catch { /* non-fatal */ }

  // A convenience flag; the request itself is recorded above, so a missing
  // column (migration not applied yet) or other error doesn't fail the request.
  await db.from("users").update({ deletion_requested_at: now }).eq("id", actorId);

  return NextResponse.json({ ok: true, requested_at: now });
}
