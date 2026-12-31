import { describe, expect, it } from "vitest";

import { CALENDAR_STATE_TTL_MS, calendarStateSecret, createCalendarState, readCalendarState } from "@/lib/calendar/oauth-state";
import { canViewFullOrder, fullConfirmationView, guestConfirmationView, maskEmail, type ConfirmationOrder } from "@/lib/checkout/confirmation-access";
import { confirmedEmail, ownOrdersFilter } from "@/lib/customer-dashboard/server";
import { createRateLimiter } from "@/lib/designer/ai-rate-limit";
import { designerCanAccessJob } from "@/lib/designer/designer-dashboard-access";
import { clientAddress, rateLimitResponse } from "@/lib/security/public-rate-limit";

const req = (headers: Record<string, string> = {}) => new Request("https://controlp.io/api/x", { method: "POST", headers });

describe("public rate limit", () => {
  it("keys on the first forwarded address", () => {
    expect(clientAddress(req({ "x-forwarded-for": "1.2.3.4, 10.0.0.1" }))).toBe("1.2.3.4");
    expect(clientAddress(req({ "x-real-ip": "5.6.7.8" }))).toBe("5.6.7.8");
    expect(clientAddress(req())).toBe("unknown");
  });

  it("returns 429 with Retry-After once an address is over the limit (in-memory fallback)", async () => {
    const limiter = { max: 2, windowMs: 60_000, memory: createRateLimiter({ max: 2, windowMs: 60_000 }) };
    const a = req({ "x-forwarded-for": "9.9.9.9" });
    expect(await rateLimitResponse(a, limiter, "x", { now: 0, rpc: null })).toBeNull();
    expect(await rateLimitResponse(a, limiter, "x", { now: 1, rpc: null })).toBeNull();
    const blocked = await rateLimitResponse(a, limiter, "x", { now: 2, rpc: null });
    expect(blocked?.status).toBe(429);
    expect(blocked?.headers.get("Retry-After")).toBe("60");
    expect((await blocked!.json()).error).toMatch(/Too many requests/);
    // Another address is unaffected.
    expect(await rateLimitResponse(req({ "x-forwarded-for": "8.8.8.8" }), limiter, "x", { now: 2, rpc: null })).toBeNull();
  });
});

describe("confirmedEmail", () => {
  it("uses the auth email only once it is confirmed", () => {
    expect(confirmedEmail({ email: " Jane@Example.com ", email_confirmed_at: "2026-01-01T00:00:00Z" })).toBe("jane@example.com");
    expect(confirmedEmail({ email: "jane@example.com", email_confirmed_at: null })).toBe("");
    expect(confirmedEmail({ email: null, email_confirmed_at: "2026-01-01T00:00:00Z" })).toBe("");
    expect(confirmedEmail(null)).toBe("");
  });

  it("an empty email only matches the user's own orders", () => {
    expect(ownOrdersFilter({ actorId: "u1", email: "" })).toBe("user_id.eq.u1");
    expect(ownOrdersFilter({ actorId: "u1", email: "a@b.co" })).toBe('user_id.eq.u1,customer_email.eq."a@b.co"');
  });
});

describe("checkout confirmation access", () => {
  const order: ConfirmationOrder = {
    id: "o1",
    order_number: "CP-1001",
    status: "awaiting_payment",
    payment_status: "pending",
    production_status: "not_started",
    customer_email: "jane.doe@example.com",
    customer_phone: "+14805550100",
    company: "Acme",
    subtotal: 100,
    discount_amount: 0,
    total: 100,
    coupon_id: "c1",
    shipping_method: "pickup",
    customer_notes: "Gate code 1234",
    created_at: "2026-12-31T00:00:00Z",
    user_id: "owner",
  };

  it("masks emails", () => {
    expect(maskEmail("jane.doe@example.com")).toBe("j•••e@example.com");
    expect(maskEmail("jo@example.com")).toBe("j•••@example.com");
    expect(maskEmail("nope")).toBe("•••");
    expect(maskEmail(null)).toBe("");
  });

  it("guests get the receipt view without private fields", () => {
    const view = guestConfirmationView(order) as Record<string, unknown>;
    expect(view.customer_email).toBe("j•••e@example.com");
    expect(view.customer_notes).toBeNull();
    for (const key of ["customer_phone", "company", "coupon_id", "user_id"]) expect(view).not.toHaveProperty(key);
    expect(view.order_number).toBe("CP-1001");
    expect(view.total).toBe(100);
  });

  it("only the owner (account or confirmed email) or staff see the full order", () => {
    expect(canViewFullOrder(order, null)).toBe(false);
    expect(canViewFullOrder(order, { userId: "owner", confirmedEmail: "", isStaff: false })).toBe(true);
    expect(canViewFullOrder(order, { userId: "x", confirmedEmail: "jane.doe@example.com", isStaff: false })).toBe(true);
    expect(canViewFullOrder(order, { userId: "x", confirmedEmail: "other@example.com", isStaff: false })).toBe(false);
    expect(canViewFullOrder(order, { userId: "x", confirmedEmail: "", isStaff: true })).toBe(true);
    expect(canViewFullOrder({ ...order, user_id: null, customer_email: null }, { userId: "x", confirmedEmail: "", isStaff: false })).toBe(false);
    expect(fullConfirmationView(order)).not.toHaveProperty("user_id");
    expect(fullConfirmationView(order).customer_phone).toBe("+14805550100");
  });
});

describe("calendar OAuth state", () => {
  const secret = "test-secret-value";

  it("round-trips the staff user id", () => {
    const state = createCalendarState("staff-1", secret, 1000);
    expect(readCalendarState(state, secret, 1000)).toBe("staff-1");
  });

  it("rejects missing, forged, tampered and expired states", () => {
    const state = createCalendarState("staff-1", secret, 1000);
    expect(readCalendarState(null, secret)).toBeNull();
    expect(readCalendarState("", secret)).toBeNull();
    expect(readCalendarState("abc", secret)).toBeNull();
    expect(readCalendarState(state, "another-secret", 1000)).toBeNull();
    const [body, sig] = state.split(".");
    const forgedBody = Buffer.from(JSON.stringify({ u: "attacker", e: 9e15, n: "x" })).toString("base64url");
    expect(readCalendarState(`${forgedBody}.${sig}`, secret, 1000)).toBeNull();
    expect(readCalendarState(`${body}.${sig}x`, secret, 1000)).toBeNull();
    expect(readCalendarState(state, secret, 1000 + CALENDAR_STATE_TTL_MS + 1)).toBeNull();
  });

  it("refuses to sign without a secret, and picks a server secret", () => {
    expect(() => createCalendarState("staff-1", "")).toThrow();
    expect(readCalendarState(createCalendarState("s", secret), "")).toBeNull();
    expect(calendarStateSecret({ INTEGRATIONS_ENCRYPTION_KEY: "k1", SUPABASE_SERVICE_ROLE_KEY: "k2" })).toBe("k1");
    expect(calendarStateSecret({ SUPABASE_SERVICE_ROLE_KEY: "k2" })).toBe("k2");
    expect(calendarStateSecret({})).toBe("");
  });
});

describe("designer dashboard access", () => {
  it("allows the designer's own jobs and the open design queue only", () => {
    expect(designerCanAccessJob({ assigned_staff_id: "d1", status: "printing" }, "d1")).toBe(true);
    expect(designerCanAccessJob({ assigned_staff_id: "d2", status: "design_needed" }, "d1")).toBe(false);
    expect(designerCanAccessJob({ assigned_staff_id: null, status: "design_needed" }, "d1")).toBe(true);
    expect(designerCanAccessJob({ assigned_staff_id: null, status: "file_check" }, "d1")).toBe(true);
    expect(designerCanAccessJob({ assigned_staff_id: null, status: "printing" }, "d1")).toBe(false);
    expect(designerCanAccessJob(null, "d1")).toBe(false);
    expect(designerCanAccessJob({ assigned_staff_id: null, status: "design_needed" }, "")).toBe(false);
  });
});
