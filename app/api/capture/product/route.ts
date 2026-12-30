import { NextResponse } from "next/server";

import { jsonError, verifyAdminRequest } from "@/lib/admin/server-auth";
import { AiImportError } from "@/lib/products/ai-import";
import { runCaptureImport, type CaptureSaveBody } from "@/lib/products/capture-import";

export const runtime = "nodejs";
export const maxDuration = 120;

// POST /api/capture/product
// The extension's "Save as draft". Takes the same body the extension used to
// send to POST /api/cards and creates a DRAFT row in `products` instead of a
// product card. Responds with the product id and the editor URL.
//
// Product Cards are retired: new captures always land in the one catalog.
export async function POST(request: Request) {
  const verified = await verifyAdminRequest(request);
  if (verified.error) return verified.error;

  let body: CaptureSaveBody;
  try {
    body = (await request.json()) as CaptureSaveBody;
  } catch {
    return jsonError("Invalid JSON body.");
  }
  if (!body?.title?.trim()) return jsonError("A title is required.");

  try {
    const result = await runCaptureImport({ db: verified.adminClient, actorId: verified.actorId, body });
    const origin = new URL(request.url).origin;
    return NextResponse.json(
      {
        product: { id: result.product_id, sku: result.sku, status: "draft" },
        product_id: result.product_id,
        editor_path: result.editor_path,
        editor_url: `${origin}${result.editor_path}`,
        warnings: result.warnings,
      },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof AiImportError) return jsonError(error.message, error.status);
    console.error("[capture/product]", error);
    return jsonError(error instanceof Error ? error.message : "Could not save the draft.", 500);
  }
}
