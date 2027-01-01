import { NextResponse } from "next/server";

import { GeminiImageError, generateImage } from "@/lib/ai/gemini-image";
import { generateText } from "@/lib/ai/gemini-text";
import { createRateLimiter } from "@/lib/designer/ai-rate-limit";
import { getIntegrationValue } from "@/lib/integrations/runtime";
import { publicWallAiLimiter, publicWallPatternLimiter, rateLimitResponse } from "@/lib/security/public-rate-limit";
import {
  cleanUserText,
  FIND_WALL_SYSTEM,
  findWallPrompt,
  parseDesignSuggestions,
  parseWallDetection,
  patternPrompt,
  readImageDataUrl,
  SUGGEST_SYSTEM,
  suggestPrompt,
} from "@/lib/wall-studio/ai";
import { loadStudioCatalog } from "@/lib/wall-studio/server";

// Wall Studio AI (public, no sign-in; rate-limited per address):
//   find-wall  room photo → the main wall's 4 corners + windows/doors as cutouts
//              (Gemini text model reading the image; answer validated before it's returned)
//   suggest    room photo (+ optional note) → up to 5 catalog designs, best first, with a reason
//   pattern    description (+ optional room photo for colours) → one seamless pattern tile.
//              THE COSTLY PATH: one image-model call each, so it has its own, much
//              tighter limit (3 per address per hour) and a daily cap for the server.
// Nothing is stored: answers go straight back to the editor.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const MAX_PHOTO_BYTES = 4 * 1024 * 1024;
const MAX_BODY_BYTES = 7 * 1024 * 1024;

// Server-wide daily caps (per process) on top of the per-address limits, so a
// spread-out burst can't run up the AI bill.
const dailyText = createRateLimiter({ max: 600, windowMs: 24 * 60 * 60 * 1000 });
const dailyImage = createRateLimiter({ max: 40, windowMs: 24 * 60 * 60 * 1000 });

const NOT_CONFIGURED = "AI tools aren't switched on for Wall Studio yet. You can still fit the corners by hand and browse every design.";

function aiError(error: unknown, fallback: string) {
  if (error instanceof GeminiImageError) {
    const message =
      error.code === "not_configured"
        ? NOT_CONFIGURED
        : error.code === "timeout"
          ? "The AI took too long to answer. Please try again."
          : error.code === "blocked"
            ? "The AI couldn't work with that. Try a different photo or description."
            : fallback;
    return NextResponse.json({ error: message, code: error.code }, { status: error.status });
  }
  return NextResponse.json({ error: fallback, code: "failed" }, { status: 502 });
}

function busy(retryAfterSec: number) {
  return NextResponse.json(
    { error: "Wall Studio's AI is busy right now. Please try again later.", code: "busy" },
    { status: 429, headers: { "Retry-After": String(retryAfterSec) } },
  );
}

// GET: is AI switched on? (never reveals the key)
export async function GET() {
  const key = await getIntegrationValue("GEMINI_API_KEY").catch(() => undefined);
  return NextResponse.json({ configured: Boolean(key) });
}

type Body = { mode?: unknown; photo?: unknown; note?: unknown; prompt?: unknown; use_room_colours?: unknown };

export async function POST(request: Request) {
  const length = Number(request.headers.get("content-length") || 0);
  if (length > MAX_BODY_BYTES) return NextResponse.json({ error: "That photo is too large. Try a smaller one." }, { status: 413 });

  const body = (await request.json().catch(() => null)) as Body | null;
  if (!body || typeof body !== "object") return NextResponse.json({ error: "A request body is required." }, { status: 400 });
  const mode = body.mode;
  if (mode !== "find-wall" && mode !== "suggest" && mode !== "pattern") {
    return NextResponse.json({ error: "Unknown AI tool." }, { status: 400 });
  }

  // Cheap checks before the request counts against the caller.
  const photo = body.photo == null || body.photo === "" ? null : readImageDataUrl(body.photo, MAX_PHOTO_BYTES);
  if (typeof photo === "string") return NextResponse.json({ error: photo }, { status: 400 });
  if ((mode === "find-wall" || mode === "suggest") && !photo) {
    return NextResponse.json({ error: "Add a photo of your wall first." }, { status: 400 });
  }
  const description = cleanUserText(body.prompt, 300);
  if (mode === "pattern" && description.length < 3) {
    return NextResponse.json({ error: "Describe the pattern you'd like first." }, { status: 400 });
  }

  const limited =
    mode === "pattern"
      ? await rateLimitResponse(request, publicWallPatternLimiter, "wall-studio-ai-pattern")
      : await rateLimitResponse(request, publicWallAiLimiter, `wall-studio-ai-${mode}`);
  if (limited) return limited;
  const daily = (mode === "pattern" ? dailyImage : dailyText).check("all");
  if (!daily.ok) return busy(daily.retryAfterSec);

  // ── Find my wall ──────────────────────────────────────────────────────────
  if (mode === "find-wall") {
    let raw: string;
    try {
      raw = await generateText({ system: FIND_WALL_SYSTEM, prompt: findWallPrompt(), media: [photo!], json: true });
    } catch (error) {
      return aiError(error, "Couldn't find the wall this time. Try again, or fit the corners by hand.");
    }
    const parsed = parseWallDetection(raw);
    if (!parsed.ok) {
      return NextResponse.json({ error: `${parsed.error} Fit the corners by hand, or try a straighter photo.`, code: "unusable" }, { status: 422 });
    }
    return NextResponse.json(parsed.value);
  }

  // ── Suggest designs ───────────────────────────────────────────────────────
  if (mode === "suggest") {
    const { products } = await loadStudioCatalog();
    if (!products.length) return NextResponse.json({ error: "No designs are available right now." }, { status: 503 });
    const note = cleanUserText(body.note, 200);
    let raw: string;
    try {
      raw = await generateText({
        system: SUGGEST_SYSTEM,
        prompt: suggestPrompt(products.map((p) => ({ slug: p.slug, name: p.name, category: p.category, accent_hex: p.accent_hex })), note),
        media: [photo!],
        json: true,
      });
    } catch (error) {
      return aiError(error, "Couldn't suggest designs this time. Please try again.");
    }
    const parsed = parseDesignSuggestions(raw, products.map((p) => p.slug));
    if (!parsed.ok) return NextResponse.json({ error: parsed.error, code: "unusable" }, { status: 422 });
    const bySlug = new Map(products.map((p) => [p.slug, p]));
    return NextResponse.json({
      room: parsed.value.room,
      suggestions: parsed.value.suggestions.map((s) => ({ id: bySlug.get(s.slug)!.id, slug: s.slug, name: bySlug.get(s.slug)!.name, reason: s.reason })),
    });
  }

  // ── Custom pattern (image model: the costly path) ─────────────────────────
  const useRoom = body.use_room_colours === true && photo;
  try {
    const image = await generateImage({
      prompt: patternPrompt(description, Boolean(useRoom)),
      images: useRoom ? [photo!] : [],
      aspectRatio: "1:1",
    });
    return NextResponse.json({ image: `data:${image.mimeType};base64,${image.data}`, prompt: description });
  } catch (error) {
    return aiError(error, "Couldn't make that pattern this time. Please try again.");
  }
}
