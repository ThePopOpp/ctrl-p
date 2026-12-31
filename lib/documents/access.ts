// Who may open an invoice, receipt or quote (app/api/payments/[paymentId]/document,
// app/api/quotes/[orderId]/document). These used to render for anyone holding
// the id. Now the caller must be signed in (bearer token from the browser
// session; the /documents/* pages attach it) and be staff, the order's owner,
// or, for guest checkouts, a signed-in customer whose confirmed email matches.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { getServerSupabaseConfig, jsonError } from "@/lib/admin/server-auth";

/** Roles that see every customer's documents (verifyAdminRequest's default list). */
export const DOCUMENT_STAFF_ROLES = ["super_admin", "admin", "employee", "staff", "customer_support"] as const;

export type DocumentViewer = {
  userId: string;
  /** Lower-cased email, only when the auth account's email is confirmed. */
  confirmedEmail: string | null;
  isStaff: boolean;
};

export type DocumentOwner = {
  /** orders.user_id and/or payments.user_id */
  userIds: (string | null | undefined)[];
  /** orders.customer_email (guest checkouts), billing contact email, etc. */
  emails: (string | null | undefined)[];
};

const norm = (value: string | null | undefined) => String(value || "").trim().toLowerCase();

/** Pure ownership rule, shared by both document routes. */
export function canViewDocument(viewer: DocumentViewer, owner: DocumentOwner): boolean {
  if (viewer.isStaff) return true;
  if (owner.userIds.some((id) => !!id && id === viewer.userId)) return true;
  if (!viewer.confirmedEmail) return false;
  return owner.emails.some((email) => norm(email) !== "" && norm(email) === viewer.confirmedEmail);
}

/**
 * Checks the bearer token and loads the viewer. Returns a service-role client
 * for loading the document; callers must run canViewDocument before rendering.
 */
export async function verifyDocumentViewer(
  request: Request,
): Promise<{ viewer: DocumentViewer; db: SupabaseClient; error?: undefined } | { error: Response; viewer?: undefined; db?: undefined }> {
  const config = getServerSupabaseConfig();
  if (config.error) return { error: config.error };

  const accessToken = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!accessToken) return { error: jsonError("Sign in to view this document.", 401) };

  const userClient = createClient(config.supabaseUrl, config.publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
  const auth = await userClient.auth.getUser(accessToken);
  const user = auth.data.user;
  if (auth.error || !user?.id) return { error: jsonError("Your session has expired. Sign in again.", 401) };

  const db = createClient(config.supabaseUrl, config.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const profile = await db.from("users").select("role, status, deleted_at").eq("id", user.id).maybeSingle();
  const row = profile.data as { role?: string | null; status?: string | null; deleted_at?: string | null } | null;
  if (row?.deleted_at || (row?.status && !["active", "pending"].includes(row.status))) {
    return { error: jsonError("Your account is not active.", 403) };
  }
  const isStaff = !!row && row.status === "active" && (DOCUMENT_STAFF_ROLES as readonly string[]).includes(String(row.role || ""));

  return {
    db,
    viewer: {
      userId: user.id,
      confirmedEmail: user.email && user.email_confirmed_at ? norm(user.email) : null,
      isStaff,
    },
  };
}

/**
 * Links sent before the sign-in gate pointed at the API routes directly. When a
 * browser opens one (no token, wants HTML), send it to the viewer page, which
 * signs the person in and comes back. Returns null for API (token) requests.
 */
export function redirectBrowserToViewer(request: Request, viewerPath: string): Response | null {
  if (request.headers.get("authorization")) return null;
  const accept = request.headers.get("accept") || "";
  if (!accept.includes("text/html")) return null;
  const url = new URL(request.url);
  return new Response(null, { status: 307, headers: { Location: `${viewerPath}${url.search}`, "Cache-Control": "no-store" } });
}
