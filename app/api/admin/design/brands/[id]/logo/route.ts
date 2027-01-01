// Upload (or remove) a brand kit's logo. Body: { data_url: "data:image/...;base64,..." | null, variant?: "light" | "dark" }.
// "light" is the logo for light backgrounds (logo_url); "dark" is the version for dark backgrounds (logo_dark_url).
// SVGs are turned into PNG so the image model can read them. Saved to the public "templates" bucket.

import { NextResponse } from "next/server";

import { jsonError, verifyAdminRequest } from "@/lib/admin/server-auth";
import { parseDataUrl } from "@/lib/ai/gemini-image";
import { DESIGN_EDITOR_ROLES, isUuid } from "@/lib/design/design-input";
import { BRAND_COLUMNS } from "@/lib/design/showcase-server";

// Timestamps for the admin lists (calendar view, "Updated" column).
const STAMPS = "created_at, updated_at";

export const runtime = "nodejs";

const TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/svg+xml"]);
const MAX_BYTES = 5 * 1024 * 1024;

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await verifyAdminRequest(request, DESIGN_EDITOR_ROLES);
  if (auth.error) return auth.error;
  const db = auth.adminClient;
  const { id } = await context.params;
  if (!isUuid(id)) return jsonError("Brand kit not found.", 404);

  const body = ((await request.json().catch(() => null)) ?? {}) as { data_url?: string | null; variant?: string };
  const column = body.variant === "dark" ? "logo_dark_url" : "logo_url";
  const brand = await db.from("brand_kits").select("id, slug").eq("id", id).maybeSingle();
  if (brand.error) return jsonError(brand.error.message, 500);
  if (!brand.data) return jsonError("Brand kit not found.", 404);

  let url: string | null = null;
  if (body.data_url) {
    const image = parseDataUrl(body.data_url);
    if (!image || !TYPES.has(image.mimeType)) return jsonError("Upload a PNG, JPG, WebP or SVG logo.");
    let bytes: Buffer = Buffer.from(image.data, "base64");
    if (bytes.length > MAX_BYTES) return jsonError("The logo must be 5 MB or smaller.");
    let contentType = image.mimeType;
    if (image.mimeType === "image/svg+xml") {
      try {
        const sharp = (await import("sharp")).default;
        bytes = await sharp(bytes, { density: 300 }).resize({ width: 1200, height: 1200, fit: "inside", withoutEnlargement: false }).png().toBuffer();
        contentType = "image/png";
      } catch {
        return jsonError("That SVG couldn't be read. Try a PNG instead.");
      }
    }
    const ext = contentType === "image/png" ? "png" : contentType === "image/webp" ? "webp" : "jpg";
    const path = `brands/${brand.data.slug}/${column === "logo_dark_url" ? "logo-dark" : "logo"}-${Date.now()}.${ext}`;
    const upload = await db.storage.from("templates").upload(path, bytes, { contentType, upsert: false });
    if (upload.error) return jsonError(`The logo couldn't be saved: ${upload.error.message}`, 500);
    url = db.storage.from("templates").getPublicUrl(path).data.publicUrl;
  }

  const saved = await db
    .from("brand_kits")
    .update({ [column]: url, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select(`${BRAND_COLUMNS}, ${STAMPS}`)
    .single();
  if (saved.error) return jsonError(saved.error.message, 500);
  return NextResponse.json({ brand: saved.data });
}
