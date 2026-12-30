"use client";

// Client calls for the product editor.

import { apiRequest, PipelineApiError } from "@/lib/pipeline/client";
import type { RetailMatrix, VendorPriceRow } from "@/lib/pricing/product-price";
import type { AdminProduct, Json } from "@/lib/products/admin-types";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";

export type PriceHistoryRow = {
  id: string;
  source: "import" | "manual" | "ai_import" | "bulk";
  old_values: Record<string, Json>;
  new_values: Record<string, Json>;
  note: string | null;
  changed_by: string | null;
  created_at: string;
};

export type EditorData = {
  product: AdminProduct | null;
  vendor_prices: VendorPriceRow[];
  history: PriceHistoryRow[];
  retail: RetailMatrix | null;
  categories: { value: string; label: string }[];
  product_types: string[];
  warnings: string[];
};

export const loadEditor = (id: string) => apiRequest<EditorData>(`/api/admin/products/${encodeURIComponent(id)}`);

export const createProduct = (payload: Record<string, Json>) =>
  apiRequest<{ product: AdminProduct }>("/api/admin/products", { method: "POST", body: payload });

export const updateProduct = (id: string, changes: Record<string, Json>) =>
  apiRequest<{ product: AdminProduct }>("/api/admin/products", { method: "PATCH", body: { ...changes, id } });

// In-house price lines (sizes / tiers we price ourselves, not a vendor import).
export type PriceLineFields = { fixed_size_label?: string | null; stock?: string | null; colorspec?: string | null; qty_from?: number; qty_to?: number | null; price_each?: number | null };
type PriceLinesResult = { vendor_prices: VendorPriceRow[] };
const linesUrl = (id: string) => `/api/admin/products/${encodeURIComponent(id)}/price-lines`;
export const addPriceLine = (id: string, body: PriceLineFields & { copy_from?: string | null }) =>
  apiRequest<PriceLinesResult>(linesUrl(id), { method: "POST", body });
export const updatePriceLine = (id: string, lineId: string, changes: PriceLineFields) =>
  apiRequest<PriceLinesResult>(linesUrl(id), { method: "PATCH", body: { ...changes, line_id: lineId } });
export const removePriceLine = (id: string, lineId: string) =>
  apiRequest<PriceLinesResult>(`${linesUrl(id)}?line=${encodeURIComponent(lineId)}`, { method: "DELETE" });

export type BulkAction = "duplicate" | "archive" | "delete";
export type BulkResult = { id: string; ok: boolean; error?: string; mode?: "hard" | "soft"; new_id?: string };

/** One-product bulk action; throws with the server's per-product error when it failed. */
export async function bulkAction(id: string, action: BulkAction): Promise<BulkResult> {
  const response = await apiRequest<{ results?: BulkResult[] }>("/api/admin/products/bulk", { method: "POST", body: { ids: [id], action } });
  const result = response.results?.find((r) => r.id === id) ?? response.results?.[0];
  if (!result) throw new Error("The server didn't report a result.");
  if (!result.ok) throw new Error(result.error || `Couldn't ${action} the product.`);
  return result;
}

export type PhotoUse = "featured" | "gallery" | "mockup_base";
export const generatePhoto = (id: string, body: { scene?: string; custom_scene?: string; showcase?: boolean; use_as?: PhotoUse }) =>
  apiRequest<{ image_url: string }>(`/api/admin/products/${encodeURIComponent(id)}/generate-photo`, { method: "POST", body });

export async function accessToken(): Promise<string> {
  const db = getSupabaseBrowserClient();
  const session = db ? (await db.auth.getSession()).data.session : null;
  if (!session?.access_token) throw new PipelineApiError("Your session ended. Sign in again.", 401);
  return session.access_token;
}

/** Upload one image to the product's folder in storage; returns its public URL. */
export async function uploadProductImage(file: File, sku: string): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error(`${file.name} isn't an image.`);
  if (file.size > 10 * 1024 * 1024) throw new Error(`${file.name} is over 10 MB.`);
  const form = new FormData();
  form.append("file", file);
  form.append("sku", sku || "product");
  const response = await fetch("/api/admin/products/upload-image", {
    method: "POST",
    headers: { authorization: `Bearer ${await accessToken()}` },
    body: form,
  });
  const data = (await response.json().catch(() => ({}))) as { url?: string; error?: string };
  if (!response.ok || !data.url) throw new Error(data.error || `Upload failed for ${file.name}.`);
  return data.url;
}
