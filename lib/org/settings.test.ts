import { describe, expect, it } from "vitest";

import {
  applyOrgPlaceholders,
  DEFAULT_ORG_SETTINGS,
  hasOrgPlaceholders,
  isValidTimeZone,
  orgPlaceholderValues,
  rowToOrgSettings,
  validateOrgSettings,
  type OrgSettings,
} from "@/lib/org/fields";
import { fillOrgPlaceholders, loadOrgSettings, invalidateOrgSettingsCache } from "@/lib/org/settings";

const example: OrgSettings = {
  ...DEFAULT_ORG_SETTINGS,
  name: "Example Print Co",
  legal_name: "Example LLC",
  contact_email: "hello@example.com",
  phone: "(555) 555-0100",
  mailing_address: "123 Example St\nSpringfield, ST 00000",
  website: "https://example.com",
  logo_light_url: "/logos/logo.svg",
  social_links: {},
};

describe("defaults", () => {
  it("are non-personal: name, website, time zone and the FAQ's Arizona tax rate", () => {
    expect(DEFAULT_ORG_SETTINGS).toMatchObject({ name: "Ctrl+P", website: "https://controlp.io", time_zone: "America/Phoenix", sales_tax_rate: 8.6 });
    for (const key of ["legal_name", "contact_email", "support_email", "phone", "mailing_address", "pickup_address", "business_hours"] as const) {
      expect(DEFAULT_ORG_SETTINGS[key], key).toBe("");
    }
  });

  it("fills a missing or partial row from the defaults", () => {
    expect(rowToOrgSettings(null)).toEqual({ ...DEFAULT_ORG_SETTINGS, social_links: {} });
    const s = rowToOrgSettings({ name: "", time_zone: "Not/AZone", sales_tax_rate: "5.6", social_links: { facebook: "https://facebook.com/x", bogus: "y" } });
    expect(s.name).toBe("Ctrl+P");
    expect(s.time_zone).toBe("America/Phoenix");
    expect(s.sales_tax_rate).toBe(5.6);
    expect(s.social_links).toEqual({ facebook: "https://facebook.com/x" });
  });
});

describe("validateOrgSettings", () => {
  it("accepts a full, valid form and reports what changed", () => {
    const result = validateOrgSettings({
      name: "  Example Print Co ",
      legal_name: "Example LLC",
      contact_email: "hello@example.com",
      support_email: "help@example.com",
      phone: "+1 (555) 555-0100 ext 12",
      mailing_address: "123 Example St\r\n  Springfield, ST 00000  ",
      website: "https://example.com",
      time_zone: "America/Denver",
      logo_light_url: "https://example.com/logo.png",
      logo_dark_url: "/logos/dark.svg",
      business_hours: "Mon-Fri 9-5",
      sales_tax_rate: "7.25%",
      social_links: { instagram: "https://instagram.com/example", facebook: "" },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.name).toBe("Example Print Co");
    expect(result.value.mailing_address).toBe("123 Example St\nSpringfield, ST 00000");
    expect(result.value.sales_tax_rate).toBe(7.25);
    expect(result.value.social_links).toEqual({ instagram: "https://instagram.com/example" });
    expect(result.changed).toEqual(expect.arrayContaining(["name", "time_zone", "sales_tax_rate", "social_links"]));
    expect(result.changed).not.toContain("pickup_address");
  });

  it("keeps fields that weren't sent and ignores unknown keys", () => {
    const result = validateOrgSettings({ phone: "555-555-0100", role: "super_admin" }, example);
    expect(result.ok && result.value).toMatchObject({ name: "Example Print Co", phone: "555-555-0100" });
    expect(result.ok && result.changed).toEqual(["phone"]);
    expect(result.ok && "role" in result.value).toBe(false);
  });

  it("rejects bad emails, URLs, phones, time zones, tax rates and lengths", () => {
    const result = validateOrgSettings({
      name: "",
      contact_email: "not-an-email",
      support_email: "a@b",
      website: "javascript:alert(1)",
      logo_light_url: "//evil.example.com/x.png",
      phone: "call me",
      time_zone: "Mars/Olympus_Mons",
      sales_tax_rate: "30",
      legal_name: "x".repeat(161),
      social_links: { x: "ftp://x.com/y" },
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(Object.keys(result.errors).sort()).toEqual(
      ["contact_email", "legal_name", "logo_light_url", "name", "phone", "sales_tax_rate", "social_links.x", "support_email", "time_zone", "website"].sort(),
    );
  });

  it("rejects control characters and non-text values", () => {
    const result = validateOrgSettings({ name: "Bad\u0000Name", business_hours: { open: 9 }, social_links: ["https://x.com"] });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toHaveProperty("name");
    expect(result.errors).toHaveProperty("business_hours");
    expect(result.errors).toHaveProperty("social_links");
  });

  it("allows clearing optional fields and a 0% rate", () => {
    const result = validateOrgSettings({ legal_name: "", phone: "", sales_tax_rate: 0 }, example);
    expect(result.ok && result.value).toMatchObject({ legal_name: "", phone: "", sales_tax_rate: 0 });
  });

  it("checks IANA time zones with Intl", () => {
    expect(isValidTimeZone("America/Phoenix")).toBe(true);
    expect(isValidTimeZone("UTC")).toBe(true);
    expect(isValidTimeZone("America/Nowhere")).toBe(false);
    expect(isValidTimeZone("")).toBe(false);
    expect(isValidTimeZone(42)).toBe(false);
  });
});

describe("placeholders", () => {
  const values = orgPlaceholderValues(example);

  it("maps settings to {{org_*}} values with fallbacks", () => {
    expect(values).toMatchObject({
      org_name: "Example Print Co",
      org_legal_name: "Example LLC",
      org_email: "hello@example.com",
      org_support_email: "hello@example.com",
      org_phone: "(555) 555-0100",
      org_website: "https://example.com",
      org_pickup_address: "123 Example St\nSpringfield, ST 00000",
      org_logo_url: "https://example.com/logos/logo.svg",
      org_logo_dark_url: "https://example.com/logos/logo.svg",
    });
  });

  it("fills org tokens and leaves other merge tags alone", () => {
    const text = "Hi {{first_name}}, thanks from {{org_name}} ({{ org_website }}). {{org_unknown}}\n{{org_address}}";
    expect(applyOrgPlaceholders(text, values)).toBe(
      "Hi {{first_name}}, thanks from Example Print Co (https://example.com). {{org_unknown}}\n123 Example St\nSpringfield, ST 00000",
    );
  });

  it("joins lines for subjects and escapes for HTML", () => {
    expect(applyOrgPlaceholders("{{org_address}}", values, "inline")).toBe("123 Example St, Springfield, ST 00000");
    const html = applyOrgPlaceholders("<p>{{org_name}}<br>{{org_address}}</p>", { ...values, org_name: 'A & B <"Co">' }, "html");
    expect(html).toBe("<p>A &amp; B &lt;&quot;Co&quot;&gt;<br>123 Example St<br>Springfield, ST 00000</p>");
  });

  it("empty settings fill as empty strings (never leave the raw token in a sent email)", () => {
    expect(applyOrgPlaceholders("Call {{org_phone}}.", orgPlaceholderValues(DEFAULT_ORG_SETTINGS))).toBe("Call .");
  });

  it("detects tokens cheaply", () => {
    expect(hasOrgPlaceholders("no tokens")).toBe(false);
    expect(hasOrgPlaceholders("{{first_name}}")).toBe(false);
    expect(hasOrgPlaceholders("{{org_name}}")).toBe(true);
    expect(hasOrgPlaceholders(null)).toBe(false);
  });

  it("fillOrgPlaceholders uses given settings, and skips loading when there's nothing to fill", async () => {
    expect(await fillOrgPlaceholders("From {{org_name}}", { settings: example })).toBe("From Example Print Co");
    expect(await fillOrgPlaceholders("Plain text")).toBe("Plain text");
  });

  it("loadOrgSettings falls back to the defaults when the table isn't there yet", async () => {
    invalidateOrgSettingsCache();
    const db = {
      from: () => ({
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: { message: 'relation "public.organization_settings" does not exist' } }) }) }),
      }),
    };
    const settings = await loadOrgSettings({ fresh: true, db: db as never });
    expect(settings).toEqual({ ...DEFAULT_ORG_SETTINGS, social_links: {} });
    expect(await fillOrgPlaceholders("{{org_name}} {{org_website}}")).toBe("Ctrl+P https://controlp.io");
    invalidateOrgSettingsCache();
  });
});
