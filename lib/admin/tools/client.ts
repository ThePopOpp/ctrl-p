"use client";

import { getSupabaseBrowserClient } from "@/lib/supabase/browser";

// Browser side of the admin tool routes: adds the signed-in user's session
// token (the routes check it with verifyAdminRequest) and turns error answers
// into thrown Errors.

export class NeedsMigrationError extends Error {
  constructor() {
    super("This tool needs a database update (supabase/migrations/20261231000004_admin_tools.sql).");
    this.name = "NeedsMigrationError";
  }
}

export async function adminToken() {
  const db = getSupabaseBrowserClient();
  const session = db ? (await db.auth.getSession()).data.session : null;
  if (!session?.access_token) throw new Error("Your session has ended. Sign in again.");
  return session.access_token as string;
}

/** Calls an /api/admin route as the signed-in staff member. Throws NeedsMigrationError when its tables are missing. */
export async function adminApi<T = Record<string, unknown>>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, headers, ...rest } = init;
  const token = await adminToken();
  const response = await fetch(path, {
    ...rest,
    headers: {
      authorization: `Bearer ${token}`,
      ...(json !== undefined ? { "content-type": "application/json" } : {}),
      ...(headers as Record<string, string> | undefined),
    },
    body: json !== undefined ? JSON.stringify(json) : rest.body,
    cache: "no-store",
  });
  const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (payload.needsMigration) throw new NeedsMigrationError();
  if (!response.ok) throw new Error(typeof payload.error === "string" ? payload.error : `Request failed (${response.status}).`);
  return payload as T;
}

/** Saves text as a file download in the browser. */
export function downloadText(filename: string, text: string, type = "text/csv;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = Object.assign(document.createElement("a"), { href: url, download: filename });
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Uploads a file with a signed upload token the route issued (storage.createSignedUploadUrl). */
export async function uploadWithToken(sign: { bucket: string; path: string; token: string }, file: File) {
  const db = getSupabaseBrowserClient();
  if (!db) throw new Error("Supabase isn't configured in this browser.");
  const { error } = await db.storage.from(sign.bucket).uploadToSignedUrl(sign.path, sign.token, file, { contentType: file.type || "application/octet-stream" });
  if (error) throw new Error(error.message || "Upload failed.");
}
