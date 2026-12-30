"use client";

import { useSyncExternalStore } from "react";

export type AdminTheme = "light" | "dark";

/** localStorage key for the admin console's light/dark choice (default dark). */
export const ADMIN_THEME_KEY = "ctrlp.admin.theme";
/** The public site's own theme key, read by the root layout's head script. Restored when leaving the admin console. */
const SITE_THEME_KEY = "cp-theme";
const CHANGE_EVENT = "ctrlp:admin-theme";

/** Fallback for browsers where localStorage throws (private mode), so a toggle still sticks for this tab. */
let memoryTheme: AdminTheme | null = null;

export function readAdminTheme(): AdminTheme {
  try {
    const stored = window.localStorage.getItem(ADMIN_THEME_KEY);
    if (stored === "light" || stored === "dark") return stored;
  } catch {
    /* fall through */
  }
  return memoryTheme ?? "dark";
}

/** Puts the theme on <html> so portalled content (sheets, dialogs, menus, popovers) follows it too. */
export function applyAdminThemeToDocument(theme: AdminTheme) {
  const root = document.documentElement;
  root.classList.toggle("dark", theme === "dark");
  root.style.colorScheme = theme;
}

/** Hands <html> back to the public site's theme (same logic as the root layout script). */
export function restoreSiteTheme() {
  const root = document.documentElement;
  try {
    const stored = window.localStorage.getItem(SITE_THEME_KEY);
    const dark = stored === "dark" || (stored !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    root.classList.toggle("dark", dark);
  } catch {
    /* leave as is */
  }
  root.style.colorScheme = "";
}

export function setAdminTheme(theme: AdminTheme) {
  memoryTheme = theme;
  try {
    window.localStorage.setItem(ADMIN_THEME_KEY, theme);
  } catch {
    /* private mode: still switch for this page */
  }
  applyAdminThemeToDocument(theme);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribe(onChange: () => void) {
  // `storage` fires in other tabs when one tab toggles, so every open admin tab follows.
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === ADMIN_THEME_KEY) onChange();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

const serverSnapshot = (): AdminTheme => "dark";

/** The persisted admin theme, shared by every admin page and kept in sync across tabs. */
export function useAdminTheme(): [AdminTheme, (theme: AdminTheme) => void] {
  const theme = useSyncExternalStore(subscribe, readAdminTheme, serverSnapshot);
  return [theme, setAdminTheme];
}

/**
 * Runs while the server HTML is parsed, before first paint, so a stored "light" choice never flashes dark.
 * Kept as a plain string so it can be inlined in a <script>.
 */
export const adminThemeInitScript = `try{var t=localStorage.getItem(${JSON.stringify(ADMIN_THEME_KEY)})==='light'?'light':'dark';var r=document.documentElement;r.classList.toggle('dark',t==='dark');r.style.colorScheme=t;}catch(e){}`;
