import { NextResponse } from "next/server";

import { jsonError, verifyAdminRequest } from "@/lib/admin/server-auth";

// Wall Studio install requests (ws_bookings) for the admin page. The table's
// RLS only lets a customer read their own rows, so staff read and update them
// here with the service role after the admin check.

const STATUSES = new Set(["requested", "confirmed", "completed", "cancelled"]);
const COLUMNS = "id, ref, user_id, order_id, name, phone, email, address, project_type, notes, preferred_date, time_window, status, created_at";

export async function GET(request: Request) {
  const verified = await verifyAdminRequest(request);
  if (verified.error) return verified.error;

  const result = await verified.adminClient.from("ws_bookings").select(COLUMNS).order("preferred_date", { ascending: false }).limit(500);
  if (result.error) return jsonError(result.error.message, 400);
  return NextResponse.json({ bookings: result.data ?? [] });
}

// PATCH { id, status }: confirm, complete or cancel an install request.
export async function PATCH(request: Request) {
  const verified = await verifyAdminRequest(request);
  if (verified.error) return verified.error;

  const body = (await request.json().catch(() => null)) as { id?: string; status?: string } | null;
  const id = String(body?.id || "").trim();
  const status = String(body?.status || "").trim();
  if (!id) return jsonError("Install request id is required.");
  if (!STATUSES.has(status)) return jsonError("Unsupported install request status.");

  const result = await verified.adminClient.from("ws_bookings").update({ status }).eq("id", id).select(COLUMNS).single();
  if (result.error) return jsonError(result.error.message, 400);

  await verified.adminClient.from("activity_logs").insert({
    actor_id: verified.actorId,
    action: "wall_studio_booking_updated",
    entity_type: "ws_booking",
    entity_id: id,
    details: { status },
  });

  return NextResponse.json({ booking: result.data });
}
