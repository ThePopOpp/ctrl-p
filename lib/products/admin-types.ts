// The admin's view of a product row. Every admin list and editor selects
// ADMIN_PRODUCT_COLUMNS so no field is silently dropped (dropping image_url
// once made saves wipe it). Shared by the products workspace, the editor, the
// AI importer and the API routes.

import type { PricingMethod } from "@/lib/pricing/product-price";
import type { RoundingRule } from "@/lib/pricing/types";

export const PRODUCT_STATUSES = ["draft", "active", "archived"] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

export type AdminProduct = {
  id: string;
  sku: string;
  slug: string;
  name: string;
  category: string | null;
  product_type: string | null;
  tagline: string | null;
  short_description: string | null;
  description: string | null;
  status: ProductStatus;
  active: boolean;
  featured: boolean;
  sort_order: number | null;
  stock_status: string | null;
  tags: string[] | null;
  brands: string[] | null;

  // Media
  image_url: string | null;
  photo_gallery: Json;
  gallery: Json;
  video_url: string | null;

  // Pricing
  base_cost: number | null;
  base_price: number | null;
  sale_price: number | null;
  sale_pct: number | null;
  sale_starts_at: string | null;
  sale_ends_at: string | null;
  markup_pct: number;
  rounding_rule: RoundingRule;
  pricing_method: PricingMethod;
  quantity_tiers: Json;
  price_rules: Json;
  coupon_code: string | null;
  tax_status: string | null;
  tax_class: string | null;

  // Vendor
  vendor: "in_house" | "4over" | "b2sign" | null;
  vendor_sku: string | null;
  vendor_product_url: string | null;

  // Options (structured jsonb)
  sizes: Json;
  materials: Json;
  print_options: Json;
  finishing_options: Json;
  turnaround_times: Json;
  shipping_options: Json;
  file_upload_requirements: Json;

  // Content
  features: Json;
  specifications: Json;
  faqs: Json;
  tips: Json;
  attributes: Json;
  accessories: Json;
  similar_products: Json;
  linked_products: Json;
  related_product_ids: string[] | null;
  template_files: Json;
  seo_title: string | null;
  seo_description: string | null;

  // Designer
  customizer_enabled: boolean;
  designer_key: string | null;
  designer_template: Json;
  designer_surfaces: Json;
  designer_constraints: Json;
  personalization_schema: Json;
  proofing_settings: Json;
  production_requirements: Json;
  product_assets: Json;
  mockup_base_image_url: string | null;

  // Shipping
  weight_lbs: number | null;
  dimension_length_in: number | null;
  dimension_width_in: number | null;
  dimension_height_in: number | null;
  shipping_class: string | null;

  // Integrations
  import_sources: Json;
  woo_product_id: number | null;
  woo_permalink: string | null;
  woo_sync_enabled: boolean | null;
  woo_sync_status: string | null;
  woo_last_synced_at: string | null;

  meta: Json;
  archived_at: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
};

export const ADMIN_PRODUCT_COLUMNS = [
  "id", "sku", "slug", "name", "category", "product_type", "tagline", "short_description", "description",
  "status", "active", "featured", "sort_order", "stock_status", "tags", "brands",
  "image_url", "photo_gallery", "gallery", "video_url",
  "base_cost", "base_price", "sale_price", "sale_pct", "sale_starts_at", "sale_ends_at", "markup_pct", "rounding_rule",
  "pricing_method", "quantity_tiers", "price_rules", "coupon_code", "tax_status", "tax_class",
  "vendor", "vendor_sku", "vendor_product_url",
  "sizes", "materials", "print_options", "finishing_options", "turnaround_times", "shipping_options", "file_upload_requirements",
  "features", "specifications", "faqs", "tips", "attributes", "accessories", "similar_products", "linked_products",
  "related_product_ids", "template_files", "seo_title", "seo_description",
  "customizer_enabled", "designer_key", "designer_template", "designer_surfaces", "designer_constraints",
  "personalization_schema", "proofing_settings", "production_requirements", "product_assets", "mockup_base_image_url",
  "weight_lbs", "dimension_length_in", "dimension_width_in", "dimension_height_in", "shipping_class",
  "import_sources", "woo_product_id", "woo_permalink", "woo_sync_enabled", "woo_sync_status", "woo_last_synced_at",
  "meta", "archived_at", "deleted_at", "created_at", "updated_at",
].join(", ");

/** A designer surface (print area) in inches. Stored in products.designer_surfaces. */
export type DesignerSurface = {
  key: string;
  label: string;
  width: number;
  height: number;
  unit: "in";
  /** Optional shape hint for the generic renderer. */
  shape?: "rect" | "rounded" | "circle" | "pennant" | "feather" | "teardrop";
  /** For custom-size products: the allowed range. */
  min_width?: number;
  max_width?: number;
  min_height?: number;
  max_height?: number;
};

/** Content list shapes stored in jsonb columns. */
export type ProductFaq = { question: string; answer: string };
export type ProductSpec = { label: string; value: string };
export type ProductFeature = { title: string; description?: string; icon?: string };
