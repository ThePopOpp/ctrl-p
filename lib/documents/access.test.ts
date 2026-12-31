import { describe, expect, it } from "vitest";

import { canViewDocument } from "./access";
import { invoicePagePath, quotePagePath } from "./paths";

const owner = { userIds: ["u-owner", null], emails: ["Guest@Example.com", null] };

describe("document access", () => {
  it("lets staff open any document", () => {
    expect(canViewDocument({ userId: "u-staff", confirmedEmail: null, isStaff: true }, owner)).toBe(true);
  });

  it("lets the order's owner open it", () => {
    expect(canViewDocument({ userId: "u-owner", confirmedEmail: null, isStaff: false }, owner)).toBe(true);
  });

  it("lets a guest checkout's customer in only with a confirmed matching email", () => {
    expect(canViewDocument({ userId: "u-new", confirmedEmail: "guest@example.com", isStaff: false }, owner)).toBe(true);
    expect(canViewDocument({ userId: "u-new", confirmedEmail: null, isStaff: false }, owner)).toBe(false);
  });

  it("refuses everyone else", () => {
    expect(canViewDocument({ userId: "u-other", confirmedEmail: "other@example.com", isStaff: false }, owner)).toBe(false);
    expect(canViewDocument({ userId: "u-other", confirmedEmail: "", isStaff: false }, { userIds: [null], emails: ["", null] })).toBe(false);
  });

  it("builds the sign-in viewer paths", () => {
    expect(invoicePagePath("abc")).toBe("/documents/invoice/abc");
    expect(invoicePagePath("abc", "receipt")).toBe("/documents/invoice/abc?kind=receipt");
    expect(invoicePagePath("abc", "invoice", true)).toBe("/documents/invoice/abc?autoprint=1");
    expect(quotePagePath("q1")).toBe("/documents/quote/q1");
    expect(quotePagePath("q1", true)).toBe("/documents/quote/q1?autoprint=1");
  });
});

describe("old direct links", () => {
  it("sends a browser without a token to the viewer page, keeping the query", async () => {
    const { redirectBrowserToViewer } = await import("./access");
    const res = redirectBrowserToViewer(new Request("https://controlp.io/api/payments/x/document?kind=receipt", { headers: { accept: "text/html,*/*" } }), "/documents/invoice/x");
    expect(res?.status).toBe(307);
    expect(res?.headers.get("location")).toBe("/documents/invoice/x?kind=receipt");
  });

  it("leaves token (API) requests alone", async () => {
    const { redirectBrowserToViewer } = await import("./access");
    expect(redirectBrowserToViewer(new Request("https://controlp.io/api/quotes/x/document", { headers: { accept: "text/html", authorization: "Bearer t" } }), "/documents/quote/x")).toBeNull();
    expect(redirectBrowserToViewer(new Request("https://controlp.io/api/quotes/x/document", { headers: { accept: "*/*" } }), "/documents/quote/x")).toBeNull();
  });
});
