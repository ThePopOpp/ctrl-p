"use client";

import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import { normalize, type Layout } from "./layout";

// Where a dashboard layout lives: always in this browser (per signed-in user,
// under one key), and in the database through /api/admin/dashboard-layout
// when its table exists. Either can be missing; the newest copy wins.

export const LOCAL_KEY = "ctrlp.admin.dashboard.v1";
export const NOTES_KEY = "ctrlp.admin.dashboard.notes.v1";
export const PANEL_WIDTH_KEY = "ctrlp.admin.dashboard.panel-width";
export const INTRO_KEY = "ctrlp.admin.dashboard.intro-dismissed";

type LocalStore = { users?: Record<string, unknown> };

function readStore(key: string): LocalStore & Record<string, unknown> {
  try {
    const value = JSON.parse(window.localStorage.getItem(key) ?? "null");
    return value && typeof value === "object" ? value : {};
  } catch {
    return {};
  }
}

function writeStore(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function readLocalLayout<T extends string>(userId: string, types: readonly T[]): Layout<T> | null {
  return normalize(readStore(LOCAL_KEY).users?.[userId] ?? null, types);
}

export function writeLocalLayout(userId: string, layout: Layout<string>) {
  const store = readStore(LOCAL_KEY);
  return writeStore(LOCAL_KEY, { ...store, users: { ...(store.users ?? {}), [userId]: layout } });
}

export function readNote(userId: string, cardId: string) {
  const value = readStore(NOTES_KEY)[`${userId}:${cardId}`];
  return typeof value === "string" ? value : "";
}

export function writeNote(userId: string, cardId: string, text: string) {
  const store = readStore(NOTES_KEY);
  return writeStore(NOTES_KEY, { ...store, [`${userId}:${cardId}`]: text.slice(0, 20000) });
}

async function token() {
  const db = getSupabaseBrowserClient();
  if (!db) return null;
  return (await db.auth.getSession()).data.session?.access_token ?? null;
}

/** The layout saved to your account, or stored:false when the table isn't there (or you're offline). */
export async function fetchRemoteLayout(): Promise<{ stored: boolean; layout: unknown }> {
  try {
    const access = await token();
    if (!access) return { stored: false, layout: null };
    const response = await fetch("/api/admin/dashboard-layout", { headers: { authorization: `Bearer ${access}` }, cache: "no-store" });
    if (!response.ok) return { stored: false, layout: null };
    const payload = (await response.json()) as { stored?: boolean; layout?: unknown };
    return { stored: Boolean(payload.stored), layout: payload.layout ?? null };
  } catch {
    return { stored: false, layout: null };
  }
}

/** Saves to your account; stored:false means only this browser has it. */
export async function saveRemoteLayout(layout: Layout<string>): Promise<{ stored: boolean }> {
  try {
    const access = await token();
    if (!access) return { stored: false };
    const response = await fetch("/api/admin/dashboard-layout", {
      method: "PUT",
      headers: { "content-type": "application/json", authorization: `Bearer ${access}` },
      body: JSON.stringify({ layout }),
    });
    if (!response.ok) return { stored: false };
    const payload = (await response.json()) as { stored?: boolean };
    return { stored: Boolean(payload.stored) };
  } catch {
    return { stored: false };
  }
}
