import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";

import { decryptValue, encryptValue, encryptionStatus, hintFor, signPayload, verifySignedPayload } from "./crypto";

const KEY = randomBytes(32).toString("base64");
const OTHER = randomBytes(32).toString("base64");

describe("integration value encryption", () => {
  it("round-trips with a base64 or hex key", () => {
    const stored = encryptValue("fake-value-123", KEY);
    expect(stored.startsWith("v1:")).toBe(true);
    expect(stored).not.toContain("fake-value-123");
    expect(decryptValue(stored, KEY)).toBe("fake-value-123");

    const hex = randomBytes(32).toString("hex");
    expect(decryptValue(encryptValue("x", hex), hex)).toBe("x");
  });

  it("uses a fresh IV each time", () => {
    expect(encryptValue("same", KEY)).not.toBe(encryptValue("same", KEY));
  });

  it("fails with the wrong key or a tampered value", () => {
    const stored = encryptValue("fake", KEY);
    expect(() => decryptValue(stored, OTHER)).toThrow();
    const bytes = Buffer.from(stored.slice(3), "base64");
    bytes[bytes.length - 1] ^= 1;
    expect(() => decryptValue(`v1:${bytes.toString("base64")}`, KEY)).toThrow();
    expect(() => decryptValue("plain", KEY)).toThrow(/format/);
  });

  it("reports the key's status", () => {
    expect(encryptionStatus(undefined)).toBe("missing");
    expect(encryptionStatus("  ")).toBe("missing");
    expect(encryptionStatus("too-short")).toBe("invalid");
    expect(encryptionStatus(KEY)).toBe("ok");
    expect(() => encryptValue("x", "too-short")).toThrow(/INTEGRATIONS_ENCRYPTION_KEY/);
  });

  it("only ever hints the last 4 characters of long secrets", () => {
    expect(hintFor("abcdefghijklmnop", true)).toBe("••••mnop");
    expect(hintFor("short", true)).toBe("••••");
    expect(hintFor(" G-AB12CD34EF ", false)).toBe("G-AB12CD34EF");
  });
});

describe("signed OAuth state", () => {
  it("verifies its own signature and rejects changes", () => {
    const signed = signPayload('{"a":1}', KEY);
    expect(verifySignedPayload(signed, KEY)).toBe('{"a":1}');
    expect(verifySignedPayload(signed, OTHER)).toBeNull();
    const [body, mac] = signed.split(".");
    const forged = `${Buffer.from('{"a":2}').toString("base64url")}.${mac}`;
    expect(verifySignedPayload(forged, KEY)).toBeNull();
    expect(verifySignedPayload(body, KEY)).toBeNull();
    expect(verifySignedPayload(signed, undefined)).toBeNull();
  });
});
