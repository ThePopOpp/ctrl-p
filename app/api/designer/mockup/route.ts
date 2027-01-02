import { NextResponse } from "next/server";

import { jsonError } from "@/lib/admin/server-auth";
import {
  fetchImageAsInline,
  GeminiImageError,
  generateImage,
  geminiConfigured,
  geminiImageModel,
  nearestAspectRatio,
  parseDataUrl,
  type InlineImage,
} from "@/lib/ai/gemini-image";
import { customerMockupPrompt, isMockupScene } from "@/lib/ai/mockup-prompts";
import { normalizeSurfaces } from "@/lib/designer/designer-products";
import { mockupQuota, verifyMockupUser } from "@/lib/designer/mockup-auth";
import { garmentColors, photoUrl } from "@/lib/products/garment-colors";

// Photorealistic mockups of a customer's design on a product (Gemini image
// model). Signed-in users only; AI_MOCKUP_DAILY_LIMIT per rolling 24 h for
// customers, staff unlimited. Images land in the public `artwork` bucket at
// mockups/<userId>/<mockupId>.png and a row in ai_mockups.

export const runtime = "nodejs";
export const maxDuration = 120;

const MAX_PNG_BYTES = 8 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MOCKUP_COLUMNS = "id, product_id, design_draft_id, scene, status, image_url, model, error, created_at";

type Body = {
  product_id?: string;
  design_draft_id?: string | null;
  scene?: string;
  design_png?: string;
  size?: { width?: number; height?: number } | null;
  /** Optional: chosen material/stock and a short spec summary, to describe the product accurately. */
  material?: string | null;
  summary?: string | null;
  /** Apparel: the chosen color's photo (one of the product's garment color photos) as the product reference. */
  base_image_url?: string | null;
};

const clip = (v: unknown, n = 200) => {
  const s = typeof v === "string" ? v.trim() : "";
  return s ? s.slice(0, n) : null;
};

function quotaPayload(q: Awaited<ReturnType<typeof mockupQuota>>) {
  return { remaining_today: q.remaining, daily_limit: q.unlimited ? null : q.limit, unlimited: q.unlimited, resets_at: q.resets_at };
}

export async function POST(request: Request) {
  const verified = await verifyMockupUser(request);
  if ("error" in verified) return verified.error;
  const { actor } = verified;
  const { db, userId } = actor;

  const body = (await request.json().catch(() => null)) as Body | null;
  if (!body) return jsonError("Mockup request is required.");
  const productId = String(body.product_id || "");
  if (!UUID.test(productId)) return jsonError("Choose a product before creating a mockup.");
  if (!isMockupScene(body.scene)) return jsonError("Choose a scene for the mockup.");
  const scene = body.scene;

  const design = typeof body.design_png === "string" ? parseDataUrl(body.design_png) : null;
  if (!design || !/^image\/(png|jpeg|webp)$/.test(design.mimeType)) return jsonError("The design image must be a PNG data URL.");
  const designBytes = Math.floor((design.data.length * 3) / 4);
  if (designBytes > MAX_PNG_BYTES) return jsonError("The design image is larger than 8 MB. Try a simpler design or smaller images.", 413);

  if (!geminiConfigured()) {
    return jsonError("Photorealistic mockups aren't available yet: the AI image service isn't configured on the server.", 501);
  }

  let quota;
  try {
    quota = await mockupQuota(actor);
  } catch (e) {
    return jsonError(e instanceof Error ? e.message : "Could not check your mockup allowance.", 500);
  }
  if (!quota.unlimited && (quota.remaining ?? 0) <= 0) {
    const when = quota.resets_at ? new Date(quota.resets_at) : null;
    const hours = when ? Math.max(1, Math.ceil((when.getTime() - Date.now()) / 3_600_000)) : 24;
    return NextResponse.json(
      {
        error: `You've used all ${quota.limit} mockups for today. You can create more in about ${hours} hour${hours === 1 ? "" : "s"}.`,
        ...quotaPayload(quota),
      },
      { status: 429 },
    );
  }

  const productResult = await db
    .from("products")
    .select("id, name, category, image_url, mockup_base_image_url, designer_surfaces, attributes, active, deleted_at")
    .eq("id", productId)
    .maybeSingle();
  if (productResult.error) return jsonError(productResult.error.message, 500);
  const product = productResult.data;
  if (!product || product.deleted_at || !product.active) return jsonError("That product isn't available.", 404);

  // Only link a draft the user owns.
  let draftId: string | null = null;
  if (body.design_draft_id && UUID.test(String(body.design_draft_id))) {
    const draft = await db.from("design_drafts").select("id").eq("id", body.design_draft_id).eq("user_id", userId).maybeSingle();
    if (draft.data) draftId = draft.data.id;
  }

  const surface = normalizeSurfaces(product.designer_surfaces)[0];
  const width = Number(body.size?.width) > 0 ? Number(body.size?.width) : surface?.width ?? null;
  const height = Number(body.size?.height) > 0 ? Number(body.size?.height) : surface?.height ?? null;

  const references: InlineImage[] = [design];
  // Only a photo listed on the product (a garment color's image) may stand in for the base image.
  const wanted = photoUrl(body.base_image_url);
  const colorPhoto = wanted && garmentColors(product.attributes).some((c) => c.image === wanted || Object.values(c.images).includes(wanted) || Object.values(c.back_images ?? {}).includes(wanted)) ? wanted : null;
  const baseUrl = colorPhoto ?? product.mockup_base_image_url;
  if (baseUrl) {
    const base = await fetchImageAsInline(baseUrl);
    if (base) references.push(base);
  }

  const prompt = customerMockupPrompt({
    name: product.name,
    category: product.category,
    material: clip(body.material, 120),
    details: clip(body.summary, 240),
    widthIn: width,
    heightIn: height,
    scene,
    hasProductReference: references.length > 1,
  });

  const model = geminiImageModel();
  const inserted = await db
    .from("ai_mockups")
    .insert({ user_id: userId, product_id: product.id, design_draft_id: draftId, kind: "customer_mockup", scene, prompt, model, status: "pending" })
    .select("id")
    .single();
  if (inserted.error) return jsonError(inserted.error.message, 500);
  const mockupId = inserted.data.id as string;

  const fail = async (message: string, status: number) => {
    await db.from("ai_mockups").update({ status: "failed", error: message.slice(0, 1000) }).eq("id", mockupId);
    return NextResponse.json({ error: message, mockup_id: mockupId, ...quotaPayload(await mockupQuota(actor).catch(() => quota)) }, { status });
  };

  // Re-check the allowance now that this request holds a row: parallel requests
  // all passed the first check, but each one's row is counted here, so the total
  // can't exceed the limit (a paid Gemini call only happens below).
  if (!quota.unlimited) {
    const after = await mockupQuota(actor).catch(() => null);
    if (!after || (after.used ?? 0) > after.limit) {
      return fail(`You've used all ${quota.limit} mockups for today. Try again later.`, 429);
    }
  }

  let image;
  try {
    // Landscape scenes read best wider than tall; keep the product's own shape for studio/close-up shots.
    const aspectRatio = scene === "studio_white" || scene === "close_up" ? nearestAspectRatio(width ?? 4, height ?? 3) : "4:3";
    image = await generateImage({ prompt, images: references, aspectRatio });
  } catch (e) {
    if (e instanceof GeminiImageError) return fail(e.message, e.status);
    return fail(e instanceof Error ? e.message : "Mockup generation failed.", 502);
  }

  const ext = image.mimeType === "image/png" ? "png" : image.mimeType === "image/webp" ? "webp" : "jpg";
  const storagePath = `mockups/${userId}/${mockupId}.${ext}`;
  const upload = await db.storage.from("artwork").upload(storagePath, Buffer.from(image.data, "base64"), {
    contentType: image.mimeType,
    upsert: true,
  });
  if (upload.error) return fail(`The mockup was created but couldn't be saved: ${upload.error.message}`, 500);
  const imageUrl = db.storage.from("artwork").getPublicUrl(storagePath).data.publicUrl;

  const updated = await db
    .from("ai_mockups")
    .update({ status: "succeeded", image_url: imageUrl, storage_path: storagePath, model: image.model, error: null })
    .eq("id", mockupId)
    .select(MOCKUP_COLUMNS)
    .single();
  if (updated.error) return jsonError(updated.error.message, 500);

  if (draftId) {
    await db.from("design_drafts").update({ preview_image_url: imageUrl }).eq("id", draftId).eq("user_id", userId);
  }

  const after = await mockupQuota(actor).catch(() => quota);
  return NextResponse.json({ mockup: updated.data, ...quotaPayload(after) });
}

export async function GET(request: Request) {
  const verified = await verifyMockupUser(request);
  if ("error" in verified) return verified.error;
  const { actor } = verified;

  const url = new URL(request.url);
  const draftId = url.searchParams.get("design_draft_id");
  const limit = Math.min(50, Math.max(1, Number(url.searchParams.get("limit")) || 12));
  // kind=ai_design lists the user's AI Design artwork (designer "Recent AI designs").
  const kind = url.searchParams.get("kind") === "ai_design" ? "ai_design" : "customer_mockup";

  let query = actor.db
    .from("ai_mockups")
    .select(MOCKUP_COLUMNS)
    .eq("user_id", actor.userId)
    .eq("kind", kind)
    .eq("status", "succeeded")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (draftId) {
    if (!UUID.test(draftId)) return jsonError("Invalid design draft id.");
    query = query.eq("design_draft_id", draftId);
  }

  const [list, quota] = await Promise.all([query, mockupQuota(actor).catch(() => null)]);
  if (list.error) return jsonError(list.error.message, 500);
  // The product each one was made for, so "My Designs" can group them by category.
  const rows = list.data ?? [];
  const productIds = [...new Set(rows.map((r) => r.product_id).filter((id): id is string => typeof id === "string"))];
  const products = new Map<string, { name: string; category: string | null }>();
  if (productIds.length) {
    const found = await actor.db.from("products").select("id, name, category").in("id", productIds);
    for (const p of found.data ?? []) products.set(p.id, { name: p.name, category: p.category });
  }
  return NextResponse.json({
    mockups: rows.map((r) => ({ ...r, product_name: products.get(r.product_id)?.name ?? null, product_category: products.get(r.product_id)?.category ?? null })),
    ...(quota ? quotaPayload(quota) : { remaining_today: null, daily_limit: null, unlimited: false, resets_at: null }),
  });
}
