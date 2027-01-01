// Generate a style's preview tile with Gemini: the style's recipe filled with a
// real brand that uses it (or the brand in the body), as flat artwork. Saved to
// templates/styles/ and set as the style's preview_url.
// Body: { brand_kit_id?: uuid, kind?: product kind }.

import { NextResponse } from "next/server";

import { jsonError, verifyAdminRequest } from "@/lib/admin/server-auth";
import { fetchImageAsInline, GeminiImageError, generateImage, geminiConfigured } from "@/lib/ai/gemini-image";
import { DESIGN_EDITOR_ROLES, isUuid, PRODUCT_KINDS } from "@/lib/design/design-input";
import { brandSample, brandVars, KIND_LABELS, kindAspect, previewBrand, styleArtworkPrompt, type BrandKit, type DesignStyle } from "@/lib/design/showcase";
import { BRAND_COLUMNS, STYLE_COLUMNS } from "@/lib/design/showcase-server";

// Timestamps for the admin lists (calendar view, "Updated" column).
const STAMPS = "created_at, updated_at";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await verifyAdminRequest(request, DESIGN_EDITOR_ROLES);
  if (auth.error) return auth.error;
  const db = auth.adminClient;
  const { id } = await context.params;
  if (!isUuid(id)) return jsonError("Style not found.", 404);
  if (!geminiConfigured()) return jsonError("Previews aren't available: GEMINI_API_KEY isn't configured on the server.", 501);

  const body = ((await request.json().catch(() => null)) ?? {}) as { brand_kit_id?: string; kind?: string };
  const [styleResult, brandsResult] = await Promise.all([
    db.from("design_styles").select(STYLE_COLUMNS).eq("id", id).maybeSingle(),
    db.from("brand_kits").select(BRAND_COLUMNS).order("sort"),
  ]);
  if (styleResult.error) return jsonError(styleResult.error.message, 500);
  const style = styleResult.data as DesignStyle | null;
  if (!style) return jsonError("Style not found.", 404);
  const brands = (brandsResult.data ?? []) as BrandKit[];

  const chosen = body.brand_kit_id ? brands.find((b) => b.id === body.brand_kit_id) : undefined;
  if (body.brand_kit_id && !chosen) return jsonError("That brand kit doesn't exist.");
  const brand = style.artwork_only ? null : chosen ?? previewBrand(style, brands);
  const kinds = style.kinds ?? [];
  const kind = body.kind && (PRODUCT_KINDS as readonly string[]).includes(body.kind) ? body.kind : kinds.find((k) => !brand || (brand.kinds ?? []).includes(k)) ?? kinds[0] ?? "sign";
  const label = KIND_LABELS[kind] ?? "sign";

  const vars = brand ? brandVars(brand, brandSample(brand, kind), label) : { product: label };
  const { prompt } = styleArtworkPrompt(style, vars, { fonts: brand?.fonts });
  const logoUrl = brand ? brand.logo_url ?? brand.logo_dark_url ?? null : null;
  const logo = logoUrl ? await fetchImageAsInline(logoUrl) : null;
  const fullPrompt = logo ? `${prompt}\nThe attached image is the business's real logo: place it in the design and reproduce it faithfully.` : prompt;

  let image;
  try {
    image = await generateImage({ prompt: fullPrompt, images: logo ? [logo] : [], aspectRatio: kindAspect(kind) });
  } catch (e) {
    if (e instanceof GeminiImageError) return jsonError(e.message, e.status);
    return jsonError(e instanceof Error ? e.message : "Preview generation failed.", 502);
  }

  const ext = image.mimeType === "image/png" ? "png" : image.mimeType === "image/webp" ? "webp" : "jpg";
  const path = `styles/${style.slug}-${Date.now()}.${ext}`;
  const upload = await db.storage.from("templates").upload(path, Buffer.from(image.data, "base64"), { contentType: image.mimeType, upsert: false });
  if (upload.error) return jsonError(`The preview was made but couldn't be saved: ${upload.error.message}`, 500);
  const url = db.storage.from("templates").getPublicUrl(path).data.publicUrl;

  const saved = await db.from("design_styles").update({ preview_url: url, updated_at: new Date().toISOString() }).eq("id", id).select(`${STYLE_COLUMNS}, ${STAMPS}`).single();
  if (saved.error) return jsonError(saved.error.message, 500);
  return NextResponse.json({ style: saved.data, brand: brand?.slug ?? null, kind });
}
