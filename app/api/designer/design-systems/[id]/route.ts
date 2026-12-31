import { NextResponse } from "next/server";

import { jsonError } from "@/lib/admin/server-auth";
import { MAX_NAME_LENGTH } from "@/lib/design/design-system-import";
import {
  DESIGN_SYSTEMS_TABLE,
  LIST_COLUMNS,
  UUID_RE,
  isMissingTable,
  readJsonBody,
  tableMissingResponse,
  toSavedDesignSystem,
  verifyDesignSystemUser,
  type DesignSystemRow,
} from "@/lib/design/design-systems-server";

// One of a customer's saved design systems (see ../route.ts).
//   PATCH { name?, isDefault? }   rename / make default (isDefault: false clears it)
//   DELETE                         remove (the newest remaining one becomes the default)

type Params = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Params) {
  const { id } = await params;
  if (!UUID_RE.test(id || "")) return jsonError("Design system not found.", 404);
  const verified = await verifyDesignSystemUser(request);
  if ("error" in verified) return verified.error;
  const read = await readJsonBody(request);
  if ("error" in read) return read.error;
  const body = read.body;

  const update: Record<string, unknown> = {};
  if (body.name !== undefined) {
    const name = typeof body.name === "string" ? body.name.replace(/\s+/g, " ").trim().slice(0, MAX_NAME_LENGTH) : "";
    if (!name) return jsonError("Give the design system a name.");
    update.name = name;
  }
  if (typeof body.isDefault === "boolean") update.is_default = body.isDefault;
  if (!Object.keys(update).length) return jsonError("Nothing to change.");

  const existing = await verified.db.from(DESIGN_SYSTEMS_TABLE).select("id").eq("id", id).eq("user_id", verified.userId).maybeSingle();
  if (isMissingTable(existing.error)) return tableMissingResponse();
  if (existing.error) return jsonError("Couldn't update that design system.", 500);
  if (!existing.data) return jsonError("Design system not found.", 404);

  if (update.is_default === true) {
    const reset = await verified.db.from(DESIGN_SYSTEMS_TABLE).update({ is_default: false }).eq("user_id", verified.userId).eq("is_default", true).neq("id", id);
    if (reset.error) return jsonError("Couldn't update that design system.", 500);
  }
  const result = await verified.db.from(DESIGN_SYSTEMS_TABLE).update(update).eq("id", id).eq("user_id", verified.userId).select(LIST_COLUMNS).single();
  if (result.error || !result.data) return jsonError("Couldn't update that design system.", 500);
  return NextResponse.json({ designSystem: toSavedDesignSystem(result.data as DesignSystemRow) });
}

export async function DELETE(request: Request, { params }: Params) {
  const { id } = await params;
  if (!UUID_RE.test(id || "")) return jsonError("Design system not found.", 404);
  const verified = await verifyDesignSystemUser(request);
  if ("error" in verified) return verified.error;

  const removed = await verified.db.from(DESIGN_SYSTEMS_TABLE).delete().eq("id", id).eq("user_id", verified.userId).select("id, is_default");
  if (isMissingTable(removed.error)) return tableMissingResponse();
  if (removed.error) return jsonError("Couldn't delete that design system.", 500);
  const row = (removed.data ?? [])[0] as { id: string; is_default: boolean } | undefined;
  if (!row) return jsonError("Design system not found.", 404);

  if (row.is_default) {
    const next = await verified.db.from(DESIGN_SYSTEMS_TABLE).select("id").eq("user_id", verified.userId).order("created_at", { ascending: false }).limit(1);
    const nextId = (next.data ?? [])[0]?.id;
    if (nextId) await verified.db.from(DESIGN_SYSTEMS_TABLE).update({ is_default: true }).eq("id", nextId).eq("user_id", verified.userId);
  }
  return NextResponse.json({ ok: true });
}
