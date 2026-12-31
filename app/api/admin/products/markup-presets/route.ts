import { NextResponse } from "next/server";

import { jsonError, verifyAdminRequest } from "@/lib/admin/server-auth";
import { FINANCE_ROLES } from "@/lib/rbac/roles";
import { PRESET_COLUMNS, presetCode, toMarkupPreset, validatePresetPatch } from "@/lib/products/markup-presets";

export const dynamic = "force-dynamic";

const STAFF_ROLES = ["super_admin", "admin", "employee", "staff", "production_manager"];

// GET /api/admin/products/markup-presets[?all=1]
// The pricing_tiers rows as markup presets for products. Staff only (tiers
// carry margin targets). Inactive tiers are included only with ?all=1.
export async function GET(request: Request) {
  const verified = await verifyAdminRequest(request, STAFF_ROLES);
  if (verified.error) return verified.error;

  const all = new URL(request.url).searchParams.get("all") === "1";
  let query = verified.adminClient.from("pricing_tiers").select(PRESET_COLUMNS).order("sort_order").order("code");
  if (!all) query = query.eq("is_active", true);

  const { data, error } = await query;
  if (error) return jsonError(error.message, 500);
  return NextResponse.json({ presets: (data ?? []).map(toMarkupPreset) });
}

// PATCH /api/admin/products/markup-presets  { id, ...changes }
// Owner/Admin only. Changes the preset; products that already used it keep
// their own markup (a preset fills values, it is not a live link).
export async function PATCH(request: Request) {
  const verified = await verifyAdminRequest(request, FINANCE_ROLES);
  if (verified.error) return verified.error;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body.id !== "string") return jsonError("id is required.");

  const result = validatePresetPatch(body);
  if ("error" in result) return jsonError(result.error);
  if (!Object.keys(result.patch).length) return jsonError("Nothing to update.");

  const db = verified.adminClient;
  if (body.is_default === true) {
    // One default at a time (unique partial index on is_default).
    await db.from("pricing_tiers").update({ is_default: false }).eq("is_default", true).neq("id", body.id);
  }
  const update = { ...result.patch, ...(body.is_default === true ? { is_default: true } : {}) };

  const { data, error } = await db.from("pricing_tiers").update(update).eq("id", body.id).select(PRESET_COLUMNS).maybeSingle();
  if (error) return jsonError(error.message, 400);
  if (!data) return jsonError("Preset not found.", 404);
  return NextResponse.json({ preset: toMarkupPreset(data) });
}

// POST /api/admin/products/markup-presets  { name, markup_pct, rounding_rule?, min_margin_pct?, description? }
export async function POST(request: Request) {
  const verified = await verifyAdminRequest(request, FINANCE_ROLES);
  if (verified.error) return verified.error;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return jsonError("Invalid JSON body.");
  if (!String(body.name ?? "").trim()) return jsonError("A name is required.");
  if (body.markup_pct === undefined && body.default_markup_pct === undefined) return jsonError("A markup is required.");

  const result = validatePresetPatch(body);
  if ("error" in result) return jsonError(result.error);

  const db = verified.adminClient;
  const { data: existing } = await db.from("pricing_tiers").select("code, sort_order");
  const codes = new Set(((existing ?? []) as { code: string }[]).map((r) => r.code));
  const base = body.code ? presetCode(String(body.code)) : presetCode(String(body.name));
  let code = base;
  for (let n = 2; codes.has(code); n++) code = `${base}-${n}`;
  const nextSort = ((existing ?? []) as { sort_order: number | null }[]).reduce((max, r) => Math.max(max, r.sort_order ?? 0), 0) + 10;

  const { data, error } = await db
    .from("pricing_tiers")
    .insert({
      code,
      name: result.patch.name,
      description: result.patch.description ?? null,
      default_markup_pct: result.patch.default_markup_pct,
      min_margin_pct: result.patch.min_margin_pct ?? null,
      rounding_rule: result.patch.rounding_rule ?? "charm_99",
      is_active: result.patch.is_active ?? true,
      sort_order: result.patch.sort_order ?? nextSort,
    })
    .select(PRESET_COLUMNS)
    .single();
  if (error) return jsonError(error.message, 400);
  return NextResponse.json({ preset: toMarkupPreset(data) }, { status: 201 });
}
