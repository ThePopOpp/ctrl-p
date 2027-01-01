import { describe, expect, it } from "vitest";

import {
  acceptsFiles,
  checkUpload,
  CONTACT_FORM_TYPES,
  CONTACT_FORMS,
  detailLabel,
  MAX_FILE_BYTES,
  officeLinks,
  OFFICES,
  safeFileName,
  validateContact,
} from "@/lib/contact/forms";

const person = { first_name: " Ada ", last_name: "Lovelace", email: "ADA@Example.com", phone: "(480) 555-0100" };

describe("contact form specs", () => {
  it("has four forms, each with the shared name fields and one required message", () => {
    expect(CONTACT_FORM_TYPES).toEqual(["new_client", "existing_client", "affiliate", "designer"]);
    for (const t of CONTACT_FORM_TYPES) {
      const keys = CONTACT_FORMS[t].fields.map((f) => f.key);
      expect(keys.slice(0, 4)).toEqual(["first_name", "last_name", "email", "phone"]);
      expect(new Set(keys).size).toBe(keys.length);
      expect(CONTACT_FORMS[t].fields.find((f) => f.key === "message")?.required).toBe(true);
    }
  });

  it("takes files on every form but the affiliate one", () => {
    expect(acceptsFiles("new_client")).toBe(true);
    expect(acceptsFiles("designer")).toBe(true);
    expect(acceptsFiles("affiliate")).toBe(false);
  });

  it("labels stored detail keys", () => {
    expect(detailLabel("project_types")).toBe("What do you need?");
    expect(detailLabel("partner_type")).toBe("Partner type");
    expect(detailLabel("some_old_key")).toBe("Some old key");
  });
});

describe("validateContact", () => {
  it("rejects an unknown form type", () => {
    expect(validateContact("sales", person).ok).toBe(false);
  });

  it("cleans a new-client request and keeps extra answers in details", () => {
    const r = validateContact("new_client", {
      ...person,
      company: "Lovelace Bakery",
      project_types: ["Banners", "Signs", "Banners"],
      budget: "$500 – $2,000",
      needed_by: "2027-02-14",
      message: " Grand opening banner ",
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value).toMatchObject({ first_name: "Ada", email: "ada@example.com", company: "Lovelace Bakery", message: "Grand opening banner" });
    expect(r.value.details).toMatchObject({ project_types: ["Banners", "Signs"], budget: "$500 – $2,000", needed_by: "2027-02-14" });
    expect(r.value.details).not.toHaveProperty("email");
    expect(r.value.subject).toBe("New client · Banners, Signs · Lovelace Bakery");
  });

  it("requires the required fields", () => {
    const r = validateContact("existing_client", { first_name: "Ada" });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(Object.keys(r.errors).sort()).toEqual(["email", "last_name", "message", "request_type"]);
  });

  it("refuses options that aren't offered and malformed values", () => {
    const r = validateContact("affiliate", {
      ...person,
      email: "not-an-email",
      website: "javascript:alert(1)",
      partner_type: "Emperor",
      audience: ["Small businesses", "Aliens"],
      message: "hi",
    });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(Object.keys(r.errors).sort()).toEqual(["audience", "email", "partner_type", "website"]);
  });

  it("requires a portfolio link from designers", () => {
    const r = validateContact("designer", { ...person, message: "I design signs." });
    expect(r.ok).toBe(false);
    const ok = validateContact("designer", { ...person, portfolio_url: "https://ada.design", message: "I design signs." });
    expect(ok.ok).toBe(true);
  });

  it("caps long text", () => {
    const r = validateContact("new_client", { ...person, message: "x".repeat(4001) });
    expect(r.ok).toBe(false);
  });
});

describe("uploads", () => {
  it("accepts print files and refuses others", () => {
    expect(checkUpload("logo.AI", 1000)).toBeNull();
    expect(checkUpload("proof.pdf", MAX_FILE_BYTES)).toBeNull();
    expect(checkUpload("run.exe", 1000)).toMatch(/isn't accepted/);
    expect(checkUpload("big.pdf", MAX_FILE_BYTES + 1)).toMatch(/10 MB/);
    expect(checkUpload("empty.png", 0)).toMatch(/empty/);
  });

  it("makes storage-safe names", () => {
    expect(safeFileName("../../My Logo (final).ai")).toBe("My-Logo-final-.ai");
    expect(safeFileName("résumé.pdf")).toBe("resume.pdf");
  });
});

describe("shops", () => {
  it("links each shop to Google and Apple Maps", () => {
    expect(OFFICES.map((o) => o.area)).toEqual(["Chandler", "Scottsdale"]);
    const links = officeLinks(OFFICES[0]);
    expect(links.directions).toContain("destination=2330%20W%20Ray%20Rd.%20Suite%203");
    expect(links.embed).toContain("output=embed");
    expect(links.apple).toMatch(/^https:\/\/maps\.apple\.com\//);
  });
});
