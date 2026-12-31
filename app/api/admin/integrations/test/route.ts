import { NextResponse } from "next/server";

import { jsonError } from "@/lib/admin/server-auth";
import { serviceById } from "@/lib/integrations/registry";
import { getIntegrationValues } from "@/lib/integrations/runtime";
import { auditIntegration, verifyIntegrationManager } from "@/lib/integrations/server";
import { hasProviderTest, runProviderTest, TEST_KEYS } from "@/lib/integrations/tests";

// POST { serviceId }: checks the saved (or Coolify) credentials with the
// provider using one read-only call (list models, look up the account).
// Owners and admins only. The answer never includes a key.
export async function POST(request: Request) {
  const verified = await verifyIntegrationManager(request);
  if (verified.error) return verified.error;
  const body = (await request.json().catch(() => null)) as { serviceId?: unknown } | null;
  const service = typeof body?.serviceId === "string" ? serviceById(body.serviceId) : undefined;
  if (!service) return jsonError("Unknown service.", 400);
  if (!hasProviderTest(service.id)) return jsonError("This one can't be tested yet.", 400);

  const keys = [...new Set([...service.fields.map((f) => f.key), ...(TEST_KEYS[service.id] ?? [])])];
  const values = await getIntegrationValues(...keys);
  // Services with their own test keys (Square: production or sandbox) check what they need themselves.
  const missing = TEST_KEYS[service.id] ? [] : service.fields.filter((f) => f.required && !values[f.key]).map((f) => f.label);
  const result = await runProviderTest(service.id, values, missing);

  await auditIntegration(verified.adminClient, verified.actorId, "integration_tested", { service: service.id, ok: result.ok });
  return NextResponse.json(result.ok ? { ok: `${service.name}: ${result.message}` } : { error: `${service.name} said no: ${result.message}` });
}
