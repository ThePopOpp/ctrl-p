import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

import { getServerSupabaseConfig, jsonError } from "@/lib/admin/server-auth";
import { publicUploadLimiter, rateLimitResponse } from "@/lib/security/public-rate-limit";
import { lookFromRow, MAX_LOOK_JSON, sanitizeLookEnvelope } from "@/lib/wall-studio/look-state";

const MAX_BYTES = 8 * 1024 * 1024; // 8 MB
const MAX_BACKDROP_BYTES = 6 * 1024 * 1024;
const BACKDROP_MIME: Record<string, string> = { "image/jpeg": "jpg", "image/webp": "webp", "image/png": "png" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function serviceClient(config: { supabaseUrl: string; serviceRoleKey: string }) {
  return createClient(config.supabaseUrl, config.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

// GET ?id=<uuid>: a saved look's scene, so a share link can reopen it in the
// editor. Public like the share page itself (the id is the secret); no owner data.
export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("id") || "";
  if (!UUID.test(id)) return jsonError("That look doesn't exist.", 404);
  const config = getServerSupabaseConfig();
  if ("error" in config) return config.error;

  const { data, error } = await serviceClient(config)
    .from("ws_visualizations")
    .select("id, product_id, corners, cutouts, wall_w_ft, wall_h_ft, pattern_scale, opacity, snapshot_url, created_at")
    .eq("id", id)
    .maybeSingle();
  if (error) return jsonError("Couldn't load that look.", 500);
  if (!data) return jsonError("That look doesn't exist.", 404);

  const look = lookFromRow({
    corners: data.corners,
    cutouts: data.cutouts,
    product_id: (data.product_id as string | null) ?? null,
    wall_w_ft: data.wall_w_ft != null ? Number(data.wall_w_ft) : null,
    wall_h_ft: data.wall_h_ft != null ? Number(data.wall_h_ft) : null,
    pattern_scale: data.pattern_scale != null ? Number(data.pattern_scale) : null,
    opacity: data.opacity != null ? Number(data.opacity) : null,
  });
  return NextResponse.json({ id: data.id, snapshot_url: data.snapshot_url, created_at: data.created_at, look });
}

// POST: persist a saved visualizer look (snapshot PNG -> Storage, row -> ws_visualizations).
// The editor sends its whole scene as a v2 envelope in `cutouts` (lib/wall-studio/look-state)
// and, for the shopper's own photo, the photo itself (`backdrop`) so the look can be reopened.
export async function POST(request: Request) {
  // Guests can save a look (an upload to the public artwork bucket), so cap it per address.
  const limited = await rateLimitResponse(request, publicUploadLimiter, "wall-studio-visualizations");
  if (limited) return limited;

  const config = getServerSupabaseConfig();
  if ("error" in config) return config.error;

  const form = await request.formData().catch(() => null);
  if (!form) return jsonError("FormData payload required.");

  const png = form.get("png") as File | null;
  if (!png) return jsonError("A snapshot image is required.");
  if (png.type !== "image/png") return jsonError("Snapshot must be a PNG.");
  if (png.size > MAX_BYTES) return jsonError("Snapshot exceeds 8 MB.");

  const rawProductId = String(form.get("product_id") || "");
  const productId = UUID.test(rawProductId) ? rawProductId : null;
  const parseJson = (key: string, fallback: unknown) => {
    const raw = String(form.get(key) || "");
    if (raw.length > MAX_LOOK_JSON) return fallback;
    try {
      return JSON.parse(raw);
    } catch {
      return fallback;
    }
  };
  let corners = parseJson("corners", null);
  if (!corners) return jsonError("corners are required.");
  const rawCutouts = parseJson("cutouts", []);
  const envelope = sanitizeLookEnvelope(rawCutouts);
  let cutouts: unknown = Array.isArray(rawCutouts) ? rawCutouts.slice(0, 24) : [];
  if (envelope) corners = envelope.walls[0].corners;
  const num = (key: string) => {
    const v = Number(form.get(key));
    return Number.isFinite(v) ? v : null;
  };

  const backdrop = form.get("backdrop") as File | null;
  if (backdrop && typeof backdrop !== "string") {
    if (!BACKDROP_MIME[backdrop.type]) return jsonError("The wall photo must be a JPEG, WebP or PNG.");
    if (backdrop.size > MAX_BACKDROP_BYTES) return jsonError("The wall photo exceeds 6 MB.");
  }

  const db = serviceClient(config);

  // Optional owner association.
  let userId: string | null = null;
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (token) {
    const { data } = await db.auth.getUser(token);
    userId = data.user?.id ?? null;
  }

  const uploaded: string[] = [];
  const path = `wall-studio/${crypto.randomUUID()}.png`;
  const buffer = Buffer.from(await png.arrayBuffer());
  const uploadResult = await db.storage.from("artwork").upload(path, buffer, {
    contentType: "image/png",
    upsert: false,
  });
  if (uploadResult.error) return jsonError(uploadResult.error.message, 400);
  uploaded.push(path);

  const snapshotUrl = db.storage.from("artwork").getPublicUrl(path).data.publicUrl;

  if (envelope) {
    if (envelope.scene.kind === "photo") {
      // Only our own stored photos may be referenced (a re-saved look); a new photo is uploaded here.
      const ownPrefix = `${config.supabaseUrl}/storage/v1/object/public/artwork/wall-studio/backdrops/`;
      let url = envelope.scene.url && envelope.scene.url.startsWith(ownPrefix) ? envelope.scene.url : null;
      if (backdrop && typeof backdrop !== "string") {
        const bpath = `wall-studio/backdrops/${crypto.randomUUID()}.${BACKDROP_MIME[backdrop.type]}`;
        const up = await db.storage
          .from("artwork")
          .upload(bpath, Buffer.from(await backdrop.arrayBuffer()), { contentType: backdrop.type, upsert: false });
        if (!up.error) {
          uploaded.push(bpath);
          url = db.storage.from("artwork").getPublicUrl(bpath).data.publicUrl;
        }
      }
      envelope.scene = { kind: "photo", url, aspect: envelope.scene.aspect };
    }
    cutouts = envelope;
  }

  const first = envelope?.walls[0];
  const insert = await db
    .from("ws_visualizations")
    .insert({
      user_id: userId,
      product_id: productId,
      corners,
      cutouts,
      wall_w_ft: num("wall_w_ft") ?? first?.dims.w ?? null,
      wall_h_ft: num("wall_h_ft") ?? first?.dims.h ?? null,
      pattern_scale: num("pattern_scale") != null ? Math.round(num("pattern_scale")!) : null,
      opacity: num("opacity"),
      snapshot_url: snapshotUrl,
    })
    .select("id, snapshot_url")
    .single();

  if (insert.error) {
    await db.storage.from("artwork").remove(uploaded).catch(() => null);
    return jsonError(insert.error.message, 400);
  }

  return NextResponse.json({ id: insert.data.id, snapshot_url: insert.data.snapshot_url });
}
