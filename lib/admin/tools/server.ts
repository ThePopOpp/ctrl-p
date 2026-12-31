import { NextResponse } from "next/server";

import { jsonError } from "@/lib/admin/server-auth";

// Shared bits for the admin tool routes (Reports, Plans, Knowledge, Prospects,
// Documents, Media). Their tables come from
// supabase/migrations/20261231000004_admin_tools.sql; until that has run the
// routes answer 200 { needsMigration: true } so the pages can show a
// "needs database update" notice instead of an error.

type DbError = { code?: string; message?: string } | null | undefined;

/** The table (or bucket) isn't there yet: the migration hasn't been applied. */
export function isMissingTable(error: DbError, name?: string) {
  if (!error) return false;
  if (error.code === "42P01" || error.code === "PGRST205" || error.code === "PGRST204") return true;
  const message = error.message ?? "";
  if (/schema cache|does not exist|relation .* not found/i.test(message)) return true;
  return !!name && message.includes(name) && /not found|missing/i.test(message);
}

export function needsMigration(extra: Record<string, unknown> = {}) {
  return NextResponse.json({ needsMigration: true, migration: "20261231000004_admin_tools.sql", ...extra });
}

/** Answers a Supabase error: the migration notice when the table is missing, else a 500. */
export function dbError(error: DbError, table?: string) {
  if (isMissingTable(error, table)) return needsMigration();
  return jsonError(error?.message || "Database error.", 500);
}

export async function readJson<T = Record<string, unknown>>(request: Request): Promise<T | null> {
  try {
    const body = await request.json();
    return body && typeof body === "object" ? (body as T) : null;
  } catch {
    return null;
  }
}

/** A trimmed string, or null when empty / not a string. Cut to `max` characters. */
export function str(value: unknown, max = 2000): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

/** A YYYY-MM-DD date, or null. */
export function day(value: unknown): string | null {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
}

export function uuid(value: unknown): string | null {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value) ? value : null;
}

export function strList(value: unknown, maxItems = 20, maxLength = 60): string[] {
  const raw = Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : [];
  return Array.from(new Set(raw.map((item) => (typeof item === "string" ? item.trim().slice(0, maxLength) : "")).filter(Boolean))).slice(0, maxItems);
}

/** Copies the keys of `body` that `pick` knows how to read; skips the rest. */
export function pickPatch(body: Record<string, unknown>, pick: Record<string, (value: unknown) => unknown>) {
  const patch: Record<string, unknown> = {};
  for (const [key, read] of Object.entries(pick)) {
    if (key in body) patch[key] = read(body[key]);
  }
  return patch;
}

export type StaffMember = { id: string; full_name: string | null; email: string | null; role: string };

/** Active admin-console staff, for owner / assignee pickers. */
export async function loadStaff(db: import("@supabase/supabase-js").SupabaseClient): Promise<StaffMember[]> {
  const { ADMIN_CONSOLE_ROLES } = await import("@/lib/rbac/roles");
  const { data } = await db
    .from("users")
    .select("id, full_name, email, role")
    .in("role", [...ADMIN_CONSOLE_ROLES])
    .eq("status", "active")
    .is("deleted_at", null)
    .order("full_name");
  return (data ?? []) as StaffMember[];
}
