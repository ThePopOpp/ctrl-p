import { createPublicKey, generateKeyPairSync, verify } from "node:crypto";
import { describe, expect, it } from "vitest";

import { makeAppStoreToken, normalizeP8 } from "./app-store-token";

const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const pem = privateKey.export({ format: "pem", type: "pkcs8" }).toString();

const decode = (part: string) => JSON.parse(Buffer.from(part, "base64url").toString("utf8"));

describe("App Store Connect token", () => {
  it("rebuilds a .p8 pasted on one line, with \\n escapes or as-is", () => {
    const oneLine = pem.replace(/\n/g, " ");
    const escaped = pem.replace(/\n/g, "\\n");
    expect(normalizeP8(oneLine)).toBe(normalizeP8(pem));
    expect(normalizeP8(escaped)).toBe(normalizeP8(pem));
    expect(normalizeP8(pem)?.startsWith("-----BEGIN PRIVATE KEY-----\n")).toBe(true);
    expect(normalizeP8("not a key!")).toBeNull();
    expect(normalizeP8("")).toBeNull();
  });

  it("signs an ES256 JWT App Store Connect accepts", () => {
    const token = makeAppStoreToken({ issuerId: "issuer-1", keyId: "KEY123", privateKey: pem.replace(/\n/g, " ") }, { now: 1_700_000_000_000 });
    const [h, p, s] = token.split(".");
    expect(decode(h)).toEqual({ alg: "ES256", kid: "KEY123", typ: "JWT" });
    expect(decode(p)).toEqual({ iss: "issuer-1", iat: 1_700_000_000, exp: 1_700_000_900, aud: "appstoreconnect-v1" });
    const ok = verify("sha256", Buffer.from(`${h}.${p}`), { key: createPublicKey(publicKey.export({ format: "pem", type: "spki" })), dsaEncoding: "ieee-p1363" }, Buffer.from(s, "base64url"));
    expect(ok).toBe(true);
  });

  it("caps the lifetime at 20 minutes and refuses a bad key", () => {
    const token = makeAppStoreToken({ issuerId: "i", keyId: "k", privateKey: pem }, { now: 0, ttlSeconds: 3600 });
    expect(decode(token.split(".")[1]).exp).toBe(1200);
    expect(() => makeAppStoreToken({ issuerId: "i", keyId: "k", privateKey: "nope" })).toThrow(/\.p8/);
  });
});
