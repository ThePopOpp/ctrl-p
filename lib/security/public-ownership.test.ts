import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { bearerToken, publicRecordOwner, publicRecordOwnerForEmail, requestUser, verifiedOrderLink } from "@/lib/security/public-ownership";

// ── A small stand-in for the Supabase client: records every query and answers
//    from a handler, so the routes can run without a database. ──

type Call = { table: string; op: "select" | "insert" | "update" | "delete"; payload?: unknown; filters: [string, ...unknown[]][] };
type Answer = { data: unknown; error: unknown };
type Users = Record<string, { id: string; email?: string; email_confirmed_at?: string | null }>;

function fakeDb(handler: (call: Call) => Answer = () => ({ data: null, error: null }), users: Users = {}) {
  const calls: Call[] = [];
  const from = (table: string) => {
    const call: Call = { table, op: "select", filters: [] };
    const builder: Record<string, unknown> = {};
    const chain = (name: string) => (...args: unknown[]) => {
      if (name === "insert" || name === "update" || name === "delete") {
        call.op = name;
        call.payload = args[0];
      } else if (name !== "select") {
        call.filters.push([name, ...args]);
      }
      return builder;
    };
    for (const name of ["select", "insert", "update", "delete", "eq", "in", "is", "or", "lt", "gt", "gte", "lte", "ilike", "order", "limit", "contains"]) builder[name] = chain(name);
    const run = () => {
      calls.push(call);
      return Promise.resolve(handler(call));
    };
    builder.maybeSingle = run;
    builder.single = run;
    builder.then = (ok: (v: Answer) => unknown, bad?: (e: unknown) => unknown) => run().then(ok, bad);
    return builder;
  };
  const auth = {
    getUser: vi.fn(async (token: string) => {
      const user = users[token];
      return user ? { data: { user }, error: null } : { data: { user: null }, error: { message: "invalid token" } };
    }),
  };
  return { from, auth, calls, rpc: vi.fn(async () => ({ data: true, error: null })) };
}

let currentDb: ReturnType<typeof fakeDb> = fakeDb();

vi.mock("@supabase/supabase-js", () => ({ createClient: () => currentDb }));
vi.mock("@/lib/security/public-rate-limit", () => ({
  publicFormLimiter: {},
  rateLimitResponse: async () => null,
}));
const sentWallStudio = vi.fn(async (_input: unknown) => undefined);
vi.mock("@/lib/email/wall-studio-emails", () => ({ sendBookingConfirmation: (input: unknown) => sentWallStudio(input) }));
const sentMail = vi.fn(async (_input: unknown) => undefined);
vi.mock("@/lib/email/mailer", () => ({ isEmailConfigured: () => true, sendEmail: (input: unknown) => sentMail(input) }));
vi.mock("@/lib/calendar/integration", () => ({ getActiveCalendarIntegration: async () => null, getFreshToken: async () => null }));
vi.mock("@/lib/calendar/google", () => ({ createGoogleCalendarEvent: async () => null }));
vi.mock("twilio", () => ({ default: () => ({ messages: { create: async () => ({}) } }) }));
vi.mock("@/lib/booking/availability", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/booking/availability")>();
  // Every requested time is "available", so the test exercises the insert.
  return { ...actual, buildAvailabilitySlots: () => [{ start: SLOT_START, end: SLOT_END }] };
});

const SLOT_START = "2027-02-10T17:00:00.000Z";
const SLOT_END = "2027-02-10T17:30:00.000Z";
const ORDER_ID = "11111111-2222-4333-8444-555555555555";

beforeEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "pk";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "sk";
  process.env.ADMIN_NOTIFICATION_EMAIL = "";
  process.env.EMAIL_FROM = "";
  sentWallStudio.mockClear();
  sentMail.mockClear();
});

const post = (url: string, body: unknown, token?: string) =>
  new Request(`https://controlp.io${url}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });

const confirmed = "2026-01-01T00:00:00Z";

// ── The attach rule ──

describe("public record ownership", () => {
  it("reads the bearer token", () => {
    expect(bearerToken(post("/x", {}, "abc"))).toBe("abc");
    expect(bearerToken(post("/x", {}))).toBe("");
  });

  it("only a verified session token identifies the caller", async () => {
    const db = fakeDb(undefined, { good: { id: "u1", email: "Jane@Example.com", email_confirmed_at: confirmed } });
    expect(await requestUser(post("/x", {}, "good"), db)).toEqual({ id: "u1", confirmedEmail: "jane@example.com" });
    expect(await requestUser(post("/x", {}, "forged"), db)).toBeNull();
    expect(await requestUser(post("/x", {}), db)).toBeNull();
    const throwing = { auth: { getUser: () => Promise.reject(new Error("down")) } };
    expect(await requestUser(post("/x", {}, "good"), throwing)).toBeNull();
  });

  it("links records to the signed-in caller only, never by typed email", () => {
    expect(publicRecordOwner("u1")).toBe("u1");
    expect(publicRecordOwner(null)).toBeNull();
    expect(publicRecordOwner(undefined)).toBeNull();
  });

  it("links a booking only when the form's email is the caller's own confirmed email", () => {
    const jane = { id: "u1", confirmedEmail: "jane@example.com" };
    expect(publicRecordOwnerForEmail(jane, " Jane@Example.com ")).toBe("u1");
    // Staff booking on a customer's behalf: not linked to the staff account.
    expect(publicRecordOwnerForEmail(jane, "customer@example.com")).toBeNull();
    // Unconfirmed email: not linked.
    expect(publicRecordOwnerForEmail({ id: "u1", confirmedEmail: "" }, "jane@example.com")).toBeNull();
    expect(publicRecordOwnerForEmail(null, "jane@example.com")).toBeNull();
  });
});

describe("verifiedOrderLink", () => {
  const order = (row: Record<string, unknown> | null) =>
    fakeDb((call) => (call.table === "orders" ? { data: row, error: null } : { data: null, error: null })) as unknown as Pick<SupabaseClient, "from">;

  it("keeps the order for its signed-in owner", async () => {
    const db = order({ id: ORDER_ID, user_id: "u1", customer_email: "jane@example.com" });
    expect(await verifiedOrderLink(db, { orderId: ORDER_ID, userId: "u1", email: "" })).toBe(ORDER_ID);
  });

  it("keeps a guest order when the email matches", async () => {
    const db = order({ id: ORDER_ID, user_id: null, customer_email: "Jane@Example.com" });
    expect(await verifiedOrderLink(db, { orderId: ORDER_ID, userId: null, email: "jane@example.com" })).toBe(ORDER_ID);
  });

  it("drops the order otherwise", async () => {
    const guest = order({ id: ORDER_ID, user_id: null, customer_email: "jane@example.com" });
    expect(await verifiedOrderLink(guest, { orderId: ORDER_ID, userId: null, email: "eve@example.com" })).toBeNull();
    expect(await verifiedOrderLink(guest, { orderId: ORDER_ID, userId: null, email: "" })).toBeNull();
    const owned = order({ id: ORDER_ID, user_id: "u1", customer_email: "jane@example.com" });
    // Someone else's account order: the email alone is not enough.
    expect(await verifiedOrderLink(owned, { orderId: ORDER_ID, userId: "u2", email: "jane@example.com" })).toBeNull();
    expect(await verifiedOrderLink(order(null), { orderId: ORDER_ID, userId: "u1", email: "jane@example.com" })).toBeNull();
    expect(await verifiedOrderLink(guest, { orderId: "not-a-uuid", userId: null, email: "jane@example.com" })).toBeNull();
    expect(await verifiedOrderLink(guest, { orderId: undefined, userId: null, email: "jane@example.com" })).toBeNull();
  });
});

// ── Routes ──

describe("POST /api/wall-studio/bookings", () => {
  const booking = (extra: Record<string, unknown> = {}) => ({
    name: "Jane",
    phone: "4805550100",
    email: "jane@example.com",
    address: "1 Main St",
    preferred_date: "2099-01-15",
    time_window: "8–11 AM",
    ...extra,
  });

  function db(orderRow: Record<string, unknown> | null, users: Users = {}) {
    return fakeDb((call) => {
      if (call.table === "orders") return { data: orderRow, error: null };
      if (call.table === "ws_bookings" && call.op === "insert") return { data: { ref: "IN-123456" }, error: null };
      return { data: null, error: null };
    }, users);
  }
  const inserted = (d: ReturnType<typeof fakeDb>) => d.calls.find((c) => c.table === "ws_bookings" && c.op === "insert")?.payload as Record<string, unknown>;

  it("ignores an order_id the caller doesn't own, but still books", async () => {
    currentDb = db({ id: ORDER_ID, user_id: "someone-else", customer_email: "victim@example.com" });
    const { POST } = await import("@/app/api/wall-studio/bookings/route");
    const res = await POST(post("/api/wall-studio/bookings", booking({ order_id: ORDER_ID })));
    expect(res?.status).toBe(200);
    expect(inserted(currentDb)).toMatchObject({ order_id: null, user_id: null, email: "jane@example.com" });
    expect(sentWallStudio).toHaveBeenCalledTimes(1);
  });

  it("ignores an order_id that doesn't exist", async () => {
    currentDb = db(null);
    const { POST } = await import("@/app/api/wall-studio/bookings/route");
    const res = await POST(post("/api/wall-studio/bookings", booking({ order_id: ORDER_ID })));
    expect(res?.status).toBe(200);
    expect(inserted(currentDb).order_id).toBeNull();
  });

  it("keeps the order_id for a guest order placed with the same email", async () => {
    currentDb = db({ id: ORDER_ID, user_id: null, customer_email: "jane@example.com" });
    const { POST } = await import("@/app/api/wall-studio/bookings/route");
    await POST(post("/api/wall-studio/bookings", booking({ order_id: ORDER_ID })));
    expect(inserted(currentDb)).toMatchObject({ order_id: ORDER_ID, user_id: null });
  });

  it("keeps the order_id for the signed-in owner", async () => {
    currentDb = db({ id: ORDER_ID, user_id: "u1", customer_email: "other@example.com" }, { tok: { id: "u1", email: "jane@example.com", email_confirmed_at: confirmed } });
    const { POST } = await import("@/app/api/wall-studio/bookings/route");
    await POST(post("/api/wall-studio/bookings", booking({ order_id: ORDER_ID }), "tok"));
    expect(inserted(currentDb)).toMatchObject({ order_id: ORDER_ID, user_id: "u1" });
  });

  it("a forged token leaves the booking as a guest record", async () => {
    currentDb = db({ id: ORDER_ID, user_id: "u1", customer_email: "jane@example.com" });
    const { POST } = await import("@/app/api/wall-studio/bookings/route");
    await POST(post("/api/wall-studio/bookings", booking({ order_id: ORDER_ID }), "forged"));
    expect(inserted(currentDb)).toMatchObject({ order_id: null, user_id: null });
  });
});

describe("POST /api/booking/appointments", () => {
  const form = { appointment_type_id: "type-1", start_time: SLOT_START, first_name: "Jane", last_name: "Doe", email: "Jane@Example.com", phone: "", email_consent: true };

  function db(users: Users = {}) {
    return fakeDb((call) => {
      if (call.table === "booking_appointment_types") {
        return { data: { id: "type-1", name: "Consult", slug: "consult", description: "", duration_minutes: 30, location_type: "in_person", meeting_url: null }, error: null };
      }
      if (call.table === "users") return { data: { id: "existing-account" }, error: null };
      if (call.table === "booking_appointments" && call.op === "insert") return { data: { id: "appt-1", title: "Consult", start_time: SLOT_START, end_time: SLOT_END, status: "confirmed" }, error: null };
      if (call.table === "booking_notifications" && call.op === "insert") {
        return { data: (call.payload as Record<string, unknown>[]).map((n, i) => ({ id: `n${i}`, ...n })), error: null };
      }
      return { data: [], error: null };
    }, users);
  }
  const inserted = (d: ReturnType<typeof fakeDb>) => d.calls.find((c) => c.table === "booking_appointments" && c.op === "insert")?.payload as Record<string, unknown>;

  it("a guest booking is not attached to the account that owns the typed email", async () => {
    currentDb = db();
    const { POST } = await import("@/app/api/booking/appointments/route");
    const res = await POST(post("/api/booking/appointments", form));
    expect(res?.status).toBe(200);
    expect(inserted(currentDb)).toMatchObject({ user_id: null, customer_id: null, customer_email: "jane@example.com" });
    expect(currentDb.calls.some((c) => c.table === "users")).toBe(false);
    // The confirmation email still goes out.
    expect(sentMail).toHaveBeenCalledWith(expect.objectContaining({ to: "jane@example.com" }));
  });

  it("a signed-in customer booking for themselves is attached to their account", async () => {
    currentDb = db({ tok: { id: "u1", email: "jane@example.com", email_confirmed_at: confirmed } });
    const { POST } = await import("@/app/api/booking/appointments/route");
    await POST(post("/api/booking/appointments", form, "tok"));
    expect(inserted(currentDb)).toMatchObject({ user_id: "u1", customer_id: "u1" });
  });

  it("staff booking for a customer (their own token, another email) stays a guest record", async () => {
    currentDb = db({ staff: { id: "staff-1", email: "staff@controlp.io", email_confirmed_at: confirmed } });
    const { POST } = await import("@/app/api/booking/appointments/route");
    await POST(post("/api/booking/appointments", form, "staff"));
    expect(inserted(currentDb)).toMatchObject({ user_id: null, customer_id: null, customer_email: "jane@example.com" });
  });
});

describe("public routes don't link accounts by typed email", () => {
  const routes = [
    "app/api/checkout/order/route.ts",
    "app/api/booking/appointments/route.ts",
    "app/api/wall-studio/bookings/route.ts",
    "app/api/designer-bookings/route.ts",
    "app/api/digital-cards/leads/route.ts",
    "app/api/contact/route.ts",
  ];
  it.each(routes)("%s has no users-by-email lookup", (file) => {
    const source = readFileSync(resolve(__dirname, "../..", file), "utf8");
    expect(source).not.toMatch(/from\("users"\)[\s\S]{0,120}\.(eq|ilike)\("email"/);
  });
});
