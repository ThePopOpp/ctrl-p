"use client";

import { useMemo } from "react";

import { Section, RowListEditor } from "./fields";
import type { TabProps } from "./types";

// Shirt / hat colors (products.attributes.garment_colors; lib/products/garment-colors.ts).
// Lives inside the Advanced "attributes" JSON, so this edits that text: other
// keys in it are kept. Customers see these as swatches on the product page and
// in the designer; checkout only accepts a listed color. Fields this table
// doesn't edit (the color's photos: image / images per style) ride along in
// `extra` and are written back unchanged.

type ColorRow = { id: string; name: string; hex: string; hex2: string; styles: string; extra: Record<string, unknown> };
const EDITED = new Set(["name", "hex", "hex2", "styles"]);

const HEX = /^#[0-9a-f]{6}$/i;
// Position-based ids: rows are re-read from the JSON on every keystroke, so ids must not change.
const rowId = (i: number) => `color-${i}`;

function readAttributes(raw: string): Record<string, unknown> | null {
  if (!raw.trim()) return {};
  try {
    const v = JSON.parse(raw);
    if (Array.isArray(v) && v.length === 0) return {};
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function toRows(attrs: Record<string, unknown>): ColorRow[] {
  const list = Array.isArray(attrs.garment_colors) ? attrs.garment_colors : [];
  return list.map((c, i) => {
    const o = (c && typeof c === "object" ? c : {}) as Record<string, unknown>;
    return {
      id: rowId(i),
      name: typeof o.name === "string" ? o.name : "",
      hex: typeof o.hex === "string" ? o.hex : "",
      hex2: typeof o.hex2 === "string" ? o.hex2 : "",
      styles: Array.isArray(o.styles) ? o.styles.filter((s) => typeof s === "string").join(", ") : "",
      extra: Object.fromEntries(Object.entries(o).filter(([k]) => !EDITED.has(k))),
    };
  });
}

/** The color's photos (garment-colors.ts image / images), for the preview. */
function rowPhotos(r: ColorRow): string[] {
  const own = typeof r.extra.image === "string" ? [r.extra.image] : [];
  const map = r.extra.images && typeof r.extra.images === "object" && !Array.isArray(r.extra.images) ? Object.values(r.extra.images as Record<string, unknown>) : [];
  return [...new Set([...own, ...map].filter((u): u is string => typeof u === "string" && u.startsWith("https://")))];
}

function fromRows(rows: ColorRow[]) {
  return rows.map((r) => ({
    ...r.extra,
    name: r.name.trim(),
    hex: r.hex.trim(),
    ...(r.hex2.trim() ? { hex2: r.hex2.trim() } : {}),
    ...(r.styles.trim() ? { styles: r.styles.split(",").map((s) => s.trim()).filter(Boolean) } : {}),
  }));
}

export function GarmentColorsSection({ form, update, openTab }: Pick<TabProps, "form" | "update" | "openTab">) {
  const attrs = useMemo(() => readAttributes(form.advanced.attributes), [form.advanced.attributes]);
  const rows = useMemo(() => (attrs ? toRows(attrs) : []), [attrs]);

  const write = (next: ColorRow[]) =>
    update((f) => {
      const current = readAttributes(f.advanced.attributes) ?? {};
      const value = { ...current, garment_colors: fromRows(next) };
      if (!next.length) delete (value as Record<string, unknown>).garment_colors;
      return { ...f, advanced: { ...f.advanced, attributes: JSON.stringify(value, null, 2) } };
    });

  const invalid = rows.filter((r) => r.name.trim() && (!HEX.test(r.hex.trim()) || (r.hex2.trim() && !HEX.test(r.hex2.trim()))));

  return (
    <Section
      title="Garment colors"
      description="Shirt or hat colors customers pick from (swatches on the product page and in the designer). Colors don't change the price. Second color = two-tone (e.g. trucker mesh). Styles limits a color to some garments / hat styles; leave blank for all. Photos of each color (image / images per style) are set in Advanced → attributes and kept when you edit here."
    >
      {!attrs ? (
        <p className="text-xs text-destructive">
          The attributes JSON isn&apos;t valid, so colors can&apos;t be edited here.{" "}
          <button type="button" className="underline" onClick={() => openTab("advanced")}>Fix it in Advanced</button>.
        </p>
      ) : (
        <>
          <RowListEditor<ColorRow>
            rows={rows}
            onChange={write}
            columns={[
              { key: "name", label: "Name", placeholder: "e.g. Heather Gray", className: "sm:col-span-3" },
              { key: "hex", label: "Color (hex)", placeholder: "#141414", className: "sm:col-span-2" },
              { key: "hex2", label: "Second color", placeholder: "optional", className: "sm:col-span-2" },
              { key: "styles", label: "Only for styles", placeholder: "e.g. Trucker (Mesh Back)", className: "sm:col-span-5" },
            ]}
            blank={() => ({ id: rowId(rows.length), name: "", hex: "#ffffff", hex2: "", styles: "", extra: {} })}
            addLabel="Add color"
            empty="No colors yet. Customers won't be asked to pick one."
            itemName="Color"
          />
          {rows.length > 0 && (
            <div className="flex flex-wrap gap-2" aria-label="Color preview">
              {rows.map((r) => {
                const photos = rowPhotos(r);
                return (
                <span key={r.id} title={photos.length ? `${r.name} · ${photos.length} photo${photos.length === 1 ? "" : "s"}` : r.name} className="inline-flex items-center gap-1.5 rounded-full border px-2 py-1 text-xs">
                  {photos[0] && <img src={photos[0]} alt="" className="h-6 w-6 rounded bg-muted object-contain" />}
                  <span
                    className="h-4 w-4 rounded-full border"
                    style={{ background: HEX.test(r.hex2.trim()) ? `linear-gradient(135deg, ${r.hex} 50%, ${r.hex2} 50%)` : HEX.test(r.hex.trim()) ? r.hex : "transparent" }}
                  />
                  {r.name || "Unnamed"}
                </span>
                );
              })}
            </div>
          )}
          {invalid.length > 0 && (
            <p className="text-xs text-destructive">Use 6-digit hex colors like #1d2a44 for: {invalid.map((r) => r.name).join(", ")}. Colors that aren&apos;t valid are hidden from customers.</p>
          )}
        </>
      )}
    </Section>
  );
}
