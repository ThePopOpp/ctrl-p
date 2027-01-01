import { createPrivateKey, sign } from "node:crypto";

// ─── App Store Connect API token ────────────────────────────────────────────
//
// App Store Connect wants a short-lived JWT (ES256) signed with the .p8 key
// from App Store Connect -> Users and Access -> Integrations -> Keys. Server
// only. The key is pasted into a one-line box in Settings -> Integrations,
// which drops its line breaks, so `normalizeP8` rebuilds the PEM.

const b64url = (value: Buffer | string) => Buffer.from(value).toString("base64url");

/** A PEM private key from a .p8 as pasted: with or without line breaks, "\n" escapes or the header lines. */
export function normalizeP8(input: string): string | null {
  if (!input) return null;
  const body = input
    .replace(/\\n/g, "\n")
    .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----/g, "")
    .replace(/-----END [A-Z ]*PRIVATE KEY-----/g, "")
    .replace(/\s+/g, "");
  if (!body || !/^[A-Za-z0-9+/]+={0,2}$/.test(body)) return null;
  const lines = body.match(/.{1,64}/g) ?? [];
  return `-----BEGIN PRIVATE KEY-----\n${lines.join("\n")}\n-----END PRIVATE KEY-----\n`;
}

export type AppStoreCredentials = { issuerId: string; keyId: string; privateKey: string };

/** A bearer token good for `ttlSeconds` (App Store Connect allows at most 20 minutes). */
export function makeAppStoreToken(creds: AppStoreCredentials, options: { now?: number; ttlSeconds?: number } = {}): string {
  const pem = normalizeP8(creds.privateKey);
  if (!pem) throw new Error("The App Store private key doesn't look like a .p8 key.");
  let key;
  try {
    key = createPrivateKey({ key: pem, format: "pem" });
  } catch {
    throw new Error("The App Store private key couldn't be read. Paste the whole .p8 file again.");
  }
  if (key.asymmetricKeyType !== "ec") throw new Error("The App Store private key should be the .p8 (EC) key from App Store Connect.");
  const iat = Math.floor((options.now ?? Date.now()) / 1000);
  const ttl = Math.min(Math.max(options.ttlSeconds ?? 15 * 60, 60), 20 * 60);
  const header = b64url(JSON.stringify({ alg: "ES256", kid: creds.keyId, typ: "JWT" }));
  const payload = b64url(JSON.stringify({ iss: creds.issuerId, iat, exp: iat + ttl, aud: "appstoreconnect-v1" }));
  const signature = sign("sha256", Buffer.from(`${header}.${payload}`), { key, dsaEncoding: "ieee-p1363" });
  return `${header}.${payload}.${b64url(signature)}`;
}
