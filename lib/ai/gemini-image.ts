// Server-only: one image from Google's Gemini image model ("Nano Banana Pro").
// Used for customer mockups (app/api/designer/mockup) and staff product photos
// (app/api/admin/products/[id]/generate-photo). Reference images go in as
// inline parts after the prompt; the picture comes back as an inline part.
//
// Env: GEMINI_API_KEY (required), GEMINI_IMAGE_MODEL (default gemini-3-pro-image).

import { GoogleGenAI, type Part } from "@google/genai";

import { getIntegrationValue, integrationValueSync } from "@/lib/integrations/runtime";

export const DEFAULT_GEMINI_IMAGE_MODEL = "gemini-3-pro-image";
const TIMEOUT_MS = 90_000;

export type GeminiImageErrorCode = "not_configured" | "blocked" | "empty" | "timeout" | "failed";

/** A typed failure; `status` is the HTTP status a route should answer with. */
export class GeminiImageError extends Error {
  readonly code: GeminiImageErrorCode;
  readonly status: number;
  constructor(code: GeminiImageErrorCode, message: string) {
    super(message);
    this.name = "GeminiImageError";
    this.code = code;
    this.status = { not_configured: 501, blocked: 422, empty: 502, timeout: 504, failed: 502 }[code];
  }
}

export type InlineImage = { mimeType: string; data: string };

export type GenerateImageInput = {
  prompt: string;
  /** Reference images (base64, no data: prefix), in the order the prompt names them. */
  images?: InlineImage[];
  /** "1:1", "4:3", "3:2", "16:9", ... */
  aspectRatio?: string;
};

export type GeneratedImage = InlineImage & { model: string };

export function geminiImageModel() {
  return integrationValueSync("GEMINI_IMAGE_MODEL") || DEFAULT_GEMINI_IMAGE_MODEL;
}

export function geminiConfigured() {
  return Boolean(integrationValueSync("GEMINI_API_KEY"));
}

const SAFETY_REASONS = new Set([
  "SAFETY",
  "IMAGE_SAFETY",
  "PROHIBITED_CONTENT",
  "IMAGE_PROHIBITED_CONTENT",
  "BLOCKLIST",
  "SPII",
  "RECITATION",
  "IMAGE_RECITATION",
]);

export async function generateImage({ prompt, images = [], aspectRatio }: GenerateImageInput): Promise<GeneratedImage> {
  const apiKey = await getIntegrationValue("GEMINI_API_KEY");
  if (!apiKey) {
    throw new GeminiImageError("not_configured", "AI image generation isn't set up yet (GEMINI_API_KEY is missing on the server).");
  }
  const model = geminiImageModel();
  const ai = new GoogleGenAI({ apiKey });

  const parts: Part[] = [{ text: prompt }, ...images.map((img) => ({ inlineData: { mimeType: img.mimeType, data: img.data } }))];

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let response;
  try {
    response = await ai.models.generateContent({
      model,
      contents: [{ role: "user", parts }],
      config: {
        responseModalities: ["TEXT", "IMAGE"],
        ...(aspectRatio ? { imageConfig: { aspectRatio } } : {}),
        abortSignal: controller.signal,
        httpOptions: { timeout: TIMEOUT_MS },
      },
    });
  } catch (error) {
    if (controller.signal.aborted || (error instanceof Error && /abort|timed? ?out/i.test(error.message))) {
      throw new GeminiImageError("timeout", "The image took too long to generate. Please try again.");
    }
    const message = error instanceof Error ? error.message : String(error);
    if (/safety|blocked|prohibited/i.test(message)) {
      throw new GeminiImageError("blocked", "The image request was blocked by the AI safety filter. Try a different scene or design.");
    }
    throw new GeminiImageError("failed", `Image generation failed: ${message.slice(0, 300)}`);
  } finally {
    clearTimeout(timer);
  }

  const blockReason = response.promptFeedback?.blockReason;
  if (blockReason) {
    throw new GeminiImageError("blocked", `The request was blocked by the AI safety filter (${blockReason}). Try a different scene or design.`);
  }

  const candidate = response.candidates?.[0];
  for (const part of candidate?.content?.parts ?? []) {
    const data = part.inlineData?.data;
    if (data) return { mimeType: part.inlineData?.mimeType || "image/png", data, model };
  }

  const finish = candidate?.finishReason ? String(candidate.finishReason) : "";
  if (finish && SAFETY_REASONS.has(finish)) {
    throw new GeminiImageError("blocked", `The image was blocked by the AI safety filter (${finish}). Try a different scene or design.`);
  }
  const text = candidate?.content?.parts?.map((p) => p.text).filter(Boolean).join(" ").trim();
  throw new GeminiImageError(
    "empty",
    `The AI didn't return an image${finish ? ` (${finish})` : ""}${text ? `: ${text.slice(0, 200)}` : "."} Please try again.`,
  );
}

/** Split a data URL into its mime type and base64 payload. */
export function parseDataUrl(value: string): InlineImage | null {
  const match = /^data:([a-z]+\/[a-z0-9.+-]+);base64,([a-z0-9+/=\s]+)$/i.exec(value.trim());
  if (!match) return null;
  return { mimeType: match[1].toLowerCase(), data: match[2].replace(/\s+/g, "") };
}

/** Fetch an image URL as a reference image (best effort; null on any failure). */
export async function fetchImageAsInline(url: string, maxBytes = 8 * 1024 * 1024): Promise<InlineImage | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
    if (!res.ok) return null;
    const mimeType = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (!/^image\/(png|jpe?g|webp|heic|heif)$/.test(mimeType)) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length || buf.length > maxBytes) return null;
    return { mimeType: mimeType === "image/jpg" ? "image/jpeg" : mimeType, data: buf.toString("base64") };
  } catch {
    return null;
  }
}

/** The closest aspect ratio the model accepts for a width × height. */
export function nearestAspectRatio(width: number, height: number): string {
  const options: [string, number][] = [
    ["1:1", 1], ["4:5", 0.8], ["5:4", 1.25], ["3:4", 0.75], ["4:3", 4 / 3], ["2:3", 2 / 3], ["3:2", 1.5], ["9:16", 9 / 16], ["16:9", 16 / 9], ["21:9", 21 / 9],
  ];
  if (!(width > 0) || !(height > 0)) return "4:3";
  const r = width / height;
  let best = options[0];
  for (const o of options) if (Math.abs(Math.log(o[1] / r)) < Math.abs(Math.log(best[1] / r))) best = o;
  return best[0];
}
