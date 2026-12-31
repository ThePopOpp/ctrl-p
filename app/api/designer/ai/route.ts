import { NextResponse } from "next/server";

import { jsonError } from "@/lib/admin/server-auth";
import { GeminiImageError, generateImage, geminiConfigured, geminiImageModel, nearestAspectRatio, parseDataUrl, type InlineImage } from "@/lib/ai/gemini-image";
import { generateText } from "@/lib/ai/gemini-text";
import { EDIT_SYSTEM, editPrompt, parseEdit, readBrandKit, readEditDesign, type EditDesign } from "@/lib/ai/design-edit";
import { artworkPrompt, isAiDesignStyle, LAYOUT_SYSTEM, layoutPrompt, parseLayout, refinePrompt, styledArtworkPrompt, TRANSCRIBE_SYSTEM, type DesignContext } from "@/lib/ai/design-prompts";
import { customerVars, fillRecipe, productLabel, quotedText, readCustomerFields, type DesignStyle } from "@/lib/design/showcase";
import { aiTextLimiter } from "@/lib/designer/ai-rate-limit";
import { normalizeSurfaces } from "@/lib/designer/designer-products";
import { mockupQuota, verifyMockupUser } from "@/lib/designer/mockup-auth";

// AI Design for the product designer (public/designer.html, "AI Design" tool).
// Signed-in users only. One endpoint, five modes:
//   transcribe: a voice note (audio data URL) → the request as text
//   layout:     request + example images → editable layout JSON (text/shapes)
//   artwork:    request + example images (+ current design) → a flat artwork
//               image from the Gemini image model, saved to
//               artwork/ai-designs/<userId>/<id>.<ext> and logged in ai_mockups
//               (kind 'ai_design'). Counts against the daily mockup allowance.
//   refine:     a previous artwork (base_id, the user's own ai_design row) +
//               what to change → a new version, saved and counted the same way.
//   edit:       the canvas layers as elements with ids (design) + what to change
//               (+ focus_id for one layer) → the design back with ids kept,
//               changed, added or left out. Text model only; rate-limited.
//   artwork + style_slug: the designer's Styles tool. The design_styles recipe
//               filled with the customer's style_fields (business, headline,
//               phone…) drives the look; their logo (data URL) is image 1.
// Transcribe, layout and edit calls are rate-limited per user (lib/designer/ai-rate-limit).

export const runtime = "nodejs";
export const maxDuration = 120;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_IMAGE_BYTES = 6 * 1024 * 1024;
const MAX_AUDIO_BYTES = 10 * 1024 * 1024;
const MAX_EXAMPLES = 4;
const IMAGE_MIME = /^image\/(png|jpeg|webp|heic|heif)$/;
const AUDIO_MIME = /^audio\/(webm|ogg|mp4|mpeg|mp3|wav|x-wav|aac|x-m4a|m4a|flac|aiff)$/;

type Body = {
  mode?: string;
  product_id?: string | null;
  design_draft_id?: string | null;
  prompt?: string;
  style?: string | null;
  size?: { width?: number; height?: number } | null;
  material?: string | null;
  /** The designer's spec summary (size, stock, sides, finishing…). */
  summary?: string | null;
  audio?: string | null;
  examples?: unknown;
  current_design?: string | null;
  /** refine: id of the user's earlier ai_design row to edit. */
  base_id?: string | null;
  /** refine: what to change. */
  instruction?: string | null;
  /** artwork: a design_styles slug from the Styles tool. */
  style_slug?: string | null;
  /** artwork + style_slug: the customer's details (business, headline, sub, phone, website, colors). */
  style_fields?: unknown;
  /** artwork + style_slug: the customer's own logo (image data URL). */
  logo?: string | null;
  /** edit: { ar, elements } with an id on every element. */
  design?: unknown;
  /** edit: change only this element. */
  focus_id?: string | null;
  /** edit: the customer's saved brand kit (name, contact details, colours, fonts). */
  brand?: unknown;
};

const bytesOf = (m: InlineImage) => Math.floor((m.data.length * 3) / 4);

function quotaPayload(q: Awaited<ReturnType<typeof mockupQuota>>) {
  return { remaining_today: q.remaining, daily_limit: q.unlimited ? null : q.limit, unlimited: q.unlimited, resets_at: q.resets_at };
}

function errorResponse(e: unknown, fallback: string) {
  if (e instanceof GeminiImageError) return jsonError(e.message, e.status);
  return jsonError(e instanceof Error ? e.message : fallback, 502);
}

/** Example images + optional current design, validated. A string is an error. */
function readImages(body: Body): { current: InlineImage | null; examples: InlineImage[] } | string {
  const current = typeof body.current_design === "string" && body.current_design ? parseDataUrl(body.current_design) : null;
  if (body.current_design && (!current || !IMAGE_MIME.test(current.mimeType))) return "The current design must be a PNG or JPEG image.";
  if (current && bytesOf(current) > MAX_IMAGE_BYTES) return "Your current design image is too large. Try again without it.";
  const raw = Array.isArray(body.examples) ? body.examples : [];
  if (raw.length > MAX_EXAMPLES) return `Attach up to ${MAX_EXAMPLES} example images.`;
  const examples: InlineImage[] = [];
  for (const item of raw) {
    const img = typeof item === "string" ? parseDataUrl(item) : null;
    if (!img || !IMAGE_MIME.test(img.mimeType)) return "Example images must be PNG, JPEG, WebP or HEIC.";
    if (bytesOf(img) > MAX_IMAGE_BYTES) return "One of the example images is larger than 6 MB.";
    examples.push(img);
  }
  return { current, examples };
}

export async function POST(request: Request) {
  const verified = await verifyMockupUser(request);
  if ("error" in verified) return verified.error;
  const { actor } = verified;
  const { db, userId } = actor;

  const body = (await request.json().catch(() => null)) as Body | null;
  if (!body) return jsonError("A request body is required.");
  const mode = body.mode;
  if (mode !== "transcribe" && mode !== "layout" && mode !== "artwork" && mode !== "refine" && mode !== "edit") return jsonError("Unknown AI Design mode.");
  if (!geminiConfigured()) return jsonError("AI Design isn't available yet: the AI service isn't configured on the server.", 501);
  if ((mode === "transcribe" || mode === "layout" || mode === "edit") && !actor.isStaff) {
    const limited = aiTextLimiter.check(userId);
    if (!limited.ok) {
      return NextResponse.json({ error: `You're going a little fast. Try again in ${limited.retryAfterSec} seconds.` }, { status: 429, headers: { "Retry-After": String(limited.retryAfterSec) } });
    }
  }

  // ── Voice note → text ────────────────────────────────────────────────────
  if (mode === "transcribe") {
    const audio = typeof body.audio === "string" ? parseDataUrl(body.audio.replace(/;codecs=[^;,]+/i, "")) : null;
    if (!audio || !AUDIO_MIME.test(audio.mimeType)) return jsonError("The recording must be an audio file.");
    if (bytesOf(audio) > MAX_AUDIO_BYTES) return jsonError("That recording is too long. Keep voice notes under about two minutes.", 413);
    try {
      const text = await generateText({ system: TRANSCRIBE_SYSTEM, prompt: "Transcribe this voice note.", media: [audio] });
      return NextResponse.json({ text: text.replace(/^["“]|["”]$/g, "").trim() });
    } catch (e) {
      return errorResponse(e, "Couldn't understand the recording. Type your request instead.");
    }
  }

  // ── Shared: request, product, images ─────────────────────────────────────
  const requestText = typeof body.prompt === "string" ? body.prompt.trim().slice(0, 2000) : "";
  const images = readImages(body);
  if (typeof images === "string") return jsonError(images);
  const instruction = typeof body.instruction === "string" ? body.instruction.trim().slice(0, 600) : "";

  // Styles tool: the chosen design style, the customer's details and logo.
  let style: DesignStyle | null = null;
  let logo: InlineImage | null = null;
  const fields = readCustomerFields(body.style_fields);
  if (mode === "artwork" && body.style_slug) {
    if (typeof body.style_slug !== "string" || !/^[a-z0-9-]{1,80}$/.test(body.style_slug)) return jsonError("That style doesn't exist.");
    const found = await db.from("design_styles").select("slug, name, prompt_recipe, kinds, artwork_only, active").eq("slug", body.style_slug).maybeSingle();
    if (found.error) return jsonError(found.error.message, 500);
    if (!found.data || !found.data.active) return jsonError("That style isn't available any more. Pick another one.", 404);
    style = found.data as DesignStyle;
    if (typeof body.logo === "string" && body.logo) {
      logo = parseDataUrl(body.logo);
      if (!logo || !IMAGE_MIME.test(logo.mimeType)) return jsonError("Your logo must be a PNG, JPEG or WebP image.");
      if (bytesOf(logo) > MAX_IMAGE_BYTES) return jsonError("Your logo is larger than 6 MB.");
    }
    if (!style.artwork_only && !fields.business && !fields.headline && !requestText) return jsonError("Add your business name or a headline.");
  }

  let editDesign: EditDesign | null = null;
  const focusId = typeof body.focus_id === "string" && /^[A-Za-z0-9_-]{1,24}$/.test(body.focus_id) ? body.focus_id : null;
  if (mode === "edit") {
    if (!instruction) return jsonError("Say what you'd like to change.");
    const read = readEditDesign(body.design);
    if (typeof read === "string") return jsonError(read);
    if (focusId && !read.elements.some((e) => e.id === focusId)) return jsonError("That layer isn't in your design any more.");
    editDesign = read;
  } else if (mode === "refine") {
    if (!instruction) return jsonError("Say what you'd like to change.");
    if (!body.base_id || !UUID.test(String(body.base_id))) return jsonError("Choose the design to adjust.");
  } else if (!style && !requestText && !images.examples.length) {
    return jsonError("Describe your design, record a voice note, or attach an example.");
  }

  // refine: the earlier version, only from this user's own AI designs.
  let base: InlineImage | null = null;
  if (mode === "refine") {
    const row = await db
      .from("ai_mockups")
      .select("id, storage_path, status")
      .eq("id", String(body.base_id))
      .eq("user_id", userId)
      .eq("kind", "ai_design")
      .maybeSingle();
    if (row.error) return jsonError(row.error.message, 500);
    if (!row.data || row.data.status !== "succeeded" || !row.data.storage_path) return jsonError("That design can't be found. Generate a new one instead.", 404);
    const file = await db.storage.from("artwork").download(String(row.data.storage_path));
    if (file.error || !file.data) return jsonError("That design couldn't be loaded. Please try again.", 502);
    const mimeType = file.data.type && IMAGE_MIME.test(file.data.type) ? file.data.type : /\.png$/i.test(String(row.data.storage_path)) ? "image/png" : "image/jpeg";
    base = { mimeType, data: Buffer.from(await file.data.arrayBuffer()).toString("base64") };
  }

  let productName = "print product";
  let category: string | null = null;
  let productId: string | null = null;
  let surface: { width: number; height: number } | null = null;
  if (body.product_id && UUID.test(String(body.product_id))) {
    const product = await db.from("products").select("id, name, category, designer_surfaces, active, deleted_at").eq("id", body.product_id).maybeSingle();
    if (product.data && product.data.active && !product.data.deleted_at) {
      productName = product.data.name;
      category = product.data.category ?? null;
      productId = product.data.id;
      surface = normalizeSurfaces(product.data.designer_surfaces)[0] ?? null;
    }
  }
  const width = Number(body.size?.width) > 0 ? Number(body.size?.width) : surface?.width ?? null;
  const height = Number(body.size?.height) > 0 ? Number(body.size?.height) : surface?.height ?? null;
  const ctx: DesignContext = {
    productName,
    widthIn: width,
    heightIn: height,
    material: typeof body.material === "string" ? body.material.trim().slice(0, 120) || null : null,
    category,
    details: typeof body.summary === "string" ? body.summary.trim().slice(0, 300) || null : null,
    style: isAiDesignStyle(body.style) ? body.style : null,
    request: style ? requestText : requestText || (mode === "refine" ? "" : "Make a design in the style of the attached examples."),
    exampleCount: images.examples.length,
    hasCurrentDesign: mode !== "refine" && !style && !!images.current,
  };
  const media = base
    ? [base, ...images.examples]
    : style
      ? [...(logo ? [logo] : []), ...images.examples]
      : [...(images.current ? [images.current] : []), ...images.examples];

  // ── Edit the layers ──────────────────────────────────────────────────────
  if (mode === "edit" && editDesign) {
    const sizeLabel = width && height ? `${width} × ${height} in` : null;
    try {
      const raw = await generateText({ system: EDIT_SYSTEM, prompt: editPrompt({ productName, sizeLabel, details: ctx.details }, editDesign, instruction, focusId, readBrandKit(body.brand)), json: true });
      const result = parseEdit(raw, editDesign, focusId);
      if (!result) return jsonError("The AI's changes couldn't be read. Please try again.", 502);
      return NextResponse.json(result);
    } catch (e) {
      return errorResponse(e, "The AI couldn't edit your design.");
    }
  }

  // ── Editable layout ──────────────────────────────────────────────────────
  if (mode === "layout") {
    try {
      const raw = await generateText({ system: LAYOUT_SYSTEM, prompt: layoutPrompt(ctx), media, json: true });
      const layout = parseLayout(raw);
      if (!layout) return jsonError("The AI's layout couldn't be read. Please try again.", 502);
      return NextResponse.json({ layout });
    } catch (e) {
      return errorResponse(e, "The layout couldn't be created.");
    }
  }

  // ── Full artwork image ───────────────────────────────────────────────────
  let quota;
  try {
    quota = await mockupQuota(actor);
  } catch (e) {
    return jsonError(e instanceof Error ? e.message : "Could not check your AI allowance.", 500);
  }
  if (!quota.unlimited && (quota.remaining ?? 0) <= 0) {
    return NextResponse.json({ error: `You've used all ${quota.limit} AI images for today (mockups and AI designs share the allowance).`, ...quotaPayload(quota) }, { status: 429 });
  }

  let draftId: string | null = null;
  if (body.design_draft_id && UUID.test(String(body.design_draft_id))) {
    const draft = await db.from("design_drafts").select("id").eq("id", body.design_draft_id).eq("user_id", userId).maybeSingle();
    if (draft.data) draftId = draft.data.id;
  }

  let prompt: string;
  if (mode === "refine") prompt = refinePrompt(ctx, instruction);
  else if (style) {
    const recipe = fillRecipe(style.prompt_recipe, customerVars(fields, productLabel(productName)));
    prompt = styledArtworkPrompt(ctx, { name: style.name, recipe, words: style.artwork_only ? [] : quotedText(recipe), artworkOnly: !!style.artwork_only, hasLogo: !!logo });
  } else prompt = artworkPrompt(ctx);
  const inserted = await db
    .from("ai_mockups")
    .insert({ user_id: userId, product_id: productId, design_draft_id: draftId, kind: "ai_design", scene: mode === "refine" ? "ai_refine" : style ? `ai_style:${style.slug}` : "ai_design", prompt, model: geminiImageModel(), status: "pending" })
    .select("id")
    .single();
  if (inserted.error) return jsonError(inserted.error.message, 500);
  const rowId = inserted.data.id as string;
  const fail = async (message: string, status: number) => {
    await db.from("ai_mockups").update({ status: "failed", error: message.slice(0, 1000) }).eq("id", rowId);
    return NextResponse.json({ error: message, ...quotaPayload(await mockupQuota(actor).catch(() => quota)) }, { status });
  };

  // Parallel requests each passed the first check; their rows are all counted now.
  if (!quota.unlimited) {
    const after = await mockupQuota(actor).catch(() => null);
    if (!after || (after.used ?? 0) > after.limit) return fail(`You've used all ${quota.limit} AI images for today. Try again later.`, 429);
  }

  let image;
  try {
    image = await generateImage({ prompt, images: media, aspectRatio: nearestAspectRatio(width ?? 4, height ?? 3) });
  } catch (e) {
    if (e instanceof GeminiImageError) return fail(e.message, e.status);
    return fail(e instanceof Error ? e.message : "The design couldn't be created.", 502);
  }

  const ext = image.mimeType === "image/png" ? "png" : image.mimeType === "image/webp" ? "webp" : "jpg";
  const storagePath = `ai-designs/${userId}/${rowId}.${ext}`;
  const upload = await db.storage.from("artwork").upload(storagePath, Buffer.from(image.data, "base64"), { contentType: image.mimeType, upsert: true });
  if (upload.error) return fail(`The design was created but couldn't be saved: ${upload.error.message}`, 500);
  const imageUrl = db.storage.from("artwork").getPublicUrl(storagePath).data.publicUrl;
  await db.from("ai_mockups").update({ status: "succeeded", image_url: imageUrl, storage_path: storagePath, model: image.model, error: null }).eq("id", rowId);

  const after = await mockupQuota(actor).catch(() => quota);
  return NextResponse.json({ image_url: imageUrl, id: rowId, style: style ? { slug: style.slug, name: style.name } : null, ...quotaPayload(after) });
}
