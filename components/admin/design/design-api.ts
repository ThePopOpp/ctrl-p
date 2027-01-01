"use client";

// Client helpers for the design library admin pages (/admin/design/*) and the
// product editor's Showcase card.

import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import type { BrandKit, DesignStyle } from "@/lib/design/showcase";

type Stamps = { created_at?: string | null; updated_at?: string | null };
export type AdminBrand = BrandKit & Stamps & { id: string; description?: string | null; sort?: number; active: boolean };
export type AdminStyle = DesignStyle & Stamps & { id: string; sort?: number; active: boolean };
export type DesignLibrary = { brands: AdminBrand[]; styles: AdminStyle[]; usage: { brands: Record<string, number>; styles: Record<string, number> } };

export async function designFetch<T = Record<string, unknown>>(path: string, options?: RequestInit): Promise<T> {
  const session = await getSupabaseBrowserClient()?.auth.getSession();
  const token = session?.data.session?.access_token || "";
  const res = await fetch(path, {
    ...options,
    headers: { "content-type": "application/json", authorization: `Bearer ${token}`, ...(options?.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || "Request failed");
  return data as T;
}

export const loadDesignLibrary = () => designFetch<DesignLibrary>("/api/admin/design");

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Couldn't read that file."));
    reader.readAsDataURL(file);
  });
}

export const KIND_NAMES: Record<string, string> = {
  sign: "Signs",
  banner: "Banners",
  display: "Displays",
  card: "Cards & print",
  apparel: "Apparel",
  hat: "Hats",
  drinkware: "Drinkware",
  flag: "Flags",
  window: "Window",
  floor: "Floor",
  wall: "Wall",
  poster: "Posters",
  table: "Table covers",
  vehicle: "Vehicle",
  art: "Wall art",
};
