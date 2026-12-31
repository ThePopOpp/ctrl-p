import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

import { getServerSupabaseConfig, jsonError, serverEnv } from "@/lib/admin/server-auth";
import { cardSlugify, isNfcStatus } from "@/lib/digital-cards/card-urls";

const LINK_TYPES = new Set(["website", "social", "phone", "email", "sms", "map", "booking", "payment", "download", "video", "review", "custom"]);
const STATUSES = new Set(["draft", "published", "unpublished"]);
const SECTION_TYPES = new Set(["profile_logo", "profile_photo", "profile_name", "profile_bio", "profile_header", "quick_actions", "links", "lead_capture", "video", "qr_code", "nfc", "gallery", "scratch_card", "punch_card", "loyalty_card", "custom"]);
const CARD_MODES = new Set(["standard", "opener_slider", "qr_only", "nfc_landing"]);
const THEME_MODES = new Set(["light", "dark", "both"]);
const LAYOUT_TEMPLATES = new Set(["classic", "split_profile", "link_hub", "sales_intro", "portfolio", "appointment_first"]);
const QR_CORNER_STYLES = new Set(["square", "rounded", "extra_rounded", "dot"]);
const QR_DOT_STYLES = new Set(["square", "rounded", "dots", "classy"]);

type DigitalCardLinkBody = {
  id?: string;
  label?: string;
  url?: string;
  link_type?: string;
  icon?: string;
  display_order?: number | string;
  is_visible?: boolean;
  open_in_new_tab?: boolean;
};

type DigitalCardSectionBody = {
  id?: string;
  section_type?: string;
  label?: string;
  content?: Record<string, unknown>;
  display_order?: number | string;
  is_visible?: boolean;
  customer_editable?: boolean;
  margin_top?: number | string;
  margin_right?: number | string;
  margin_bottom?: number | string;
  margin_left?: number | string;
  padding_top?: number | string;
  padding_right?: number | string;
  padding_bottom?: number | string;
  padding_left?: number | string;
};

type DigitalCardBody = {
  id?: string;
  card_name?: string;
  slug?: string;
  status?: string;
  is_public?: boolean;
  first_name?: string;
  last_name?: string;
  display_name?: string;
  job_title?: string;
  company_name?: string;
  department?: string;
  bio?: string;
  profile_photo_url?: string;
  logo_url?: string;
  background_image_url?: string;
  background_color?: string;
  accent_color?: string;
  text_color?: string;
  card_mode?: string;
  theme_mode?: string;
  layout_template?: string;
  qr_logo_url?: string;
  qr_corner_style?: string;
  qr_dot_style?: string;
  lead_form_settings?: Record<string, unknown>;
  slider_pages?: Record<string, unknown>[];
  media_settings?: Record<string, unknown>;
  subscription_provider?: string;
  subscription_reference?: string;
  button_style?: string;
  layout_style?: string;
  primary_phone?: string;
  mobile_phone?: string;
  office_phone?: string;
  sms_phone?: string;
  primary_email?: string;
  secondary_email?: string;
  website_url?: string;
  address_line_1?: string;
  address_line_2?: string;
  city?: string;
  state?: string;
  postal_code?: string;
  country?: string;
  maps_url?: string;
  intro_video_url?: string;
  qr_settings?: Record<string, unknown>;
  nfc_status?: string;
  access_status?: string;
  access_plan?: string;
  assigned_order_id?: string | null;
  assigned_product_id?: string | null;
  links?: DigitalCardLinkBody[];
  sections?: DigitalCardSectionBody[];
};

function clean(value: unknown) {
  return String(value || "").trim();
}

function nullable(value: unknown) {
  const text = clean(value);
  return text || null;
}

function slugify(value: string) {
  return cardSlugify(clean(value)) || "card";
}

function safeUrl(value: unknown) {
  const text = clean(value);
  if (!text) return null;
  if (/^(https?:|mailto:|tel:|sms:)/i.test(text)) return text;
  return `https://${text}`;
}

function safeLinkUrl(value: unknown, linkType: string) {
  const text = clean(value);
  if (!text) return null;
  if (/^(https?:|mailto:|tel:|sms:)/i.test(text)) return text;
  if (linkType === "phone") return `tel:${text}`;
  if (linkType === "sms") return `sms:${text}`;
  if (linkType === "email") return `mailto:${text}`;
  return `https://${text}`;
}

function publicBase() {
  return serverEnv("PUBLIC_APP_URL").replace(/\/$/, "") || "https://controlp.io";
}

async function verifyCustomerRequest(request: Request) {
  const config = getServerSupabaseConfig();
  if (config.error) return { error: config.error };

  const authHeader = request.headers.get("authorization") || "";
  const accessToken = authHeader.replace(/^Bearer\s+/i, "");
  if (!accessToken) return { error: jsonError("Missing customer session token.", 401) };

  const userClient = createClient(config.supabaseUrl, config.publishableKey, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });

  const authResult = await userClient.auth.getUser(accessToken);
  const actorId = authResult.data.user?.id;
  if (authResult.error || !actorId) return { error: jsonError("Invalid customer session.", 401) };

  const adminClient = createClient(config.supabaseUrl, config.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const profileResult = await adminClient
    .from("users")
    .select("id, email, full_name, phone, company, profile_photo_url, role, status, deleted_at")
    .eq("id", actorId)
    .maybeSingle();

  if (profileResult.error || !profileResult.data) return { error: jsonError("Customer profile not found.", 404) };
  if (profileResult.data.deleted_at || !["active", "pending"].includes(clean(profileResult.data.status))) {
    return { error: jsonError("Your account is not active.", 403) };
  }

  return { actorId, profile: profileResult.data, adminClient };
}

async function uniqueSlug(adminClient: { from: (table: string) => any }, requested: string, existingId?: string) {
  const base = slugify(requested);
  for (let index = 0; index < 50; index += 1) {
    const candidate = index === 0 ? base : `${base}-${index + 1}`;
    const result = await adminClient.from("digital_cards").select("id").eq("slug", candidate).maybeSingle();
    if (result.error) throw new Error(result.error.message);
    const row = result.data as { id?: string } | null;
    if (!row || row.id === existingId) return candidate;
  }
  return `${base}-${Date.now().toString(36)}`;
}

function cardSelect() {
  return "*, digital_card_links(id, label, url, link_type, icon, display_order, is_visible, open_in_new_tab, click_count, created_at, updated_at), digital_card_sections(id, section_type, label, content, display_order, is_visible, customer_editable, margin_top, margin_right, margin_bottom, margin_left, padding_top, padding_right, padding_bottom, padding_left, created_at, updated_at)";
}

function buildLinks(links: DigitalCardLinkBody[] | undefined, cardId: string) {
  return (links || [])
    .map((link, index) => {
      const label = clean(link.label);
      const linkType = LINK_TYPES.has(clean(link.link_type)) ? clean(link.link_type) : "custom";
      const url = safeLinkUrl(link.url, linkType);
      if (!label || !url) return null;
      return {
        digital_card_id: cardId,
        label,
        url,
        link_type: linkType,
        icon: nullable(link.icon),
        display_order: Number(link.display_order || index + 1),
        is_visible: link.is_visible !== false,
        open_in_new_tab: link.open_in_new_tab !== false,
      };
    })
    .filter((link): link is {
      digital_card_id: string;
      label: string;
      url: string;
      link_type: string;
      icon: string | null;
      display_order: number;
      is_visible: boolean;
      open_in_new_tab: boolean;
    } => Boolean(link));
}

function spacing(value: unknown, fallback = 0) {
  const number = Number(value ?? fallback);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(0, Math.min(240, Math.round(number)));
}

function buildSections(sections: DigitalCardSectionBody[] | undefined, cardId: string) {
  return (sections || [])
    .map((section, index) => {
      const sectionType = SECTION_TYPES.has(clean(section.section_type)) ? clean(section.section_type) : "custom";
      const label = clean(section.label) || sectionType.replace(/_/g, " ");
      return {
        digital_card_id: cardId,
        section_type: sectionType,
        label,
        content: section.content && typeof section.content === "object" ? section.content : {},
        display_order: Number(section.display_order || index + 1),
        is_visible: section.is_visible !== false,
        customer_editable: section.customer_editable !== false,
        margin_top: spacing(section.margin_top),
        margin_right: spacing(section.margin_right),
        margin_bottom: spacing(section.margin_bottom, 16),
        margin_left: spacing(section.margin_left),
        padding_top: spacing(section.padding_top),
        padding_right: spacing(section.padding_right),
        padding_bottom: spacing(section.padding_bottom),
        padding_left: spacing(section.padding_left),
      };
    });
}

function isTableMissing(msg: string | null | undefined) {
  return typeof msg === "string" && (msg.includes("schema cache") || msg.includes("does not exist") || msg.includes("relation") || msg.includes("Could not find"));
}

export async function GET(request: Request) {
  const verified = await verifyCustomerRequest(request);
  if (verified.error) return verified.error;

  // Phase 1: cards + user-level data in parallel
  const [cardsResult, ordersResult, productsResult, messagesResult, paymentsResult] = await Promise.all([
    verified.adminClient
      .from("digital_cards")
      .select(cardSelect())
      .eq("user_id", verified.actorId)
      .order("updated_at", { ascending: false }),
    verified.adminClient
      .from("orders")
      .select("id, order_number, status, payment_status, total, created_at")
      .eq("user_id", verified.actorId)
      .order("created_at", { ascending: false })
      .limit(20),
    verified.adminClient
      .from("products")
      .select("id, name, slug, category, tagline, sale_price, base_price")
      .or("product_type.ilike.%nfc%,name.ilike.%qr%,name.ilike.%business card%,name.ilike.%sticker%")
      .limit(8),
    verified.adminClient
      .from("messages")
      .select("id", { count: "exact", head: true })
      .eq("user_id", verified.actorId)
      .eq("internal_only", false),
    verified.adminClient
      .from("payments")
      .select("id", { count: "exact", head: true })
      .eq("user_id", verified.actorId),
  ]);

  const failed = [cardsResult, ordersResult, productsResult].find((result) => result.error);
  if (failed?.error) return jsonError(failed.error.message, 400);

  const cardIds = ((cardsResult.data ?? []) as unknown as Array<{ id: string }>).map((c) => c.id);

  // Phase 2: card-level analytics (requires card IDs)
  const [leadsResult, eventsResult, bookingsResult] = cardIds.length
    ? await Promise.all([
        verified.adminClient
          .from("digital_card_leads")
          .select("id, name, email, phone, message, status, created_at")
          .in("digital_card_id", cardIds)
          .order("created_at", { ascending: false })
          .limit(20),
        verified.adminClient
          .from("digital_card_events")
          .select("event_type")
          .in("digital_card_id", cardIds)
          .limit(5000),
        verified.adminClient
          .from("booking_appointments")
          .select("id", { count: "exact", head: true })
          .eq("customer_id", verified.actorId),
      ])
    : [
        { data: [] as Array<{ id: string; name: string | null; email: string | null; phone: string | null; message: string | null; status: string | null; created_at: string | null }>, error: null, count: null },
        { data: [] as Array<{ event_type: string }>, error: null, count: null },
        { data: null, error: null, count: 0 },
      ];

  const leads = leadsResult.error && isTableMissing(leadsResult.error.message) ? [] : (leadsResult.data ?? []) as Array<{ id: string; name: string | null; email: string | null; phone: string | null; message: string | null; status: string | null; created_at: string | null }>;
  const events = eventsResult.error && isTableMissing(eventsResult.error.message) ? [] : (eventsResult.data ?? []) as Array<{ event_type: string }>;
  const eventCounts = events.reduce<Record<string, number>>((acc, e) => { acc[e.event_type] = (acc[e.event_type] || 0) + 1; return acc; }, {});

  return NextResponse.json({
    profile: verified.profile,
    cards: cardsResult.data ?? [],
    orders: ordersResult.data ?? [],
    products: productsResult.data ?? [],
    publicBase: publicBase(),
    stats: {
      leads: leads.length,
      newLeads: leads.filter((l) => l.status === "new").length,
      saves: eventCounts.save_contact || 0,
      shares: eventCounts.share || 0,
      qrScans: eventCounts.qr_scan || 0,
      nfcTaps: eventCounts.nfc_tap || 0,
      messages: messagesResult.error ? 0 : (messagesResult.count ?? 0),
      payments: paymentsResult.error ? 0 : (paymentsResult.count ?? 0),
      bookings: bookingsResult.error && isTableMissing(bookingsResult.error.message) ? 0 : (bookingsResult.count ?? 0),
    },
    recentLeads: leads.slice(0, 8),
  });
}

export async function POST(request: Request) {
  const verified = await verifyCustomerRequest(request);
  if (verified.error) return verified.error;

  const body = await request.json().catch(() => null) as DigitalCardBody | null;
  if (!body) return jsonError("Digital card payload is required.");

  const cardName = clean(body.card_name || body.display_name || "My digital card");
  const status = STATUSES.has(clean(body.status)) ? clean(body.status) : "draft";
  const slug = await uniqueSlug(verified.adminClient, clean(body.slug || cardName), body.id);
  const isPublic = Boolean(body.is_public || status === "published");
  const publicUrl = `${publicBase()}/c/${slug}`;
  const now = new Date().toISOString();

  const payload = {
    user_id: verified.actorId,
    customer_id: verified.actorId,
    card_name: cardName,
    slug,
    status,
    is_public: isPublic,
    public_url: publicUrl,
    first_name: nullable(body.first_name),
    last_name: nullable(body.last_name),
    display_name: nullable(body.display_name) || cardName,
    job_title: nullable(body.job_title),
    company_name: nullable(body.company_name || verified.profile.company),
    department: nullable(body.department),
    bio: nullable(body.bio),
    profile_photo_url: safeUrl(body.profile_photo_url),
    logo_url: safeUrl(body.logo_url),
    background_image_url: safeUrl(body.background_image_url),
    background_color: clean(body.background_color) || "#07130b",
    accent_color: clean(body.accent_color) || "#a3ff12",
    text_color: clean(body.text_color) || "#f7fff2",
    card_mode: CARD_MODES.has(clean(body.card_mode)) ? clean(body.card_mode) : "standard",
    theme_mode: THEME_MODES.has(clean(body.theme_mode)) ? clean(body.theme_mode) : "dark",
    layout_template: LAYOUT_TEMPLATES.has(clean(body.layout_template)) ? clean(body.layout_template) : "classic",
    qr_logo_url: safeUrl(body.qr_logo_url),
    qr_corner_style: QR_CORNER_STYLES.has(clean(body.qr_corner_style)) ? clean(body.qr_corner_style) : "square",
    qr_dot_style: QR_DOT_STYLES.has(clean(body.qr_dot_style)) ? clean(body.qr_dot_style) : "square",
    lead_form_settings: body.lead_form_settings && typeof body.lead_form_settings === "object" ? body.lead_form_settings : {},
    slider_pages: Array.isArray(body.slider_pages) ? body.slider_pages : [],
    media_settings: body.media_settings && typeof body.media_settings === "object" ? body.media_settings : {},
    button_style: clean(body.button_style) || "rounded",
    layout_style: clean(body.layout_style) || "stacked",
    primary_phone: nullable(body.primary_phone || verified.profile.phone),
    mobile_phone: nullable(body.mobile_phone),
    office_phone: nullable(body.office_phone),
    sms_phone: nullable(body.sms_phone || body.primary_phone || verified.profile.phone),
    primary_email: nullable(body.primary_email || verified.profile.email),
    secondary_email: nullable(body.secondary_email),
    website_url: safeUrl(body.website_url),
    address_line_1: nullable(body.address_line_1),
    address_line_2: nullable(body.address_line_2),
    city: nullable(body.city),
    state: nullable(body.state),
    postal_code: nullable(body.postal_code),
    country: clean(body.country) || "US",
    maps_url: safeUrl(body.maps_url),
    intro_video_url: safeUrl(body.intro_video_url),
    qr_settings: body.qr_settings || { foreground: "#07130b", background: "#ffffff", size: 512 },
    nfc_status: isNfcStatus(clean(body.nfc_status)) ? clean(body.nfc_status) : "not_ordered",
    published_at: isPublic && status === "published" ? now : null,
  };

  // Billing and access fields (access_status, plan, subscription, assigned order/product)
  // are set by staff and checkout only. A customer edit never changes them, and a new
  // card always starts as a trial with none of them.
  const result = body.id
    ? await verified.adminClient
        .from("digital_cards")
        .update(payload)
        .eq("id", body.id)
        .eq("user_id", verified.actorId)
        .select("id")
        .single()
    : await verified.adminClient
        .from("digital_cards")
        .insert({ ...payload, access_status: "trial", access_plan: null, subscription_provider: null, subscription_reference: null, assigned_order_id: null, assigned_product_id: null })
        .select("id")
        .single();

  if (result.error) return jsonError(result.error.message, 400);

  const cardId = result.data.id;

  // Replace links and sections without a window where a failed write leaves the
  // card empty: insert the new rows first, and only then remove the rows they replace.
  const [oldLinks, oldSections] = await Promise.all([
    verified.adminClient.from("digital_card_links").select("id").eq("digital_card_id", cardId),
    verified.adminClient.from("digital_card_sections").select("id").eq("digital_card_id", cardId),
  ]);
  if (oldLinks.error) return jsonError(oldLinks.error.message, 400);
  if (oldSections.error) return jsonError(oldSections.error.message, 400);

  const linkRows = buildLinks(body.links, cardId);
  let newLinkIds: string[] = [];
  if (linkRows.length) {
    const linksResult = await verified.adminClient.from("digital_card_links").insert(linkRows).select("id");
    if (linksResult.error) return jsonError(linksResult.error.message, 400);
    newLinkIds = ((linksResult.data ?? []) as { id: string }[]).map((row) => row.id);
  }

  const sectionRows = buildSections(body.sections, cardId);
  if (sectionRows.length) {
    const sectionsResult = await verified.adminClient.from("digital_card_sections").insert(sectionRows);
    if (sectionsResult.error) {
      // Undo the links just added so the card keeps exactly what it had before.
      if (newLinkIds.length) await verified.adminClient.from("digital_card_links").delete().in("id", newLinkIds);
      return jsonError(sectionsResult.error.message, 400);
    }
  }

  const staleLinkIds = ((oldLinks.data ?? []) as { id: string }[]).map((row) => row.id);
  if (staleLinkIds.length) {
    const removed = await verified.adminClient.from("digital_card_links").delete().in("id", staleLinkIds);
    if (removed.error) return jsonError(removed.error.message, 400);
  }
  const staleSectionIds = ((oldSections.data ?? []) as { id: string }[]).map((row) => row.id);
  if (staleSectionIds.length) {
    const removed = await verified.adminClient.from("digital_card_sections").delete().in("id", staleSectionIds);
    if (removed.error) return jsonError(removed.error.message, 400);
  }

  const cardResult = await verified.adminClient
    .from("digital_cards")
    .select(cardSelect())
    .eq("id", cardId)
    .single();

  if (cardResult.error) return jsonError(cardResult.error.message, 400);
  return NextResponse.json({ card: cardResult.data });
}

/** Update a card's NFC status (set to "programmed" after a successful NFC write). Owner only. */
export async function PATCH(request: Request) {
  const verified = await verifyCustomerRequest(request);
  if (verified.error) return verified.error;

  const body = await request.json().catch(() => null) as { id?: string; nfc_status?: string } | null;
  if (!body?.id) return jsonError("Digital card id is required.");
  const nfcStatus = clean(body.nfc_status);
  if (!isNfcStatus(nfcStatus)) return jsonError("Unsupported NFC status.");

  const result = await verified.adminClient
    .from("digital_cards")
    .update({ nfc_status: nfcStatus })
    .eq("id", body.id)
    .eq("user_id", verified.actorId)
    .select("id, nfc_status")
    .maybeSingle();

  if (result.error) return jsonError(result.error.message, 400);
  if (!result.data) return jsonError("Digital card not found.", 404);
  return NextResponse.json({ card: result.data });
}

export async function DELETE(request: Request) {
  const verified = await verifyCustomerRequest(request);
  if (verified.error) return verified.error;

  const url = new URL(request.url);
  const id = url.searchParams.get("id");
  if (!id) return jsonError("Digital card id is required.");

  const result = await verified.adminClient
    .from("digital_cards")
    .delete()
    .eq("id", id)
    .eq("user_id", verified.actorId);

  if (result.error) return jsonError(result.error.message, 400);
  return NextResponse.json({ ok: true });
}
