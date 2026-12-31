import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

import { ENCRYPTION_ENV } from "@/lib/integrations/registry";

// Values saved in Admin -> Settings -> Integrations (and OAuth tokens) are
// encrypted here before they reach the database: AES-256-GCM with
// INTEGRATIONS_ENCRYPTION_KEY, 32 random bytes held only in Coolify (base64,
// or 64 hex characters). Stored format: "v1:" + base64(iv | tag | ciphertext).
// Server only (node:crypto).

export type EncryptionStatus = "ok" | "missing" | "invalid";

function parseKey(raw: string | undefined): Buffer | null {
  const text = (raw ?? "").trim();
  if (!text) return null;
  const key = /^[0-9a-fA-F]{64}$/.test(text) ? Buffer.from(text, "hex") : Buffer.from(text, "base64");
  return key.length === 32 ? key : null;
}

export function encryptionStatus(raw: string | undefined = process.env[ENCRYPTION_ENV]): EncryptionStatus {
  if (!(raw ?? "").trim()) return "missing";
  return parseKey(raw) ? "ok" : "invalid";
}

function requireKey(raw: string | undefined): Buffer {
  const key = parseKey(raw);
  if (!key) throw new Error(`${ENCRYPTION_ENV} must be set to 32 random bytes (base64 or hex).`);
  return key;
}

export function encryptValue(plain: string, raw: string | undefined = process.env[ENCRYPTION_ENV]): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", requireKey(raw), iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `v1:${Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64")}`;
}

export function decryptValue(stored: string, raw: string | undefined = process.env[ENCRYPTION_ENV]): string {
  if (!stored.startsWith("v1:")) throw new Error("Unknown encrypted value format.");
  const data = Buffer.from(stored.slice(3), "base64");
  if (data.length < 28) throw new Error("Encrypted value is too short.");
  const decipher = createDecipheriv("aes-256-gcm", requireKey(raw), data.subarray(0, 12));
  decipher.setAuthTag(data.subarray(12, 28));
  return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString("utf8");
}

/** What the UI may show back: "••••" + last 4 for secrets (only when long enough), the value for non-secret fields. */
export function hintFor(value: string, secret: boolean): string {
  const v = value.trim();
  if (!secret) return v.slice(0, 200);
  return v.length >= 12 ? `••••${v.slice(-4)}` : "••••";
}

// HMAC signatures for short-lived OAuth state cookies, keyed off the same
// secret (with a fixed label so the two uses never share a key directly).
function signingKey(raw: string | undefined) {
  return createHmac("sha256", requireKey(raw)).update("ctrlp-integrations-oauth-state").digest();
}

export function signPayload(payload: string, raw: string | undefined = process.env[ENCRYPTION_ENV]): string {
  const body = Buffer.from(payload, "utf8").toString("base64url");
  const mac = createHmac("sha256", signingKey(raw)).update(body).digest("base64url");
  return `${body}.${mac}`;
}

export function verifySignedPayload(signed: string, raw: string | undefined = process.env[ENCRYPTION_ENV]): string | null {
  const [body, mac] = signed.split(".");
  if (!body || !mac) return null;
  let expected: Buffer;
  try {
    expected = createHmac("sha256", signingKey(raw)).update(body).digest();
  } catch {
    return null;
  }
  const given = Buffer.from(mac, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  return Buffer.from(body, "base64url").toString("utf8");
}
