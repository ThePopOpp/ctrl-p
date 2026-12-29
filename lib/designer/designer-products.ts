// Pure helpers for the designer catalog (app/api/designer/products): turn the
// loosely-typed products.designer_surfaces / designer_constraints jsonb into
// the shapes public/designer.html expects. Browser-safe.

import type { DesignerSurface } from "@/lib/products/admin-types";

export type DesignerConstraints = { bleed_in: number; safe_in: number; min_dpi: number };

const SHAPES = new Set(["rect", "rounded", "circle", "pennant", "feather", "teardrop"]);
const TO_INCHES: Record<string, number> = { in: 1, inch: 1, inches: 1, '"': 1, ft: 12, mm: 1 / 25.4, cm: 1 / 2.54 };

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const round = (n: number) => Math.round(n * 1000) / 1000;

/** Valid surfaces in inches; anything without a positive width and height is dropped. */
export function normalizeSurfaces(value: unknown): DesignerSurface[] {
  const list = Array.isArray(value) ? value : value && typeof value === "object" ? [value] : [];
  const out: DesignerSurface[] = [];
  list.forEach((raw, i) => {
    if (!raw || typeof raw !== "object") return;
    const s = raw as Record<string, unknown>;
    const factor = TO_INCHES[String(s.unit ?? "in").toLowerCase()] ?? 1;
    const conv = (v: unknown) => {
      const n = num(v);
      return n === null || n <= 0 ? undefined : round(n * factor);
    };
    const width = conv(s.width ?? s.w);
    const height = conv(s.height ?? s.h);
    if (!width || !height) return;
    const key = String(s.key ?? (i === 0 ? "front" : `surface-${i + 1}`)).trim() || `surface-${i + 1}`;
    const surface: DesignerSurface = {
      key,
      label: String(s.label ?? s.name ?? (key.charAt(0).toUpperCase() + key.slice(1))),
      width,
      height,
      unit: "in",
    };
    const shape = String(s.shape ?? "").toLowerCase();
    if (SHAPES.has(shape)) surface.shape = shape as DesignerSurface["shape"];
    const minW = conv(s.min_width), maxW = conv(s.max_width), minH = conv(s.min_height), maxH = conv(s.max_height);
    if (minW) surface.min_width = minW;
    if (maxW) surface.max_width = maxW;
    if (minH) surface.min_height = minH;
    if (maxH) surface.max_height = maxH;
    out.push(surface);
  });
  return out;
}

/** Bleed / safe margins (inches) and minimum image resolution, with sensible defaults by size. */
export function normalizeConstraints(value: unknown, surfaces: DesignerSurface[] = []): DesignerConstraints {
  const c = value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  const longest = surfaces.reduce((m, s) => Math.max(m, s.width, s.height), 0);
  const large = longest > 24;
  const bleed = num(c.bleed_in ?? c.bleed);
  const safe = num(c.safe_in ?? c.safe);
  const dpi = num(c.min_dpi ?? c.dpi);
  return {
    bleed_in: bleed !== null && bleed >= 0 ? bleed : 0.125,
    safe_in: safe !== null && safe >= 0 ? safe : large ? 1 : 0.125,
    min_dpi: dpi !== null && dpi > 0 ? dpi : large ? 150 : 300,
  };
}
