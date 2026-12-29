import { NextResponse } from "next/server";

import { jsonError, verifyAdminRequest } from "@/lib/admin/server-auth";
import { AI_IMPORT_NOT_CONFIGURED, AiImportError, aiImportConfigured, parseImportUrl, runAiImport, type ImportStage } from "@/lib/products/ai-import";

export const runtime = "nodejs";
export const maxDuration = 180;

const PRODUCT_ROLES = ["super_admin", "admin", "employee", "staff", "production_manager"];

// POST /api/admin/products/ai-import  { url }  → { product_id }
//
// Staff-only. Single URL, no crawling. With ?stream=1 the response is NDJSON
// progress lines ({"stage":"fetching"} … then {"product_id":…} or {"error":…})
// so the import dialog can show real progress.
export async function POST(request: Request) {
  const verified = await verifyAdminRequest(request, PRODUCT_ROLES);
  if (verified.error) return verified.error;

  if (!aiImportConfigured()) return jsonError(AI_IMPORT_NOT_CONFIGURED, 501);

  const body = (await request.json().catch(() => null)) as { url?: unknown } | null;
  const url = parseImportUrl(body?.url);
  if (!url) return jsonError("Enter a full public web address, starting with https://.");

  const db = verified.adminClient;
  const actorId = verified.actorId;

  if (new URL(request.url).searchParams.get("stream") !== "1") {
    try {
      const result = await runAiImport({ url, db, actorId });
      return NextResponse.json(result);
    } catch (error) {
      return importError(error);
    }
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (payload: Record<string, unknown>) => controller.enqueue(encoder.encode(`${JSON.stringify(payload)}\n`));
      try {
        const result = await runAiImport({ url, db, actorId, onStage: (stage: ImportStage) => send({ stage }) });
        send(result);
      } catch (error) {
        const { message, status } = describe(error);
        send({ error: message, status });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" },
  });
}

function describe(error: unknown): { message: string; status: number } {
  if (error instanceof AiImportError) return { message: error.message, status: error.status };
  console.error("[ai-import]", error);
  return { message: "The import failed unexpectedly. Try again, or add the product by hand.", status: 500 };
}

function importError(error: unknown) {
  const { message, status } = describe(error);
  return jsonError(message, status);
}
