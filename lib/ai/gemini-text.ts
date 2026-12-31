// Server-only: one text answer from a Gemini model that can read images and
// audio. Used by the designer's AI Design tool (app/api/designer/ai) to turn a
// voice note into text and to lay out editable designs.
//
// Env: GEMINI_API_KEY (required), GEMINI_TEXT_MODEL (default gemini-3.5-flash).

import { GoogleGenAI, type Part } from "@google/genai";

import { GeminiImageError, type InlineImage } from "@/lib/ai/gemini-image";
import { getIntegrationValue, integrationValueSync } from "@/lib/integrations/runtime";

export const DEFAULT_GEMINI_TEXT_MODEL = "gemini-3.5-flash";
const TIMEOUT_MS = 60_000;

export function geminiTextModel() {
  return integrationValueSync("GEMINI_TEXT_MODEL") || DEFAULT_GEMINI_TEXT_MODEL;
}

export type GenerateTextInput = {
  /** Instructions for the model (kept apart from what the customer typed). */
  system: string;
  prompt: string;
  /** Images and audio, in the order the prompt names them. */
  media?: InlineImage[];
  /** Ask for a JSON response. */
  json?: boolean;
};

export async function generateText({ system, prompt, media = [], json = false }: GenerateTextInput): Promise<string> {
  const apiKey = await getIntegrationValue("GEMINI_API_KEY");
  if (!apiKey) throw new GeminiImageError("not_configured", "AI design isn't set up yet (GEMINI_API_KEY is missing on the server).");
  const ai = new GoogleGenAI({ apiKey });
  const parts: Part[] = [{ text: prompt }, ...media.map((m) => ({ inlineData: { mimeType: m.mimeType, data: m.data } }))];

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let response;
  try {
    response = await ai.models.generateContent({
      model: geminiTextModel(),
      contents: [{ role: "user", parts }],
      config: {
        systemInstruction: system,
        ...(json ? { responseMimeType: "application/json" } : {}),
        abortSignal: controller.signal,
        httpOptions: { timeout: TIMEOUT_MS },
      },
    });
  } catch (error) {
    if (controller.signal.aborted || (error instanceof Error && /abort|timed? ?out/i.test(error.message))) {
      throw new GeminiImageError("timeout", "The AI took too long to answer. Please try again.");
    }
    const message = error instanceof Error ? error.message : String(error);
    if (/safety|blocked|prohibited/i.test(message)) throw new GeminiImageError("blocked", "The request was blocked by the AI safety filter. Try different wording.");
    throw new GeminiImageError("failed", `The AI request failed: ${message.slice(0, 300)}`);
  } finally {
    clearTimeout(timer);
  }
  if (response.promptFeedback?.blockReason) {
    throw new GeminiImageError("blocked", `The request was blocked by the AI safety filter (${response.promptFeedback.blockReason}).`);
  }
  const text = (response.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("").trim();
  if (!text) throw new GeminiImageError("empty", "The AI didn't return an answer. Please try again.");
  return text;
}
