import { describe, expect, it } from "vitest";

import {
  DEFAULT_REPLIES,
  fillReply,
  mergeReplies,
  renderEmail,
  renderSms,
  REPLY_KEYS,
  samplePerson,
  smsSegments,
  submissionSummary,
  validateReply,
  type ReplyOrg,
} from "@/lib/contact/autoreply";

const org: ReplyOrg = { name: "Ctrl+P", phone: "(480) 999-9906", email: "hello@controlp.io", website: "https://controlp.io" };

describe("contact auto-replies", () => {
  it("has an email for every form and a short text", () => {
    expect(REPLY_KEYS).toEqual(["new_client", "existing_client", "affiliate", "designer", "sms"]);
    for (const key of REPLY_KEYS) expect(validateReply(key, DEFAULT_REPLIES[key]).ok).toBe(true);
    expect(DEFAULT_REPLIES.sms.body).toMatch(/Reply STOP/);
    expect(DEFAULT_REPLIES.designer.cta_url).toBe("/designers/apply");
  });

  it("merges saved rows over the defaults and ignores unknown keys", () => {
    const merged = mergeReplies([
      { key: "sms", enabled: false, body: "Hi {{first_name}}" },
      { key: "bogus", body: "x" },
      { key: "affiliate", body: "" },
    ]);
    expect(merged.sms).toMatchObject({ enabled: false, body: "Hi {{first_name}}" });
    expect(merged.affiliate.body).toBe(DEFAULT_REPLIES.affiliate.body);
    expect(merged.new_client).toEqual(DEFAULT_REPLIES.new_client);
  });

  it("validates lengths, links and placeholders", () => {
    expect(validateReply("sms", { body: "x".repeat(321) }).ok).toBe(false);
    const badLink = validateReply("new_client", { ...DEFAULT_REPLIES.new_client, cta_url: "javascript:alert(1)" });
    expect(badLink.ok ? null : badLink.errors.cta_url).toMatch(/https/);
    const unknown = validateReply("new_client", { ...DEFAULT_REPLIES.new_client, body: "Hi {{nope}}" });
    expect(unknown.ok ? null : unknown.errors.body).toMatch(/nope/);
    expect(validateReply("other", {}).ok).toBe(false);
  });

  it("fills placeholders and escapes what people typed", () => {
    const person = { first_name: "<b>Al</b>", form_type: "new_client" as const };
    expect(fillReply("Hi {{first_name}} at {{org_phone}}", person, org)).toBe("Hi <b>Al</b> at (480) 999-9906");
    const mail = renderEmail({ ...DEFAULT_REPLIES.new_client, heading: "Hi {{first_name}}" }, { ...person, summary: [["Note", "<script>x</script>"]] }, org);
    expect(mail.html).toContain("Hi &lt;b&gt;Al&lt;/b&gt;");
    expect(mail.html).not.toContain("<script>x");
    expect(mail.html).toContain('href="https://controlp.io/shop"');
    expect(mail.html).toContain("2330 W Ray Rd. #3");
    expect(mail.text).toContain("Browse our products: https://controlp.io/shop");
  });

  it("renders the default text under one or two segments", () => {
    const sms = renderSms(DEFAULT_REPLIES.sms, samplePerson("sms"), org);
    expect(sms.startsWith("Ctrl+P: Thanks Alex!")).toBe(true);
    expect(smsSegments(sms)).toBeLessThanOrEqual(2);
    expect(smsSegments("a".repeat(160))).toBe(1);
    expect(smsSegments("a".repeat(161))).toBe(2);
    expect(smsSegments("🙂".repeat(10))).toBe(1);
  });

  it("summarises a submission in form order without contact details", () => {
    const rows = submissionSummary({
      form_type: "new_client",
      company: "Test Co",
      message: "Banners for the opening",
      details: { project_types: ["Banners", "Signs"], quantity: "2", files: "x" },
    });
    expect(rows[0]).toEqual(["Business or organization", "Test Co"]);
    expect(rows).toContainEqual(["What do you need?", "Banners, Signs"]);
    expect(rows.some(([k]) => /email|phone|files/i.test(k))).toBe(false);
  });
});
