import { NextResponse } from "next/server";

import { jsonError, verifyAdminRequest } from "@/lib/admin/server-auth";
import { ADMIN_CONSOLE_ROLES, CATALOG_ROLES, FINANCE_ROLES, OFFICE_STAFF_ROLES, roleIn, ROLES } from "@/lib/rbac/roles";

// Recent orders (with staff-only internal notes) and the product list (with
// vendor cost, vendor and import sources) for the admin dashboard loader in
// lib/admin/admin-api.ts. Signed-in browsers can't read those columns
// (migration 20261231000006_column_privileges), so staff read them here with
// the service role after the staff check.
//
// Scoped by role, like the RLS policies in 20261231000007_role_scopes:
//  - office staff get the 50 latest orders;
//  - production managers only orders that have production jobs, installers
//    only orders behind jobs assigned to them, and neither gets order money or
//    customer contact details;
//  - vendor cost, vendor and import sources only go to catalog roles.

export const dynamic = "force-dynamic";

const ORDER_COLUMNS =
  "id, order_number, user_id, status, production_status, payment_status, subtotal, discount_amount, coupon_id, total, company, customer_email, customer_phone, customer_notes, internal_notes, due_at, users!orders_user_id_fkey(full_name, company)";

// Production roles: what the shop floor needs, without money or contact details.
const PRODUCTION_ORDER_COLUMNS =
  "id, order_number, user_id, status, production_status, payment_status, company, customer_notes, internal_notes, due_at, users!orders_user_id_fkey(company)";

// Office staff outside finance: contact details but no order money.
const MONEY_COLUMNS = new Set(["subtotal", "discount_amount", "coupon_id", "total"]);
const OFFICE_ORDER_COLUMNS = ORDER_COLUMNS.split(", ").filter((column) => !MONEY_COLUMNS.has(column)).join(", ");

const COST_COLUMNS = new Set(["base_cost", "vendor", "import_sources"]);

const PRODUCT_COLUMNS =
  "id, sku, slug, name, category, tagline, description, short_description, product_type, image_url, base_cost, base_price, sale_price, vendor, active, status, stock_status, featured, customizer_enabled, alternate_skus, tags, brands, tax_status, tax_class, coupon_code, accessories, specifications, video_url, photo_gallery, faqs, tips, attributes, similar_products, linked_products, weight_lbs, dimension_length_in, dimension_width_in, dimension_height_in, shipping_class, template_files, import_sources, woo_product_id, woo_permalink, woo_sync_enabled, woo_sync_status, woo_last_synced_at, gallery, sizes, materials, print_options, finishing_options, quantity_tiers, turnaround_times, shipping_options, file_upload_requirements, price_rules, designer_template, designer_surfaces, designer_constraints, personalization_schema, proofing_settings, production_requirements, product_assets, meta, created_at";

export async function GET(request: Request) {
  const verified = await verifyAdminRequest(request, [...ADMIN_CONSOLE_ROLES]);
  if (verified.error) return verified.error;

  const db = verified.adminClient;
  const role = verified.actor.role;
  const office = roleIn(role, OFFICE_STAFF_ROLES);
  const productColumns = roleIn(role, CATALOG_ROLES)
    ? PRODUCT_COLUMNS
    : PRODUCT_COLUMNS.split(", ").filter((column) => !COST_COLUMNS.has(column)).join(", ");

  let ordersQuery = db.from("orders").select(office ? (roleIn(role, FINANCE_ROLES) ? ORDER_COLUMNS : OFFICE_ORDER_COLUMNS) : PRODUCTION_ORDER_COLUMNS).order("created_at", { ascending: false }).limit(50);
  if (!office) {
    let jobs = db.from("production_jobs").select("order_id").not("order_id", "is", null).limit(1000);
    if (role === ROLES.INSTALLER) jobs = jobs.eq("assigned_staff_id", verified.actorId);
    const jobRows = await jobs;
    if (jobRows.error) return jsonError(`production_jobs: ${jobRows.error.message}`, 500);
    const orderIds = [...new Set((jobRows.data ?? []).map((row) => row.order_id as string))];
    if (!orderIds.length) {
      const products = await db.from("products").select(productColumns).order("sort_order", { ascending: true }).limit(200);
      if (products.error) return jsonError(`products: ${products.error.message}`, 500);
      return NextResponse.json({ orders: [], products: products.data ?? [] });
    }
    ordersQuery = ordersQuery.in("id", orderIds.slice(0, 500));
  }

  const [orders, products] = await Promise.all([
    ordersQuery,
    db.from("products").select(productColumns).order("sort_order", { ascending: true }).limit(200),
  ]);

  if (orders.error) return jsonError(`orders: ${orders.error.message}`, 500);
  if (products.error) return jsonError(`products: ${products.error.message}`, 500);

  return NextResponse.json({ orders: orders.data ?? [], products: products.data ?? [] });
}
