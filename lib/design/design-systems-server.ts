import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

import { getServerSupabaseConfig, jsonError } from "@/lib/admin/server-auth";
import type { ImportedColor, ImportedFonts } from "@/lib/design/design-system-import";

// Shared by app/api/designer/design-systems (customers' saved design systems,
// table customer_design_systems, migration 20261231000001). Customers send their
// Supabase access token as a Bearer header, like the design-drafts API.

export const DESIGN_SYSTEMS_TABLE = "customer_design_systems";
export const MAX_DESIGN_SYSTEMS_PER_USER = 50;
export const MAX_BODY_BYTES = 700000;
export const MAX_SOURCE_TEXT = 200000;

export const LIST_COLUMNS = "id, name, source, colors, fonts, radius, logo_url, warnings, is_default, created_at, updated_at";
export const FULL_COLUMNS = `${LIST_COLUMNS}, source_text`;

export type DesignSystemRow = {
  id: string;
  name: string;
  source: string;
  colors: ImportedColor[] | null;
  fonts: ImportedFonts | null;
  radius: number | string | null;
  logo_url: string | null;
  warnings: string[] | null;
  is_default: boolean;
  created_at: string;
  updated_at: string;
  source_text?: string | null;
};

export type SavedDesignSystem = {
  id: string;
  name: string;
  source: string;
  colors: ImportedColor[];
  fonts: ImportedFonts;
  radius: number | null;
  logoUrl: string | null;
  warnings: string[];
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
  sourceText?: string | null;
};

export function toSavedDesignSystem(row: DesignSystemRow): SavedDesignSystem {
  const out: SavedDesignSystem = {
    id: row.id,
    name: row.name,
    source: row.source,
    colors: Array.isArray(row.colors) ? row.colors : [],
    fonts: row.fonts && typeof row.fonts === "object" ? row.fonts : {},
    radius: row.radius === null || row.radius === undefined ? null : Number(row.radius),
    logoUrl: row.logo_url,
    warnings: Array.isArray(row.warnings) ? row.warnings : [],
    isDefault: !!row.is_default,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  if (row.source_text !== undefined) out.sourceText = row.source_text;
  return out;
}

/** The table isn't there yet (migration not applied): PostgREST PGRST205 / Postgres 42P01. */
export function isMissingTable(error: { code?: string; message?: string } | null | undefined) {
  if (!error) return false;
  return error.code === "PGRST205" || error.code === "42P01" || /could not find the table|relation .* does not exist/i.test(error.message || "");
}

export function tableMissingResponse() {
  return NextResponse.json(
    { error: "Saving design systems to your account isn't available yet. Your design system is still saved in this browser.", code: "design_systems_unavailable" },
    { status: 503 },
  );
}

/** A signed-in, active customer (any role may save their own design systems). */
export async function verifyDesignSystemUser(request: Request): Promise<{ error: NextResponse } | { userId: string; db: SupabaseClient }> {
  const config = getServerSupabaseConfig();
  if (config.error) return { error: config.error };

  const accessToken = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!accessToken) return { error: jsonError("Sign in to save design systems to your account.", 401) };

  const userClient = createClient(config.supabaseUrl, config.publishableKey, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const auth = await userClient.auth.getUser(accessToken);
  const userId = auth.data.user?.id;
  if (auth.error || !userId) return { error: jsonError("Your session has expired. Sign in again.", 401) };

  // Service role after the session check; every query below is scoped to user_id.
  const db = createClient(config.supabaseUrl, config.serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const profile = await db.from("users").select("id, status, deleted_at").eq("id", userId).maybeSingle();
  if (profile.error || !profile.data) return { error: jsonError("Account not found.", 404) };
  if (profile.data.deleted_at || !["active", "pending"].includes(String(profile.data.status || ""))) {
    return { error: jsonError("Your account is not active.", 403) };
  }
  return { userId, db };
}

/** Reads a JSON body, refusing anything over MAX_BODY_BYTES. */
export async function readJsonBody(request: Request): Promise<{ body: Record<string, unknown> } | { error: NextResponse }> {
  const declared = Number(request.headers.get("content-length") || 0);
  if (declared > MAX_BODY_BYTES) return { error: jsonError("That design system is too large to save (limit about 700 KB). Try a smaller logo.", 413) };
  const text = await request.text().catch(() => "");
  if (text.length > MAX_BODY_BYTES) return { error: jsonError("That design system is too large to save (limit about 700 KB). Try a smaller logo.", 413) };
  try {
    const body = JSON.parse(text || "null");
    if (!body || typeof body !== "object" || Array.isArray(body)) return { error: jsonError("A JSON object is required.") };
    return { body: body as Record<string, unknown> };
  } catch {
    return { error: jsonError("The request body isn't valid JSON.") };
  }
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
