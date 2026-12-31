import { NextResponse } from "next/server";

import { jsonError } from "@/lib/admin/server-auth";
import { createRateLimiter } from "@/lib/designer/ai-rate-limit";
import { qrPath, qrText, type QrLevel } from "@/lib/designer/qr";

// The designer's QR Code tool (public/designer.html): { kind, fields, level }
// → { d, modules, text }, the code as one SVG path in a 100×100 box. Public
// (anyone designing can add a QR code); light per-address rate limit.

export const runtime = "nodejs";

const limiter = createRateLimiter({ max: 60, windowMs: 60 * 1000 });
const LEVELS: QrLevel[] = ["L", "M", "Q", "H"];

export async function POST(request: Request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "local";
  const limited = limiter.check(ip);
  if (!limited.ok) return NextResponse.json({ error: `Too many QR codes at once. Try again in ${limited.retryAfterSec} seconds.` }, { status: 429 });

  const body = (await request.json().catch(() => null)) as { kind?: unknown; fields?: unknown; level?: unknown } | null;
  if (!body || typeof body.kind !== "string") return jsonError("Choose what the QR code should open.");
  const fields = body.fields && typeof body.fields === "object" ? (body.fields as Record<string, unknown>) : {};
  const read = qrText(body.kind, fields);
  if ("error" in read) return jsonError(read.error);
  const level = LEVELS.includes(body.level as QrLevel) ? (body.level as QrLevel) : "M";
  try {
    return NextResponse.json({ ...qrPath(read.text, level), text: read.text });
  } catch {
    return jsonError("That's too much to fit in a QR code. Shorten it and try again.");
  }
}
