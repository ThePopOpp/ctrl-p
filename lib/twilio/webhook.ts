import twilio from "twilio";

import { serverEnv } from "@/lib/admin/server-auth";

// Signature checks are on unless TWILIO_VALIDATE_WEBHOOK is explicitly "false"/"0".
// These routes write to the database and steer live calls, so an unsigned
// request must never be trusted by default.
export function shouldValidateTwilioWebhook() {
  const flag = serverEnv("TWILIO_VALIDATE_WEBHOOK").toLowerCase();
  return !["false", "0"].includes(flag);
}

// Twilio signs the exact URL it was configured with, query string included.
// Behind Coolify's proxy request.url is the internal address, so rebuild it
// from PUBLIC_APP_URL. That may be set as a bare host ("example.com"), which
// Twilio's validator can't parse, so https:// is added when it's missing.
export function twilioSignedUrl(request: Request, path: string, publicUrl = serverEnv("PUBLIC_APP_URL")) {
  if (!publicUrl) return request.url;
  const base = /^https?:\/\//i.test(publicUrl) ? publicUrl : `https://${publicUrl}`;
  return `${base.replace(/\/$/, "")}${path}${new URL(request.url).search}`;
}

/**
 * Every URL Twilio may have signed: PUBLIC_APP_URL, and the public host the
 * request actually arrived on (the proxy's X-Forwarded-Host / Host), in case
 * the Twilio console points at a different domain than PUBLIC_APP_URL.
 * Accepting either doesn't weaken the check: only Twilio can produce a valid
 * signature with our auth token.
 */
export function twilioCandidateUrls(request: Request, path: string, publicUrl = serverEnv("PUBLIC_APP_URL")) {
  const urls = new Set<string>([twilioSignedUrl(request, path, publicUrl)]);
  const host = (request.headers.get("x-forwarded-host") || request.headers.get("host") || "").split(",")[0].trim();
  if (host) {
    const search = new URL(request.url).search;
    urls.add(`https://${host}${path}${search}`);
    const proto = (request.headers.get("x-forwarded-proto") || "").split(",")[0].trim();
    if (proto === "http") urls.add(`http://${host}${path}${search}`);
  }
  return [...urls];
}

export function isValidTwilioRequest(request: Request, path: string, params: Record<string, string>) {
  if (!shouldValidateTwilioWebhook()) return true;

  const authToken = serverEnv("TWILIO_AUTH_TOKEN");
  if (!authToken) return false;

  const signature = request.headers.get("x-twilio-signature") || "";
  if (!signature) return false;
  return twilioCandidateUrls(request, path).some((url) => {
    try {
      return twilio.validateRequest(authToken, signature, url, params);
    } catch {
      // A malformed URL or signature is a failed check, never a 500.
      return false;
    }
  });
}
