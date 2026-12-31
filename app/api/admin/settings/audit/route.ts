import { NextResponse } from "next/server";

import { jsonError, verifyAdminRequest } from "@/lib/admin/server-auth";
import { INTEGRATION_MANAGER_ROLES } from "@/lib/integrations/server";

// Settings -> Audit log. GET ?source=admin (default): recent admin actions
// from activity_logs (any admin console role). GET ?source=mcp: calls made
// through the Ctrl+P MCP connector (owners and admins). ?limit up to 300.
export async function GET(request: Request) {
  const verified = await verifyAdminRequest(request);
  if (verified.error) return verified.error;
  const url = new URL(request.url);
  const source = url.searchParams.get("source") === "mcp" ? "mcp" : "admin";
  const limit = Math.min(Math.max(Number(url.searchParams.get("limit")) || 150, 1), 300);
  const db = verified.adminClient;

  let rows: { id: string; actor_id: string | null; action: string; target: string | null; detail: Record<string, unknown> | null; ok: boolean | null; created_at: string }[] = [];
  if (source === "mcp") {
    if (!INTEGRATION_MANAGER_ROLES.includes(verified.actor.role)) return jsonError("Only owners and admins can see the connector log.", 403);
    const { data, error } = await db
      .from("mcp_audit_log")
      .select("id, user_id, client_id, tool, target_table, target_id, ok, error, created_at")
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) return jsonError("Couldn't load the connector log.", 500);
    rows = (data ?? []).map((r) => ({
      id: String(r.id),
      actor_id: r.user_id,
      action: r.tool,
      target: r.target_table ? `${r.target_table}${r.target_id ? ` ${r.target_id}` : ""}` : null,
      detail: { ...(r.client_id ? { client: r.client_id } : {}), ...(r.error ? { error: r.error } : {}) },
      ok: r.ok,
      created_at: r.created_at,
    }));
  } else {
    const { data, error } = await db
      .from("activity_logs")
      .select("id, actor_id, action, entity_type, entity_id, details, created_at")
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) return jsonError("Couldn't load the audit log.", 500);
    rows = (data ?? []).map((r) => ({
      id: r.id,
      actor_id: r.actor_id,
      action: r.action,
      target: r.entity_type ? `${r.entity_type}${r.entity_id ? ` ${String(r.entity_id).slice(0, 8)}` : ""}` : null,
      detail: r.details ?? null,
      ok: null,
      created_at: r.created_at,
    }));
  }

  const actorIds = [...new Set(rows.map((r) => r.actor_id).filter((id): id is string => Boolean(id)))];
  const { data: people } = actorIds.length
    ? await db.from("users").select("id, email, full_name").in("id", actorIds)
    : { data: [] as { id: string; email: string | null; full_name: string | null }[] };
  const who = new Map((people ?? []).map((p) => [p.id, p.full_name || p.email || null]));

  return NextResponse.json({
    source,
    rows: rows.map((r) => ({ ...r, actor: r.actor_id ? who.get(r.actor_id) ?? null : null })),
  });
}
