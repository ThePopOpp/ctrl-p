import { NextResponse } from "next/server";

import { jsonError } from "@/lib/admin/server-auth";
import { UUID_RE, isMissingSchema, verifyCustomer } from "@/lib/customer-dashboard/server";

// The customer's address book (public.addresses, initial schema). Every query
// is scoped to the signed-in customer's user_id.

const SELECT = "id, label, full_name, company, line1, line2, city, state, zip, country, is_default_shipping, is_default_billing, created_at";

type AddressBody = {
  id?: string;
  label?: unknown;
  full_name?: unknown;
  company?: unknown;
  line1?: unknown;
  line2?: unknown;
  city?: unknown;
  state?: unknown;
  zip?: unknown;
  country?: unknown;
  is_default_shipping?: unknown;
  is_default_billing?: unknown;
};

const text = (v: unknown, max = 120) => String(v ?? "").trim().slice(0, max);

function clean(body: AddressBody) {
  const row = {
    label: text(body.label, 60) || null,
    full_name: text(body.full_name),
    company: text(body.company) || null,
    line1: text(body.line1, 200),
    line2: text(body.line2, 200) || null,
    city: text(body.city, 80),
    state: text(body.state, 40),
    zip: text(body.zip, 20),
    country: (text(body.country, 2) || "US").toUpperCase(),
    is_default_shipping: body.is_default_shipping === true,
    is_default_billing: body.is_default_billing === true,
  };
  const missing = (["full_name", "line1", "city", "state", "zip"] as const).filter((k) => !row[k]);
  return { row, missing };
}

const unavailable = () => NextResponse.json({ addresses: [], unavailable: true });

export async function GET(request: Request) {
  const verified = await verifyCustomer(request);
  if (verified.error) return verified.error;
  const result = await verified.customer.db
    .from("addresses")
    .select(SELECT)
    .eq("user_id", verified.customer.actorId)
    .order("created_at", { ascending: true });
  if (isMissingSchema(result.error)) return unavailable();
  if (result.error) return jsonError(result.error.message, 400);
  return NextResponse.json({ addresses: result.data ?? [] });
}

/** Clear the other defaults when this address becomes the default. */
async function clearDefaults(db: NonNullable<Awaited<ReturnType<typeof verifyCustomer>>["customer"]>["db"], userId: string, keepId: string, row: { is_default_shipping: boolean; is_default_billing: boolean }) {
  if (row.is_default_shipping) await db.from("addresses").update({ is_default_shipping: false }).eq("user_id", userId).neq("id", keepId);
  if (row.is_default_billing) await db.from("addresses").update({ is_default_billing: false }).eq("user_id", userId).neq("id", keepId);
}

export async function POST(request: Request) {
  const verified = await verifyCustomer(request);
  if (verified.error) return verified.error;
  const { db, actorId } = verified.customer;

  const body = (await request.json().catch(() => ({}))) as AddressBody;
  const { row, missing } = clean(body);
  if (missing.length) return jsonError(`Please fill in: ${missing.map((m) => m.replace("_", " ")).join(", ")}.`);

  const count = await db.from("addresses").select("id", { count: "exact", head: true }).eq("user_id", actorId);
  if (isMissingSchema(count.error)) return jsonError("Saved addresses aren't available yet.", 501);
  if ((count.count ?? 0) >= 25) return jsonError("You can save up to 25 addresses.");
  // The first address becomes the default for both.
  if (!count.count) {
    row.is_default_shipping = true;
    row.is_default_billing = true;
  }

  const result = await db.from("addresses").insert({ ...row, user_id: actorId }).select(SELECT).single();
  if (result.error) return jsonError(result.error.message, 400);
  await clearDefaults(db, actorId, result.data.id, row);
  return NextResponse.json({ address: result.data });
}

export async function PATCH(request: Request) {
  const verified = await verifyCustomer(request);
  if (verified.error) return verified.error;
  const { db, actorId } = verified.customer;

  const body = (await request.json().catch(() => ({}))) as AddressBody;
  const id = text(body.id, 40);
  if (!UUID_RE.test(id)) return jsonError("Address not found.", 404);
  const { row, missing } = clean(body);
  if (missing.length) return jsonError(`Please fill in: ${missing.map((m) => m.replace("_", " ")).join(", ")}.`);

  const result = await db.from("addresses").update(row).eq("id", id).eq("user_id", actorId).select(SELECT).maybeSingle();
  if (result.error) return jsonError(result.error.message, 400);
  if (!result.data) return jsonError("Address not found.", 404);
  await clearDefaults(db, actorId, id, row);
  return NextResponse.json({ address: result.data });
}

export async function DELETE(request: Request) {
  const verified = await verifyCustomer(request);
  if (verified.error) return verified.error;
  const id = new URL(request.url).searchParams.get("id") || "";
  if (!UUID_RE.test(id)) return jsonError("Address not found.", 404);
  const result = await verified.customer.db.from("addresses").delete().eq("id", id).eq("user_id", verified.customer.actorId);
  if (result.error) return jsonError(result.error.message, 400);
  return NextResponse.json({ ok: true });
}
