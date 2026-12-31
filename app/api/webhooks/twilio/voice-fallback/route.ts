// Twilio Voice FALLBACK handler — used only if the primary voice webhook
// errors or times out. Plays a graceful message and records a voicemail so no
// call is lost. Twilio may call this with POST (default) or GET.
//
// Requests must carry a valid X-Twilio-Signature, like the other Twilio
// webhooks: on unless TWILIO_VALIDATE_WEBHOOK is "false"/"0". Twilio signs the
// public URL it was configured with, so it's rebuilt from PUBLIC_APP_URL when
// set (behind the proxy request.url is the internal address).

import twilio from "twilio";

import { serverEnv } from "@/lib/admin/server-auth";

const PATH = "/api/webhooks/twilio/voice-fallback";

function fallbackTwiml(): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Say>Sorry, we're having trouble connecting your call right now. Please leave a message after the tone and our team will get right back to you.</Say>
  <Record maxLength="120" />
  <Say>We didn't receive a message. Goodbye.</Say>
</Response>`;
}

function respond(): Response {
  return new Response(fallbackTwiml(), { headers: { "Content-Type": "application/xml" } });
}

function rejected(): Response {
  return new Response("<Response><Reject/></Response>", { status: 403, headers: { "Content-Type": "application/xml" } });
}

function shouldValidate() {
  return !["false", "0"].includes(serverEnv("TWILIO_VALIDATE_WEBHOOK").toLowerCase());
}

/** The URL Twilio signed: the public address plus, for GET, the query string. */
function signedUrl(request: Request, publicUrl: string) {
  if (!publicUrl) return request.url;
  // PUBLIC_APP_URL may be set as a bare host ("example.com"); Twilio signs https.
  const base = /^https?:\/\//i.test(publicUrl) ? publicUrl : `https://${publicUrl}`;
  return `${base.replace(/\/$/, "")}${PATH}${new URL(request.url).search}`;
}

function isValid(request: Request, params: Record<string, string>) {
  if (!shouldValidate()) return true;
  const authToken = serverEnv("TWILIO_AUTH_TOKEN");
  if (!authToken) return false;
  const signature = request.headers.get("x-twilio-signature") || "";
  try {
    return twilio.validateRequest(authToken, signature, signedUrl(request, serverEnv("PUBLIC_APP_URL")), params);
  } catch {
    return false;
  }
}

export async function POST(request: Request): Promise<Response> {
  const params = Object.fromEntries(new URLSearchParams(await request.text()));
  return isValid(request, params) ? respond() : rejected();
}

export async function GET(request: Request): Promise<Response> {
  // GET requests are signed over the full URL, query string included, with no body params.
  return isValid(request, {}) ? respond() : rejected();
}
