import { describe, expect, it, vi } from "vitest";

import { hasProviderTest, PROVIDER_TESTS, runProviderTest, scrubMessage } from "./tests";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function mockFetch(response: Response | (() => Promise<Response>)) {
  return vi.fn(async (_url: string, _init?: RequestInit) => (typeof response === "function" ? response() : response.clone()));
}

const FAKE = "sk-test-FAKEFAKEFAKEFAKE1234";

describe("provider tests", () => {
  it("call each provider's read-only endpoint with the key and a generic User-Agent", async () => {
    const cases: [string, Record<string, string>, string, (h: Headers) => boolean][] = [
      ["openai", { OPENAI_API_KEY: FAKE }, "https://api.openai.com/v1/models", (h) => h.get("authorization") === `Bearer ${FAKE}`],
      ["anthropic", { ANTHROPIC_API_KEY: FAKE }, "https://api.anthropic.com/v1/models?limit=1", (h) => h.get("x-api-key") === FAKE && h.get("anthropic-version") === "2023-06-01"],
      ["gemini", { GEMINI_API_KEY: "fake-gemini" }, "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1", (h) => h.get("x-goog-api-key") === "fake-gemini"],
      ["xai", { XAI_API_KEY: "fake-xai" }, "https://api.x.ai/v1/models", (h) => h.get("authorization") === "Bearer fake-xai"],
      ["openrouter", { OPENROUTER_API_KEY: "fake-or" }, "https://openrouter.ai/api/v1/key", (h) => h.get("authorization") === "Bearer fake-or"],
      ["resend", { RESEND_API_KEY: "fake-resend" }, "https://api.resend.com/domains", (h) => h.get("authorization") === "Bearer fake-resend"],
      ["figma", { FIGMA_ACCESS_TOKEN: "fake-figma" }, "https://api.figma.com/v1/me", (h) => h.get("x-figma-token") === "fake-figma"],
      ["twilio", { TWILIO_ACCOUNT_SID: "ACfake", TWILIO_AUTH_TOKEN: "tok" }, "https://api.twilio.com/2010-04-01/Accounts/ACfake.json", (h) => h.get("authorization") === `Basic ${Buffer.from("ACfake:tok").toString("base64")}`],
    ];
    for (const [id, values, url, headerCheck] of cases) {
      const f = mockFetch(json(200, { data: [] }));
      const result = await PROVIDER_TESTS[id](values, f);
      expect(result, id).toEqual({ ok: true, message: "Connected." });
      expect(f).toHaveBeenCalledTimes(1);
      const [calledUrl, init] = f.mock.calls[0];
      expect(calledUrl, id).toBe(url);
      expect(init?.method ?? "GET", id).toBe("GET");
      const headers = new Headers(init?.headers);
      expect(headerCheck(headers), id).toBe(true);
      expect(headers.get("user-agent"), id).toBe("ctrlp-integrations/1.0");
    }
  });

  it("never echoes the key in an error", async () => {
    const f = mockFetch(json(401, { error: { message: `Incorrect API key provided: ${FAKE}. You can find your key at...` } }));
    const result = await PROVIDER_TESTS.openai({ OPENAI_API_KEY: FAKE }, f);
    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/^401: Incorrect API key provided: \[redacted\]/);
    expect(result.message).not.toContain(FAKE);
    expect(result.message).not.toContain("FAKEFAKE");
  });

  it("reads Square's error shape and picks the environment's token", async () => {
    const f = mockFetch(json(401, { errors: [{ detail: "This request could not be authorized." }] }));
    const result = await PROVIDER_TESTS.square({ SQUARE_ENVIRONMENT: "production", SQUARE_PRODUCTION_ACCESS_TOKEN: "prod-tok", SQUARE_SANDBOX_ACCESS_TOKEN: "sb-tok" }, f);
    expect(result).toEqual({ ok: false, message: "401: This request could not be authorized." });
    expect(f.mock.calls[0][0]).toBe("https://connect.squareup.com/v2/locations");
    expect(new Headers(f.mock.calls[0][1]?.headers).get("authorization")).toBe("Bearer prod-tok");

    const sandbox = mockFetch(json(200, { locations: [] }));
    await PROVIDER_TESTS.square({ SQUARE_ENVIRONMENT: "sandbox", SQUARE_SANDBOX_ACCESS_TOKEN: "sb-tok" }, sandbox);
    expect(sandbox.mock.calls[0][0]).toBe("https://connect.squareupsandbox.com/v2/locations");

    const none = mockFetch(json(200, {}));
    expect(await PROVIDER_TESTS.square({ SQUARE_ENVIRONMENT: "production" }, none)).toEqual({ ok: false, message: "Missing the production access token." });
    expect(none).not.toHaveBeenCalled();
  });

  it("accepts a send-only Resend key", async () => {
    const f = mockFetch(json(401, { name: "restricted_api_key", message: "This API key is restricted to only send emails" }));
    expect(await PROVIDER_TESTS.resend({ RESEND_API_KEY: "fake" }, f)).toEqual({ ok: true, message: "Connected (send-only key)." });
  });

  it("reports network failures and timeouts without the key", async () => {
    const down = mockFetch(() => Promise.reject(new Error(`connect ECONNREFUSED while sending ${FAKE}`)));
    const r1 = await PROVIDER_TESTS.openai({ OPENAI_API_KEY: FAKE }, down);
    expect(r1.ok).toBe(false);
    expect(r1.message).not.toContain(FAKE);
    const slow = mockFetch(() => Promise.reject(Object.assign(new Error("aborted"), { name: "TimeoutError" })));
    expect(await PROVIDER_TESTS.openai({ OPENAI_API_KEY: FAKE }, slow)).toEqual({ ok: false, message: "Timed out after 10 seconds." });
  });

  it("checks required fields and unknown services before calling out", async () => {
    const f = mockFetch(json(200, {}));
    expect(await runProviderTest("openai", {}, ["API key"], f)).toEqual({ ok: false, message: "Missing: API key." });
    expect(await runProviderTest("nope", {}, [], f)).toEqual({ ok: false, message: "This one can't be tested yet." });
    expect(f).not.toHaveBeenCalled();
    expect(hasProviderTest("openai")).toBe(true);
    expect(hasProviderTest("toString")).toBe(false);
  });

  it("scrubs key-shaped text and Twilio SIDs", () => {
    expect(scrubMessage("bad key AIzaFAKEFAKEFAKE and re_FAKE_123456", [])).toBe("bad key [redacted] and [redacted]");
    expect(scrubMessage(`sid AC${"0".repeat(32)} rejected`, [])).toBe("sid [redacted] rejected");
    expect(scrubMessage("ACCESS_TOKEN missing", [])).toBe("ACCESS_TOKEN missing");
    expect(scrubMessage("value plainsecret leaked", ["plainsecret"])).toBe("value [redacted] leaked");
  });
});
