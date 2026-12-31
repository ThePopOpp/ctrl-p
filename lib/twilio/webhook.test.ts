import { createHmac } from "node:crypto";

import { afterEach, describe, expect, it } from "vitest";

import { isValidTwilioRequest, twilioSignedUrl } from "@/lib/twilio/webhook";

// Twilio's documented algorithm: HMAC-SHA1 of the URL + sorted key/value pairs.
function sign(token: string, url: string, params: Record<string, string>) {
  const data = Object.keys(params).sort().reduce((acc, k) => acc + k + params[k], url);
  return createHmac("sha1", token).update(Buffer.from(data, "utf-8")).digest("base64");
}

const PATH = "/api/webhooks/twilio/sms";
const params = { From: "+15555550100", Body: "hi", MessageSid: "SM1" };
const req = (signature?: string, query = "") =>
  new Request(`http://internal:3000${PATH}${query}`, { method: "POST", headers: signature ? { "x-twilio-signature": signature } : {} });

describe("Twilio webhook signature", () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
  });
  const setup = (publicUrl: string) => {
    process.env.TWILIO_AUTH_TOKEN = "test-token";
    process.env.PUBLIC_APP_URL = publicUrl;
    delete process.env.TWILIO_VALIDATE_WEBHOOK;
  };

  it("builds the signed URL from PUBLIC_APP_URL, adding https:// to a bare host", () => {
    expect(twilioSignedUrl(req(), PATH, "https://example.com/")).toBe(`https://example.com${PATH}`);
    expect(twilioSignedUrl(req(), PATH, "example.com")).toBe(`https://example.com${PATH}`);
    expect(twilioSignedUrl(req(undefined, "?a=1"), PATH, "example.com")).toBe(`https://example.com${PATH}?a=1`);
    expect(twilioSignedUrl(req(), PATH, "")).toBe(`http://internal:3000${PATH}`);
  });

  it("accepts a valid signature with either form of PUBLIC_APP_URL", () => {
    const signature = sign("test-token", `https://example.com${PATH}`, params);
    for (const url of ["https://example.com", "example.com"]) {
      setup(url);
      expect(isValidTwilioRequest(req(signature), PATH, params)).toBe(true);
    }
  });

  it("rejects missing or wrong signatures without throwing", () => {
    setup("example.com");
    expect(isValidTwilioRequest(req(), PATH, params)).toBe(false);
    expect(isValidTwilioRequest(req("bogus"), PATH, params)).toBe(false);
    expect(isValidTwilioRequest(req(sign("other-token", `https://example.com${PATH}`, params)), PATH, params)).toBe(false);
  });

  it("also accepts a signature for the host the request arrived on", () => {
    setup("my.example.com");
    const forwarded = (signature: string) =>
      new Request(`http://internal:3000${PATH}`, { method: "POST", headers: { "x-twilio-signature": signature, "x-forwarded-host": "example.com", "x-forwarded-proto": "https" } });
    expect(isValidTwilioRequest(forwarded(sign("test-token", `https://example.com${PATH}`, params)), PATH, params)).toBe(true);
    // A spoofed host still needs a signature made with our token.
    expect(isValidTwilioRequest(forwarded(sign("other-token", `https://example.com${PATH}`, params)), PATH, params)).toBe(false);
  });

  it("can be switched off for local testing only by an explicit flag", () => {
    setup("example.com");
    process.env.TWILIO_VALIDATE_WEBHOOK = "false";
    expect(isValidTwilioRequest(req(), PATH, params)).toBe(true);
  });
});
