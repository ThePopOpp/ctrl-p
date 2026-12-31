"use client";

import type { KeyState, OAuthProviderId } from "@/lib/integrations/registry";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";

// Browser side of Settings: calls /api/admin/* with the admin's session token
// (the same pattern as the rest of the admin console).

export type ActionResult = { ok?: string; error?: string };

export async function adminFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const db = getSupabaseBrowserClient();
  const session = db ? (await db.auth.getSession()).data.session : null;
  const headers = new Headers(init.headers);
  if (session) headers.set("authorization", `Bearer ${session.access_token}`);
  if (init.body && !headers.has("content-type")) headers.set("content-type", "application/json");
  return fetch(path, { ...init, headers, cache: "no-store" });
}

export async function adminAction(path: string, init: RequestInit = {}): Promise<ActionResult> {
  try {
    const res = await adminFetch(path, init);
    const body = (await res.json().catch(() => ({}))) as ActionResult & { error?: string };
    if (!res.ok) return { error: body.error || `Request failed (${res.status}).` };
    return body.error ? { error: body.error } : { ok: body.ok || "Done." };
  } catch {
    return { error: "Couldn't reach the server." };
  }
}

export type ConnectionInfo = {
  id: string;
  provider: OAuthProviderId;
  account_email: string | null;
  scopes: string[] | null;
  status: string;
  last_error: string | null;
  created_at: string;
  updated_at: string;
};

export type IntegrationsState = {
  encryption: "ok" | "missing" | "invalid";
  encryptionEnv: string;
  tableReady: boolean;
  tableError: "missing" | "error" | null;
  keys: Record<string, KeyState>;
  connections: ConnectionInfo[];
  testable: string[];
  oauth: Record<OAuthProviderId, { redirectUri: string; scopes: string[] }>;
  calendarRedirectUri: string;
};

export async function loadIntegrationsState(): Promise<{ state?: IntegrationsState; error?: string; forbidden?: boolean }> {
  try {
    const res = await adminFetch("/api/admin/integrations");
    if (res.status === 403) return { forbidden: true };
    const body = await res.json().catch(() => ({}));
    if (!res.ok) return { error: (body as { error?: string }).error || `Couldn't load integrations (${res.status}).` };
    return { state: body as IntegrationsState };
  } catch {
    return { error: "Couldn't reach the server." };
  }
}

export const isManagerRole = (role: string | null | undefined) => role === "super_admin" || role === "admin";

export const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
