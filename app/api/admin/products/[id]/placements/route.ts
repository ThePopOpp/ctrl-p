import { NextResponse } from "next/server";

import { jsonError, verifyAdminRequest } from "@/lib/admin/server-auth";
import {
  PLACEMENTS_MIGRATION_PENDING,
  PUBLIC_PRODUCT_COLUMNS,
  cleanPlacementPatch,
  isMissingProductIdColumn,
  productPlacementBlocker,
  type ProductPlacementRow,
  type PublicProductRow,
} from "@/lib/products/product-placements";
import { loadSlotByKey, loadSlotFillCounts, loadSlots } from "@/lib/products/queries";
import { placementSchedule, validateDisplayMode } from "@/lib/products/shape";
import { loadPublicProductsById } from "@/lib/products/slot-resolver";
import type { DisplayMode, PlacementRow } from "@/lib/products/types";

export const dynamic = "force-dynamic";

const PRODUCT_ROLES = ["super_admin", "admin", "employee", "staff", "production_manager"];

async function loadProduct(db: import("@supabase/supabase-js").SupabaseClient, id: string) {
  const { data, error } = await db.from("products").select(PUBLIC_PRODUCT_COLUMNS).eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return (data as unknown as PublicProductRow) ?? null;
}

// GET /api/admin/products/:id/placements
// Every storefront slot this product could go into, grouped by surface, with
// its current placement (if any), the slot's fill, and why a slot is locked.
// `card` is the product's public shape, for the placement preview.
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const verified = await verifyAdminRequest(request, PRODUCT_ROLES);
  if (verified.error) return verified.error;

  const { id } = await params;
  const db = verified.adminClient;

  try {
    const product = await loadProduct(db, id);
    if (!product) return jsonError("Product not found.", 404);

    const [slots, fill, placementsResult, preview] = await Promise.all([
      loadSlots(db),
      loadSlotFillCounts(db),
      db.from("card_placements").select("*").eq("product_id", id),
      loadPublicProductsById([id], db, { includeInactive: true }),
    ]);

    const migrationPending = isMissingProductIdColumn(placementsResult.error);
    if (placementsResult.error && !migrationPending) return jsonError(placementsResult.error.message, 400);
    const placements = (migrationPending ? [] : placementsResult.data ?? []) as ProductPlacementRow[];

    const rows = slots
      .filter((slot) => slot.is_active)
      .map((slot) => {
        const placed = placements.filter((p) => p.slot_id === slot.id);
        const filled = fill[slot.id] ?? 0;
        return {
          slot,
          filled,
          full: filled >= slot.max_items && !placed.some((p) => p.is_active),
          unavailableReason: migrationPending ? PLACEMENTS_MIGRATION_PENDING : (productPlacementBlocker(slot, product)?.message ?? null),
          allowedDisplayModes: slot.allowed_display_modes.filter((mode) => !validateDisplayMode(slot, mode)),
          placements: placed.map((p) => ({ ...p, schedule: placementSchedule(p) })),
        };
      });

    return NextResponse.json({
      product: { id: product.id, name: product.name, slug: product.slug, status: product.status, active: Boolean(product.active) },
      card: preview.get(id) ?? null,
      slots: rows,
      activeCount: placements.filter((p) => p.is_active).length,
      migrationPending,
    });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Could not load placements.", 500);
  }
}

// POST /api/admin/products/:id/placements  { slot_key, context_id?, display_mode?, ...overrides }
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const verified = await verifyAdminRequest(request, PRODUCT_ROLES);
  if (verified.error) return verified.error;

  const { id } = await params;
  const db = verified.adminClient;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body.slot_key !== "string") return jsonError("slot_key is required.");

  const cleaned = cleanPlacementPatch(body);
  if ("error" in cleaned) return jsonError(cleaned.error);

  try {
    const [product, slot] = await Promise.all([loadProduct(db, id), loadSlotByKey(db, body.slot_key)]);
    if (!product) return jsonError("Product not found.", 404);
    if (!slot) return jsonError(`No slot registered under the key "${body.slot_key}".`, 404);

    const contextId = typeof body.context_id === "string" && body.context_id.trim() ? body.context_id.trim() : null;
    if (slot.context_type && !contextId) return jsonError(`${slot.label} is a per-${slot.context_type} slot, so a context is required.`);
    if (!slot.context_type && contextId) return jsonError(`${slot.label} is a global slot and doesn't take a context.`);

    const blocker = productPlacementBlocker(slot, product);
    if (blocker) return NextResponse.json({ error: blocker.message, violations: [blocker] }, { status: 422 });

    const displayMode = (cleaned.patch.display_mode ?? slot.allowed_display_modes[0]) as DisplayMode;
    const modeViolation = validateDisplayMode(slot, displayMode);
    if (modeViolation) return NextResponse.json({ error: modeViolation.message, violations: [modeViolation] }, { status: 422 });

    if (!slot.supports_scheduling && (cleaned.patch.starts_at || cleaned.patch.ends_at)) {
      return jsonError(`${slot.label} doesn't support scheduled placements.`);
    }

    let occupantsQuery = db.from("card_placements").select("id, product_id, sort_order").eq("slot_id", slot.id).eq("is_active", true);
    occupantsQuery = contextId ? occupantsQuery.eq("context_id", contextId) : occupantsQuery.is("context_id", null);
    const occupants = await occupantsQuery;
    if (isMissingProductIdColumn(occupants.error)) return jsonError(PLACEMENTS_MIGRATION_PENDING, 409);
    if (occupants.error) return jsonError(occupants.error.message, 400);
    const rows = (occupants.data ?? []) as Array<{ id: string; product_id: string | null; sort_order: number }>;

    if (rows.some((o) => o.product_id === id)) return jsonError(`"${product.name}" is already in ${slot.label}.`, 409);
    if (rows.length >= slot.max_items) {
      return NextResponse.json(
        { error: `${slot.label} holds ${slot.max_items} item${slot.max_items === 1 ? "" : "s"} and is full. Remove one first.` },
        { status: 422 },
      );
    }

    const nextSort = cleaned.patch.sort_order ?? rows.reduce((max, o) => Math.max(max, o.sort_order + 1), 0);
    const insert = await db
      .from("card_placements")
      .insert({
        product_id: id,
        card_id: null,
        slot_id: slot.id,
        context_id: contextId,
        display_mode: displayMode,
        sort_order: nextSort,
        title_override: cleaned.patch.title_override ?? null,
        subtitle_override: cleaned.patch.subtitle_override ?? null,
        cta_label: cleaned.patch.cta_label ?? null,
        cta_href: cleaned.patch.cta_href ?? null,
        badge_text: cleaned.patch.badge_text ?? null,
        starts_at: cleaned.patch.starts_at ?? null,
        ends_at: cleaned.patch.ends_at ?? null,
        is_active: cleaned.patch.is_active ?? true,
        created_by: verified.actorId,
      })
      .select("*")
      .single();

    if (isMissingProductIdColumn(insert.error) || /card_id.*not-null|null value in column "card_id"/i.test(insert.error?.message ?? "")) {
      return jsonError(PLACEMENTS_MIGRATION_PENDING, 409);
    }
    if (insert.error) return jsonError(insert.error.message, 400);

    const placement = insert.data as PlacementRow;
    return NextResponse.json({ placement: { ...placement, schedule: placementSchedule(placement) }, slot }, { status: 201 });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Could not add the placement.", 500);
  }
}
