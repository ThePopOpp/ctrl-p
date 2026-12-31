import { NextResponse } from "next/server";

import { jsonError } from "@/lib/admin/server-auth";
import { parseDesignSystem, sanitizeDesignSystem } from "@/lib/design/design-system-import";
import {
  DESIGN_SYSTEMS_TABLE,
  FULL_COLUMNS,
  LIST_COLUMNS,
  MAX_DESIGN_SYSTEMS_PER_USER,
  MAX_SOURCE_TEXT,
  UUID_RE,
  isMissingTable,
  readJsonBody,
  tableMissingResponse,
  toSavedDesignSystem,
  verifyDesignSystemUser,
  type DesignSystemRow,
} from "@/lib/design/design-systems-server";

// A signed-in customer's saved design systems (brand kits imported from Figma,
// design tokens, CSS, Tailwind or an AI chat), for the designer's Colors &
// Brand tool and /dashboard/customer/design-systems.
//   GET               → { designSystems, available }   (available: false until the migration is applied)
//   GET ?id=          → { designSystem }                 (includes sourceText)
//   POST { designSystem, sourceText?, isDefault? }       (or { text, name? } to parse here)
// PATCH / DELETE: ./[id]/route.ts

export async function GET(request: Request) {
  const verified = await verifyDesignSystemUser(request);
  if ("error" in verified) return verified.error;

  const id = new URL(request.url).searchParams.get("id");
  if (id) {
    if (!UUID_RE.test(id)) return jsonError("Design system not found.", 404);
    const one = await verified.db.from(DESIGN_SYSTEMS_TABLE).select(FULL_COLUMNS).eq("id", id).eq("user_id", verified.userId).maybeSingle();
    if (isMissingTable(one.error)) return tableMissingResponse();
    if (one.error) return jsonError("Couldn't load that design system.", 500);
    if (!one.data) return jsonError("Design system not found.", 404);
    return NextResponse.json({ designSystem: toSavedDesignSystem(one.data as DesignSystemRow) });
  }

  const list = await verified.db
    .from(DESIGN_SYSTEMS_TABLE)
    .select(LIST_COLUMNS)
    .eq("user_id", verified.userId)
    .order("is_default", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(MAX_DESIGN_SYSTEMS_PER_USER);
  // Before the migration is applied: an empty list, never an error page.
  if (isMissingTable(list.error)) return NextResponse.json({ designSystems: [], available: false });
  if (list.error) return jsonError("Couldn't load your design systems.", 500);
  return NextResponse.json({ designSystems: ((list.data ?? []) as DesignSystemRow[]).map(toSavedDesignSystem), available: true });
}

export async function POST(request: Request) {
  const verified = await verifyDesignSystemUser(request);
  if ("error" in verified) return verified.error;
  const read = await readJsonBody(request);
  if ("error" in read) return read.error;
  const body = read.body;

  const sourceText = typeof body.sourceText === "string" ? body.sourceText.slice(0, MAX_SOURCE_TEXT) : typeof body.text === "string" ? body.text.slice(0, MAX_SOURCE_TEXT) : null;
  // The browser parses and previews; the server validates again (or parses raw text itself).
  let candidate: unknown = body.designSystem;
  if (!candidate && typeof body.text === "string") candidate = parseDesignSystem(body.text, { name: typeof body.name === "string" ? body.name : undefined });
  const clean = sanitizeDesignSystem(candidate);
  if (!clean.value) return jsonError(clean.error || "Nothing to save.", 422);

  const count = await verified.db.from(DESIGN_SYSTEMS_TABLE).select("id", { count: "exact", head: true }).eq("user_id", verified.userId);
  if (isMissingTable(count.error)) return tableMissingResponse();
  if (count.error) return jsonError("Couldn't save your design system.", 500);
  if ((count.count ?? 0) >= MAX_DESIGN_SYSTEMS_PER_USER) {
    return jsonError(`You can save up to ${MAX_DESIGN_SYSTEMS_PER_USER} design systems. Delete one to add another.`, 409);
  }

  // The first one saved becomes the default.
  const makeDefault = body.isDefault === true || (count.count ?? 0) === 0;
  if (makeDefault) {
    const reset = await verified.db.from(DESIGN_SYSTEMS_TABLE).update({ is_default: false }).eq("user_id", verified.userId).eq("is_default", true);
    if (reset.error) return jsonError("Couldn't save your design system.", 500);
  }

  const v = clean.value;
  const insert = await verified.db
    .from(DESIGN_SYSTEMS_TABLE)
    .insert({
      user_id: verified.userId,
      name: v.name,
      source: v.source,
      colors: v.colors,
      fonts: v.fonts,
      radius: v.radius,
      logo_url: v.logoUrl,
      warnings: v.warnings,
      source_text: sourceText,
      is_default: makeDefault,
    })
    .select(LIST_COLUMNS)
    .single();
  if (isMissingTable(insert.error)) return tableMissingResponse();
  if (insert.error || !insert.data) return jsonError("Couldn't save your design system.", 500);
  return NextResponse.json({ designSystem: toSavedDesignSystem(insert.data as DesignSystemRow) }, { status: 201 });
}
