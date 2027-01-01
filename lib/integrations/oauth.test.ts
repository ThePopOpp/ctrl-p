import { randomBytes } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

import { buildAuthStart, exchangeCode, fetchAccount, GOOGLE_BUSINESS_SCOPE, hasGrantedScope, readAuthState, redirectUri, scopesFor, siteOrigin } from "./oauth";

const KEY = randomBytes(32).toString("base64");
const ORIGIN = "https://controlp.io";

describe("Connect Google / Microsoft", () => {
  it("builds the consent URL with PKCE, offline access and the right redirect", () => {
    const { url, cookie } = buildAuthStart("google", "fake-client.apps.googleusercontent.com", "user-1", { origin: ORIGIN, now: 0, encryptionKey: KEY });
    const u = new URL(url);
    expect(u.origin + u.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(u.searchParams.get("redirect_uri")).toBe("https://controlp.io/api/admin/integrations/oauth/google/callback");
    expect(u.searchParams.get("code_challenge_method")).toBe("S256");
    expect(u.searchParams.get("access_type")).toBe("offline");
    expect(u.searchParams.get("scope")).toContain("https://www.googleapis.com/auth/gmail.send");
    expect(u.searchParams.get("scope")).toContain("https://www.googleapis.com/auth/drive.file");
    expect(u.searchParams.get("scope")).toContain("https://www.googleapis.com/auth/calendar.events");

    const state = readAuthState(cookie, "google", u.searchParams.get("state"), { now: 1000, encryptionKey: KEY });
    expect(state?.actorId).toBe("user-1");
    // The verifier stays in the cookie, never in the URL.
    expect(url).not.toContain(state!.verifier);
  });

  it("rejects a mismatched, expired, forged or other-provider state", () => {
    const { url, cookie } = buildAuthStart("microsoft", "fake-id", "user-1", { origin: ORIGIN, now: 0, encryptionKey: KEY });
    const s = new URL(url).searchParams.get("state");
    expect(readAuthState(cookie, "microsoft", s, { now: 1000, encryptionKey: KEY })).not.toBeNull();
    expect(readAuthState(cookie, "microsoft", "other", { now: 1000, encryptionKey: KEY })).toBeNull();
    expect(readAuthState(cookie, "google", s, { now: 1000, encryptionKey: KEY })).toBeNull();
    expect(readAuthState(cookie, "microsoft", s, { now: 11 * 60 * 1000, encryptionKey: KEY })).toBeNull();
    expect(readAuthState(cookie, "microsoft", s, { now: 1000, encryptionKey: randomBytes(32).toString("base64") })).toBeNull();
    expect(readAuthState(undefined, "microsoft", s, { now: 1000, encryptionKey: KEY })).toBeNull();
  });

  it("swaps the code for tokens with the verifier and client secret", async () => {
    const f = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify({ access_token: "at", refresh_token: "rt", expires_in: 3600 }), { status: 200 }));
    const t = await exchangeCode("google", { code: "c", verifier: "v", clientId: "id", clientSecret: "secret", origin: ORIGIN }, f);
    expect(t.refresh_token).toBe("rt");
    const [url, init] = f.mock.calls[0];
    expect(url).toBe("https://oauth2.googleapis.com/token");
    const body = new URLSearchParams(String(init?.body));
    expect(body.get("code_verifier")).toBe("v");
    expect(body.get("grant_type")).toBe("authorization_code");
    expect(body.get("redirect_uri")).toBe(redirectUri("google", ORIGIN));
  });

  it("raises the provider's error code without its description", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ error: "invalid_grant", error_description: "details" }), { status: 400 }));
    await expect(exchangeCode("microsoft", { code: "c", verifier: "v", clientId: "id", clientSecret: "s", origin: ORIGIN }, f)).rejects.toThrow(/^invalid_grant$/);
  });

  it("reads the connected account's email", async () => {
    const g = vi.fn(async () => new Response(JSON.stringify({ sub: "g-1", email: "shop@example.com" }), { status: 200 }));
    expect(await fetchAccount("google", "at", g)).toEqual({ id: "g-1", email: "shop@example.com" });
    const m = vi.fn(async () => new Response(JSON.stringify({ id: "m-1", mail: null, userPrincipalName: "shop@example.onmicrosoft.com" }), { status: 200 }));
    expect(await fetchAccount("microsoft", "at", m)).toEqual({ id: "m-1", email: "shop@example.onmicrosoft.com" });
  });

  it("uses the public site origin", () => {
    expect(siteOrigin({ PUBLIC_APP_URL: "https://controlp.io/" })).toBe("https://controlp.io");
    expect(siteOrigin({})).toBe("https://controlp.io");
  });
});

describe("optional scopes (Google Business Profile reviews)", () => {
  it("asks for business.manage only when reviews access is requested", () => {
    expect(scopesFor("google")).not.toContain(GOOGLE_BUSINESS_SCOPE);
    expect(scopesFor("google", ["reviews"])).toContain(GOOGLE_BUSINESS_SCOPE);
    expect(scopesFor("google", ["reviews"])).toContain("https://www.googleapis.com/auth/calendar.events");
    expect(scopesFor("google", ["nope"])).toEqual(scopesFor("google"));
    expect(scopesFor("microsoft", ["reviews"])).toEqual(scopesFor("microsoft"));
    const { url } = buildAuthStart("google", "fake-client", "user-1", { origin: ORIGIN, now: 0, encryptionKey: KEY, extras: ["reviews"] });
    expect(new URL(url).searchParams.get("scope")).toContain(GOOGLE_BUSINESS_SCOPE);
  });

  it("reads a stored connection's granted scopes", () => {
    expect(hasGrantedScope(["openid", GOOGLE_BUSINESS_SCOPE], GOOGLE_BUSINESS_SCOPE)).toBe(true);
    expect(hasGrantedScope(["openid"], GOOGLE_BUSINESS_SCOPE)).toBe(false);
    expect(hasGrantedScope(null, GOOGLE_BUSINESS_SCOPE)).toBe(false);
  });
});
