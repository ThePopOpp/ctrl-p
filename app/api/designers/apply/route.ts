import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import sharp from "sharp";

import { getServerSupabaseConfig, jsonError } from "@/lib/admin/server-auth";
import { applicationPatch, parseApplication, type ApplicationStatus } from "@/lib/designers/application";

// A signed-in account applies to join the designer roster, and edits its own
// designer profile afterwards. The row is written with the service role after
// the session is verified; nothing here can change the account's role. An
// admin approves the application from /admin/designers.

const PROFILE_COLUMNS =
  "id, user_id, name, title, bio, avatar_url, hourly_rate, specialties, weekly_schedule, portfolio_url, application_note, application_status, is_active, applied_at, reviewed_at, created_at, updated_at";
const AVATAR_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const AVATAR_MAX_BYTES = 5 * 1024 * 1024;

async function verifyAccount(request: Request) {
  const config = getServerSupabaseConfig();
  if (config.error) return { error: config.error };

  const accessToken = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!accessToken) return { error: jsonError("Sign in to apply.", 401) };

  const userClient = createClient(config.supabaseUrl, config.publishableKey, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
  const authResult = await userClient.auth.getUser(accessToken);
  const actorId = authResult.data.user?.id;
  if (authResult.error || !actorId) return { error: jsonError("Your session has expired. Sign in again.", 401) };

  const adminClient = createClient(config.supabaseUrl, config.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const profile = await adminClient
    .from("users")
    .select("id, email, full_name, role, status, deleted_at, profile_photo_url")
    .eq("id", actorId)
    .maybeSingle();
  if (profile.error || !profile.data) return { error: jsonError("Account not found.", 404) };
  if (profile.data.deleted_at || !["active", "pending"].includes(String(profile.data.status))) {
    return { error: jsonError("Your account is not active.", 403) };
  }
  return { actorId, account: profile.data, adminClient };
}

export async function GET(request: Request) {
  const v = await verifyAccount(request);
  if (v.error) return v.error;
  const { data, error } = await v.adminClient.from("designer_profiles").select(PROFILE_COLUMNS).eq("user_id", v.actorId).maybeSingle();
  if (error) return jsonError(error.message, 500);
  return NextResponse.json({
    account: { email: v.account.email, full_name: v.account.full_name, role: v.account.role },
    application: data ?? null,
  });
}

/** Re-encodes the photo (square, 640px WebP), which also drops EXIF/location data. */
async function saveAvatar(adminClient: Pick<SupabaseClient, "storage">, userId: string, file: File) {
  if (!AVATAR_TYPES.has(file.type)) return { error: "Upload a JPG, PNG or WebP photo." };
  if (file.size > AVATAR_MAX_BYTES) return { error: "Keep your photo under 5 MB." };
  let webp: Buffer;
  try {
    webp = await sharp(Buffer.from(await file.arrayBuffer()))
      .rotate()
      .resize(640, 640, { fit: "cover", position: "attention" })
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    return { error: "That photo couldn't be read. Try a different image." };
  }
  const path = `designers/${userId}/avatar-${Date.now()}.webp`;
  const upload = await adminClient.storage.from("artwork").upload(path, webp, { contentType: "image/webp", upsert: false });
  if (upload.error) return { error: "Photo upload failed. Try again." };
  return { url: adminClient.storage.from("artwork").getPublicUrl(path).data.publicUrl };
}

export async function POST(request: Request) {
  const v = await verifyAccount(request);
  if (v.error) return v.error;

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonError("Invalid form submission.");
  }
  let fields: Record<string, unknown>;
  try {
    fields = JSON.parse(String(form.get("profile") ?? "{}"));
  } catch {
    return jsonError("Invalid form submission.");
  }
  const parsed = parseApplication(fields);
  if ("error" in parsed) return jsonError(parsed.error);

  const existing = await v.adminClient
    .from("designer_profiles")
    .select("id, application_status, avatar_url")
    .eq("user_id", v.actorId)
    .maybeSingle();
  if (existing.error) return jsonError(existing.error.message, 500);
  const status = (existing.data?.application_status ?? null) as ApplicationStatus | null;

  const avatarFile = form.get("avatar");
  let avatarUrl: string | undefined;
  if (avatarFile instanceof File && avatarFile.size > 0) {
    const saved = await saveAvatar(v.adminClient, v.actorId, avatarFile);
    if ("error" in saved) return jsonError(saved.error as string);
    avatarUrl = saved.url;
  }

  const patch = { ...applicationPatch(parsed.value, status), ...(avatarUrl ? { avatar_url: avatarUrl } : {}) };
  const now = new Date().toISOString();
  const isNewApplication = status !== "approved" && status !== "pending";

  const result = existing.data
    ? await v.adminClient
        .from("designer_profiles")
        .update({ ...patch, ...(isNewApplication ? { applied_at: now, reviewed_at: null, reviewed_by: null } : {}) })
        .eq("id", existing.data.id)
        .select(PROFILE_COLUMNS)
        .single()
    : await v.adminClient
        .from("designer_profiles")
        .insert({ ...patch, user_id: v.actorId, applied_at: now, sort_order: 100 })
        .select(PROFILE_COLUMNS)
        .single();
  if (result.error) return jsonError(result.error.message, 500);

  if (isNewApplication) {
    try {
      await v.adminClient.from("admin_notifications").insert({
        type: "designer_application",
        title: `New designer application: ${parsed.value.name}`,
        body: `${parsed.value.title} · $${parsed.value.hourly_rate}/hr · ${parsed.value.specialties.slice(0, 4).join(", ")}`,
        user_id: v.actorId,
        meta: { designer_profile_id: result.data.id, href: "/admin/designers" },
      });
    } catch { /* non-fatal */ }
  }

  return NextResponse.json({ application: result.data }, { status: existing.data ? 200 : 201 });
}
