"use client";

import { JsonTextarea, Section } from "./fields";
import { ADVANCED_FIELDS, OPTION_FIELDS, type AdvancedField, type ProductForm } from "./model";
import type { TabProps } from "./types";

const ADVANCED_LABELS: Record<AdvancedField, { label: string; hint: string }> = {
  meta: { label: "meta", hint: "Free-form settings other parts of the site read. Leave blank to keep what's there." },
  attributes: { label: "attributes", hint: "Extra product attributes (list)." },
  price_rules: { label: "price_rules", hint: "Legacy pricing rules (list)." },
  personalization_schema: { label: "personalization_schema", hint: "Personalization fields for the designer (list)." },
  production_requirements: { label: "production_requirements", hint: "Notes for production (object)." },
  product_assets: { label: "product_assets", hint: "Extra asset files (list)." },
  import_sources: { label: "import_sources", hint: "Where this product was imported from (list)." },
};

type RawKey =
  | "gallery" | "quantity_tiers" | "features" | "specifications" | "faqs" | "tips" | "template_files" | "designer_surfaces"
  | "file_upload_requirements" | "designer_constraints" | "proofing_settings";

const RAW_LABELS: Record<RawKey, string> = {
  gallery: "photo_gallery",
  quantity_tiers: "quantity_tiers",
  features: "features",
  specifications: "specifications",
  faqs: "faqs",
  tips: "tips",
  template_files: "template_files",
  designer_surfaces: "designer_surfaces",
  file_upload_requirements: "file_upload_requirements",
  designer_constraints: "designer_constraints",
  proofing_settings: "proofing_settings",
};

/** Structured fields the editor couldn't turn into rows, kept as JSON. */
function rawFields(form: ProductForm) {
  const out: { id: string; label: string; raw: string; apply: (f: ProductForm, raw: string) => ProductForm }[] = [];
  for (const key of Object.keys(RAW_LABELS) as RawKey[]) {
    const field = form[key];
    if (field.mode === "raw") out.push({ id: key, label: RAW_LABELS[key], raw: field.raw, apply: (f, raw) => ({ ...f, [key]: { mode: "raw", raw } }) });
  }
  for (const key of OPTION_FIELDS) {
    const field = form.options[key];
    if (field.mode === "raw") out.push({ id: key, label: key, raw: field.raw, apply: (f, raw) => ({ ...f, options: { ...f.options, [key]: { mode: "raw", raw } } }) });
  }
  return out;
}

export function AdvancedTab({ form, update }: TabProps) {
  const raws = rawFields(form);
  return (
    <div className="space-y-4">
      {raws.length > 0 && (
        <Section title="Kept as JSON" description="These fields are stored in a shape the editor doesn't recognize. They're saved exactly as written here.">
          {raws.map((r) => (
            <JsonTextarea key={r.id} label={r.label} value={r.raw} rows={8} onChange={(raw) => update((f) => r.apply(f, raw))} />
          ))}
        </Section>
      )}
      <Section title="Raw data" description="For developers. Invalid JSON blocks saving until it's fixed.">
        {ADVANCED_FIELDS.map((key) => (
          <JsonTextarea
            key={key}
            label={ADVANCED_LABELS[key].label}
            hint={ADVANCED_LABELS[key].hint}
            value={form.advanced[key]}
            rows={key === "meta" ? 8 : 5}
            onChange={(raw) => update((f) => ({ ...f, advanced: { ...f.advanced, [key]: raw } }))}
          />
        ))}
      </Section>
    </div>
  );
}
