// "Test" buttons in Admin -> Settings -> Integrations: one cheap, read-only
// call per provider (list models, look up the account) with the configured
// values. Results never include a key: provider messages are scrubbed of the
// values sent and of anything that looks like a key before they're returned.

export type TestValues = Record<string, string | undefined>;
export type TestResult = { ok: boolean; message: string };
type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;
type ProviderTest = (values: TestValues, fetchImpl: FetchLike) => Promise<TestResult>;

const USER_AGENT = "ctrlp-integrations/1.0";
const TIMEOUT_MS = 10_000;

const KEY_LIKE = /\b(?:sk-ant-|sk-or-|sk-proj-|sk-|xai-|re_|AIza|figd_|whsec_|EAA|sq0[a-z]{3}-)[A-Za-z0-9_\-*.]{6,}/g;
const SID_LIKE = /\b(?:AC|SK)[0-9a-fA-F]{32}\b/g;

/** Removes the values we sent and anything key-shaped from a provider's message. */
export function scrubMessage(message: string, secrets: (string | undefined)[]): string {
  let out = message;
  for (const secret of secrets) {
    if (secret && secret.length >= 4) out = out.split(secret).join("[redacted]");
  }
  return out.replace(KEY_LIKE, "[redacted]").replace(SID_LIKE, "[redacted]").replace(/\s+/g, " ").trim().slice(0, 200);
}

async function check(
  fetchImpl: FetchLike,
  url: string,
  headers: Record<string, string>,
  secrets: (string | undefined)[],
  accept?: (status: number, body: Record<string, unknown> | null) => string | null,
): Promise<TestResult> {
  try {
    const res = await fetchImpl(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json", ...headers },
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (res.ok) return { ok: true, message: "Connected." };
    const accepted = accept?.(res.status, body);
    if (accepted) return { ok: true, message: accepted };
    const err = body?.error;
    const raw =
      typeof err === "string" ? err
        : err && typeof err === "object" && typeof (err as { message?: unknown }).message === "string" ? (err as { message: string }).message
        : Array.isArray(body?.errors) && typeof (body?.errors as { detail?: unknown }[])[0]?.detail === "string" ? (body?.errors as { detail: string }[])[0].detail
        : typeof body?.message === "string" ? (body.message as string)
        : "";
    const detail = scrubMessage(raw, secrets);
    return { ok: false, message: `${res.status}${detail ? `: ${detail}` : ""}` };
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    if (name === "TimeoutError" || name === "AbortError") return { ok: false, message: "Timed out after 10 seconds." };
    return { ok: false, message: scrubMessage(error instanceof Error ? error.message : "Couldn't reach the service.", secrets) };
  }
}

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const basic = (user: string, pass: string) => ({ Authorization: `Basic ${Buffer.from(`${user}:${pass}`).toString("base64")}` });

export const PROVIDER_TESTS: Record<string, ProviderTest> = {
  twilio: (v, f) =>
    check(f, `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(v.TWILIO_ACCOUNT_SID!)}.json`, basic(v.TWILIO_ACCOUNT_SID!, v.TWILIO_AUTH_TOKEN!), [v.TWILIO_AUTH_TOKEN, v.TWILIO_ACCOUNT_SID]),

  // A send-only Resend key can't list domains; Resend says so with restricted_api_key, which still proves the key works.
  resend: (v, f) =>
    check(f, "https://api.resend.com/domains", bearer(v.RESEND_API_KEY!), [v.RESEND_API_KEY], (status, body) =>
      status === 401 && body?.name === "restricted_api_key" ? "Connected (send-only key)." : null),

  square: (v, f) => {
    const production = (v.SQUARE_ENVIRONMENT || "").toLowerCase() === "production";
    const token = production ? v.SQUARE_PRODUCTION_ACCESS_TOKEN : v.SQUARE_SANDBOX_ACCESS_TOKEN;
    if (!token) return Promise.resolve({ ok: false, message: `Missing the ${production ? "production" : "sandbox"} access token.` });
    const base = production ? "https://connect.squareup.com" : "https://connect.squareupsandbox.com";
    return check(f, `${base}/v2/locations`, { ...bearer(token), "Square-Version": v.SQUARE_API_VERSION || "2025-01-23" }, [token]);
  },

  anthropic: (v, f) =>
    check(f, "https://api.anthropic.com/v1/models?limit=1", { "x-api-key": v.ANTHROPIC_API_KEY!, "anthropic-version": "2023-06-01" }, [v.ANTHROPIC_API_KEY]),
  openai: (v, f) => check(f, "https://api.openai.com/v1/models", bearer(v.OPENAI_API_KEY!), [v.OPENAI_API_KEY]),
  gemini: (v, f) =>
    check(f, "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1", { "x-goog-api-key": v.GEMINI_API_KEY! }, [v.GEMINI_API_KEY]),
  xai: (v, f) => check(f, "https://api.x.ai/v1/models", bearer(v.XAI_API_KEY!), [v.XAI_API_KEY]),
  openrouter: (v, f) => check(f, "https://openrouter.ai/api/v1/key", bearer(v.OPENROUTER_API_KEY!), [v.OPENROUTER_API_KEY]),
  figma: (v, f) => check(f, "https://api.figma.com/v1/me", { "X-Figma-Token": v.FIGMA_ACCESS_TOKEN! }, [v.FIGMA_ACCESS_TOKEN]),
};

/** Extra keys a test reads beyond the service's own required fields. */
export const TEST_KEYS: Record<string, string[]> = {
  square: ["SQUARE_ENVIRONMENT", "SQUARE_PRODUCTION_ACCESS_TOKEN", "SQUARE_SANDBOX_ACCESS_TOKEN", "SQUARE_API_VERSION"],
};

export function hasProviderTest(serviceId: string) {
  return Object.prototype.hasOwnProperty.call(PROVIDER_TESTS, serviceId);
}

/** Runs one provider's check. `required` lists the labels of required fields with no value. */
export async function runProviderTest(
  serviceId: string,
  values: TestValues,
  missingRequired: string[],
  fetchImpl: FetchLike = fetch,
): Promise<TestResult> {
  if (!hasProviderTest(serviceId)) return { ok: false, message: "This one can't be tested yet." };
  if (missingRequired.length) return { ok: false, message: `Missing: ${missingRequired.join(", ")}.` };
  return PROVIDER_TESTS[serviceId](values, fetchImpl);
}
