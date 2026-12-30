import { describe, expect, it, vi } from "vitest";
import { createMcpHandler } from "@modelcontextprotocol/server";

import type { McpContext } from "./auth";
import { createCtrlPServer } from "./server";

// Protocol-level checks with a fake database: what ChatGPT and Claude see in
// tools/list, and that a high-risk dashboard action only prepares.

type Call = { table: string; ops: string[]; args: unknown[][] };

function fakeDb(calls: Call[]) {
  return {
    from(table: string) {
      const call: Call = { table, ops: [], args: [] };
      calls.push(call);
      const result = () =>
        table === "mcp_confirmations"
          ? { data: { id: "9b0c3c3e-1d2f-4c1e-9a55-2b1f0c9d7e11", expires_at: "2026-12-30T00:15:00Z" }, error: null }
          : { data: null, error: null };
      const chain: Record<string, unknown> = new Proxy({}, {
        get(_t, prop) {
          if (prop === "then") return (resolve: (v: unknown) => void) => resolve(result());
          return (...args: unknown[]) => {
            call.ops.push(String(prop));
            call.args.push(args);
            return chain;
          };
        },
      });
      return chain;
    },
  };
}

function context(calls: Call[], staff = true): McpContext {
  return {
    db: fakeDb(calls) as unknown as McpContext["db"],
    user: { id: "u1", email: "staff@controlp.io", name: "Staff", role: "admin", clientId: "chatgpt", staff, admin: staff },
    token: "test-token",
    origin: "https://controlp.io",
    catalog: [],
    handlers: new Map(),
  };
}

async function rpc(ctx: McpContext, method: string, params: Record<string, unknown> = {}) {
  const handler = createMcpHandler(() => createCtrlPServer(ctx));
  const res = await handler.fetch(
    new Request("http://localhost/api/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
    { authInfo: { token: "test-token", clientId: "chatgpt", scopes: [], extra: { userId: "u1" } } },
  );
  const text = await res.text();
  const json = res.headers.get("content-type")?.includes("event-stream")
    ? JSON.parse(text.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5)).join(""))
    : JSON.parse(text);
  return json as { result?: Record<string, unknown>; error?: unknown };
}

describe("MCP server", () => {
  it("initializes with instructions", async () => {
    const out = await rpc(context([]), "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "0" } });
    const result = out.result as { serverInfo: { name: string }; instructions: string };
    expect(result.serverInfo.name).toBe("ctrlp");
    expect(result.instructions).toMatch(/confirm_action/);
    expect(result.instructions).toMatch(/admin_action/);
  });

  it("lists search/fetch in ChatGPT's shape and annotates risk", async () => {
    const out = await rpc(context([]), "tools/list");
    const tools = (out.result as { tools: { name: string; inputSchema: { properties: Record<string, unknown>; required?: string[] }; annotations?: Record<string, boolean> }[] }).tools;
    const byName = new Map(tools.map((t) => [t.name, t]));
    for (const name of ["search", "fetch", "admin_actions_list", "admin_get", "admin_action", "product_ai_import", "product_price_quote", "product_generate_photo", "product_bulk", "product_share", "product_placements_list", "product_placement_set", "product_placement_remove", "pricing_presets_list", "pricing_preset_save", "confirm_action", "record_list"]) {
      expect(byName.has(name), name).toBe(true);
    }
    expect(Object.keys(byName.get("search")!.inputSchema.properties)).toEqual(["query"]);
    expect(byName.get("search")!.inputSchema.required).toEqual(["query"]);
    expect(Object.keys(byName.get("fetch")!.inputSchema.properties)).toEqual(["id"]);
    for (const name of ["search", "fetch", "admin_get", "admin_actions_list", "product_price_quote", "product_placements_list"]) {
      expect(byName.get(name)!.annotations?.readOnlyHint, name).toBe(true);
    }
    for (const name of ["product_generate_photo", "product_bulk", "product_share", "product_placement_remove", "confirm_action", "record_delete"]) {
      expect(byName.get(name)!.annotations?.destructiveHint, name).toBe(true);
    }
    expect(byName.get("admin_action")!.annotations?.readOnlyHint).toBe(false);
  });

  it("gives non-staff only whoami", async () => {
    const out = await rpc(context([], false), "tools/list");
    expect((out.result as { tools: { name: string }[] }).tools.map((t) => t.name)).toEqual(["whoami"]);
  });

  it("prepares a high-risk dashboard action instead of running it", async () => {
    const calls: Call[] = [];
    const out = await rpc(context(calls), "tools/call", {
      name: "admin_action",
      arguments: { method: "POST", path: "/api/admin/payments/3f0b8a8e-6c1d-4a5e-9d7b-1c2e3f4a5b6c/refund", body: { amount: 10, reason: "test" } },
    });
    const content = (out.result as { content: { text: string }[]; isError?: boolean }).content[0].text;
    const data = JSON.parse(content);
    expect(data.needs_confirmation).toBe(true);
    expect(data.confirmation_id).toBe("9b0c3c3e-1d2f-4c1e-9a55-2b1f0c9d7e11");
    expect(data.ask).toMatch(/Refunds money: POST \/api\/admin\/payments\/.*\/refund/);
    const stored = calls.find((c) => c.table === "mcp_confirmations")!;
    const row = stored.args[stored.ops.indexOf("insert")][0] as { tool: string; payload: { path: string } };
    expect(row.tool).toBe("admin_action");
    expect(row.payload.path).toMatch(/\/refund$/);
    expect(JSON.stringify(row)).not.toContain("test-token");
    expect(calls.some((c) => c.table === "mcp_audit_log")).toBe(true);
  });

  it("runs a dashboard route in-process with the caller's token", async () => {
    // No Supabase env: the route's own verifyAdminRequest answers 500 before any
    // network call, which proves the module was imported and its GET handler ran.
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    try {
      const out = await rpc(context([]), "tools/call", { name: "admin_get", arguments: { path: "/api/admin/messaging/config" } });
      const result = out.result as { content: { text: string }[]; isError?: boolean };
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toMatch(/^GET \/api\/admin\/messaging\/config answered 500: Supabase public environment variables are not configured/);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("refuses paths outside the catalog", async () => {
    const out = await rpc(context([]), "tools/call", { name: "admin_action", arguments: { method: "POST", path: "/api/checkout/order", body: {} } });
    const result = out.result as { content: { text: string }[]; isError?: boolean };
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toMatch(/isn't a dashboard action/);
  });
});
