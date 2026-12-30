import { NextResponse } from "next/server";

import { jsonError, verifyAdminRequest } from "@/lib/admin/server-auth";

const PRODUCT_EDITOR_ROLES = ["super_admin", "admin", "employee", "staff", "production_manager"];
import { fetchImageAsInline, GeminiImageError, generateImage, geminiConfigured, geminiImageModel, nearestAspectRatio } from "@/lib/ai/gemini-image";
import { isMockupScene, productPhotoPrompt, type MockupScene } from "@/lib/ai/mockup-prompts";
import { loadShowcase, showcasePhotoArt } from "@/lib/design/showcase-server";
import { normalizeSurfaces } from "@/lib/designer/designer-products";

// Staff: generate a photorealistic product photo with Gemini and attach it to
// the product as its featured image, a gallery photo, or the designer's mockup
// base image. Body: { scene?, custom_scene?, showcase?, use_as?: "featured" | "gallery" | "mockup_base" }.
//   scene: a MOCKUP_SCENES key; custom_scene: staff's own setting in words (wins).
//   showcase: true prints the product's showcase brand + style (product_showcase)
//   as the sample artwork, with the brand logo attached, instead of reusing the
//   current photo's artwork.
// Default: added to the gallery, and made featured when the product has no image.

export const runtime = "nodejs";
export const maxDuration = 120;

type UseAs = "featured" | "gallery" | "mockup_base";
const USE_AS = new Set<UseAs>(["featured", "gallery", "mockup_base"]);

function appendToGallery(gallery: unknown, url: string): unknown[] {
  const list = Array.isArray(gallery) ? [...gallery] : [];
  // Match the existing entry shape: plain URL strings, or { url } objects.
  const objects = list.length > 0 && list.every((g) => g && typeof g === "object");
  list.push(objects ? { url } : url);
  return list;
}

function firstMaterial(materials: unknown): string | null {
  if (!Array.isArray(materials) || !materials.length) return null;
  const m = materials[0];
  if (typeof m === "string") return m;
  if (m && typeof m === "object") {
    const o = m as Record<string, unknown>;
    const v = o.label ?? o.name ?? o.value;
    return typeof v === "string" ? v : null;
  }
  return null;
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  // Same roles as every other product route (not customer_support): this spends
  // money on Gemini and can replace a live product's images.
  const verified = await verifyAdminRequest(request, PRODUCT_EDITOR_ROLES);
  if (verified.error) return verified.error;
  const db = verified.adminClient;
  const { id } = await context.params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return jsonError("Product not found.", 404);

  const body = ((await request.json().catch(() => ({}))) ?? {}) as { scene?: string; custom_scene?: string; showcase?: boolean; use_as?: string };
  const scene: MockupScene = isMockupScene(body.scene) ? body.scene : "studio_white";
  // Free text typed by staff used to be sent as `scene` and silently became studio_white.
  const customScene = (typeof body.custom_scene === "string" ? body.custom_scene : !isMockupScene(body.scene) && typeof body.scene === "string" ? body.scene : "").trim().slice(0, 300) || null;
  if (body.use_as && !USE_AS.has(body.use_as as UseAs)) return jsonError('use_as must be "featured", "gallery" or "mockup_base".');

  if (!geminiConfigured()) {
    return jsonError("AI product photos aren't available: GEMINI_API_KEY isn't configured on the server.", 501);
  }

  const productResult = await db
    .from("products")
    .select("id, sku, name, category, image_url, photo_gallery, materials, designer_surfaces, mockup_base_image_url")
    .eq("id", id)
    .maybeSingle();
  if (productResult.error) return jsonError(productResult.error.message, 500);
  const product = productResult.data;
  if (!product) return jsonError("Product not found.", 404);

  const surface = normalizeSurfaces(product.designer_surfaces)[0];
  let showcase: ReturnType<typeof showcasePhotoArt> = null;
  if (body.showcase) {
    try {
      const loaded = await loadShowcase(db, product.id);
      showcase = loaded ? showcasePhotoArt(loaded, product) : null;
    } catch (e) {
      return jsonError(e instanceof Error ? e.message : "Couldn't load the showcase.", 500);
    }
    if (!showcase) return jsonError("Choose a showcase brand and style for this product first.", 400);
  }
  // A showcase photo gets new artwork, so the old photo isn't a reference (its artwork would carry over).
  const reference = !showcase && product.image_url ? await fetchImageAsInline(product.image_url) : null;
  const logo = showcase?.logoUrl ? await fetchImageAsInline(showcase.logoUrl) : null;
  const prompt = productPhotoPrompt({
    product: {
      name: product.name,
      category: product.category,
      material: firstMaterial(product.materials),
      widthIn: surface?.width ?? null,
      heightIn: surface?.height ?? null,
    },
    scene,
    customScene,
    hasReference: !!reference,
    showcase: showcase ? { design: showcase.art.design, hasLogo: !!logo } : null,
  });

  const inserted = await db
    .from("ai_mockups")
    .insert({ user_id: verified.actorId, product_id: product.id, kind: "product_photo", scene: customScene ? "custom" : scene, prompt, model: geminiImageModel(), status: "pending" })
    .select("id")
    .single();
  if (inserted.error) return jsonError(inserted.error.message, 500);
  const mockupId = inserted.data.id as string;
  const fail = async (message: string, status: number) => {
    await db.from("ai_mockups").update({ status: "failed", error: message.slice(0, 1000) }).eq("id", mockupId);
    return jsonError(message, status);
  };

  let image;
  try {
    // Catalog shots are square; scenes are landscape unless the product itself is very tall or wide.
    const aspectRatio =
      scene === "studio_white" || scene === "close_up" ? "1:1" : surface ? nearestAspectRatio(Math.max(surface.width, 4), Math.max(surface.height, 3)) : "4:3";
    image = await generateImage({ prompt, images: reference ? [reference] : logo ? [logo] : [], aspectRatio });
  } catch (e) {
    if (e instanceof GeminiImageError) return fail(e.message, e.status);
    return fail(e instanceof Error ? e.message : "Photo generation failed.", 502);
  }

  const ext = image.mimeType === "image/png" ? "png" : image.mimeType === "image/webp" ? "webp" : "jpg";
  const safeSku = String(product.sku || product.id).replace(/[^a-z0-9._-]+/gi, "-");
  const storagePath = `products/${safeSku}/ai-${Date.now()}.${ext}`;
  const upload = await db.storage.from("artwork").upload(storagePath, Buffer.from(image.data, "base64"), {
    contentType: image.mimeType,
    upsert: false,
  });
  if (upload.error) return fail(`The photo was created but couldn't be saved: ${upload.error.message}`, 500);
  const imageUrl = db.storage.from("artwork").getPublicUrl(storagePath).data.publicUrl;

  await db
    .from("ai_mockups")
    .update({ status: "succeeded", image_url: imageUrl, storage_path: storagePath, model: image.model, error: null })
    .eq("id", mockupId);

  const useAs = (body.use_as as UseAs | undefined) ?? null;
  const update: Record<string, unknown> = {};
  if (useAs === "featured") update.image_url = imageUrl;
  else if (useAs === "mockup_base") update.mockup_base_image_url = imageUrl;
  else {
    update.photo_gallery = appendToGallery(product.photo_gallery, imageUrl);
    if (!product.image_url) update.image_url = imageUrl;
  }
  const saved = await db.from("products").update(update).eq("id", product.id);
  if (saved.error) return jsonError(`The photo was saved but the product couldn't be updated: ${saved.error.message}`, 500);
  if (showcase) await db.from("product_showcase").update({ image_url: imageUrl, generated_at: new Date().toISOString() }).eq("product_id", product.id);

  return NextResponse.json({
    image_url: imageUrl,
    mockup_id: mockupId,
    use_as: useAs ?? (update.image_url ? "gallery+featured" : "gallery"),
    model: image.model,
  });
}
