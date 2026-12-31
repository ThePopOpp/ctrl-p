import { NextResponse } from "next/server";

import { jsonError, verifyAdminRequest } from "@/lib/admin/server-auth";
import { ADMIN_CONSOLE_ROLES } from "@/lib/rbac/roles";

// Recent orders (with staff-only internal notes) and the product list (with
// vendor cost, vendor and import sources) for the admin dashboard loader in
// lib/admin/admin-api.ts. Signed-in browsers can't read those columns
// (migration 20261231000006_column_privileges), so staff read them here with
// the service role after the staff check.

export const dynamic = "force-dynamic";

const ORDER_COLUMNS =
  "id, order_number, user_id, status, production_status, payment_status, subtotal, discount_amount, coupon_id, total, company, customer_email, customer_phone, customer_notes, internal_notes, due_at, users!orders_user_id_fkey(full_name, company)";

const PRODUCT_COLUMNS =
  "id, sku, slug, name, category, tagline, description, short_description, product_type, image_url, base_cost, base_price, sale_price, vendor, active, status, stock_status, featured, customizer_enabled, alternate_skus, tags, brands, tax_status, tax_class, coupon_code, accessories, specifications, video_url, photo_gallery, faqs, tips, attributes, similar_products, linked_products, weight_lbs, dimension_length_in, dimension_width_in, dimension_height_in, shipping_class, template_files, import_sources, woo_product_id, woo_permalink, woo_sync_enabled, woo_sync_status, woo_last_synced_at, gallery, sizes, materials, print_options, finishing_options, quantity_tiers, turnaround_times, shipping_options, file_upload_requirements, price_rules, designer_template, designer_surfaces, designer_constraints, personalization_schema, proofing_settings, production_requirements, product_assets, meta, created_at";

export async function GET(request: Request) {
  const verified = await verifyAdminRequest(request, [...ADMIN_CONSOLE_ROLES]);
  if (verified.error) return verified.error;

  const db = verified.adminClient;
  const [orders, products] = await Promise.all([
    db.from("orders").select(ORDER_COLUMNS).order("created_at", { ascending: false }).limit(50),
    db.from("products").select(PRODUCT_COLUMNS).order("sort_order", { ascending: true }).limit(200),
  ]);

  if (orders.error) return jsonError(`orders: ${orders.error.message}`, 500);
  if (products.error) return jsonError(`products: ${products.error.message}`, 500);

  return NextResponse.json({ orders: orders.data ?? [], products: products.data ?? [] });
}
