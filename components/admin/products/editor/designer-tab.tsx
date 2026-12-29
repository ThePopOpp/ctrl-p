"use client";

import { ExternalLink } from "lucide-react";

import { Button } from "@/components/ui/button";

import { NumberInput, RawNotice, Section, Select, StructuredRows, Toggle } from "./fields";
import { blankSurface, DESIGNER_KEYS, rawToSurfaceRows, SURFACE_SHAPES, type DesignerConstraints, type SurfaceRow } from "./model";
import type { TabProps } from "./types";

const KEY_LABELS: Record<string, string> = {
  af: "af — A-frame",
  bn: "bn — Banner",
  rs: "rs — Rigid sign",
  fl: "fl — Flag",
  wa: "wa — Wall art",
  bc: "bc — Business card",
  po: "po — Poster",
  bb: "bb — Bike bottle",
  hat: "hat — Hat",
};

export function DesignerTab({ form, set, openTab }: TabProps) {
  const constraints = form.designer_constraints;
  const proofing = form.proofing_settings;
  const setConstraint = (patch: Partial<DesignerConstraints>) => constraints.mode === "fields" && set("designer_constraints", { mode: "fields", value: { ...constraints.value, ...patch } });
  const keyOptions = [{ value: "", label: "None — use the print areas below" }, ...DESIGNER_KEYS.map((k) => ({ value: k, label: KEY_LABELS[k] ?? k }))];
  if (form.designer_key && !DESIGNER_KEYS.includes(form.designer_key as (typeof DESIGNER_KEYS)[number])) keyOptions.push({ value: form.designer_key, label: form.designer_key });
  const testHref = form.slug ? `/designer.html?product=${encodeURIComponent(form.slug)}` : null;

  return (
    <div className="space-y-4">
      <Section
        title="Online designer"
        action={
          testHref ? (
            <Button asChild size="sm" variant="outline">
              <a href={testHref} target="_blank" rel="noreferrer"><ExternalLink className="h-3.5 w-3.5" /> Test in designer</a>
            </Button>
          ) : null
        }
      >
        <Toggle checked={form.customizer_enabled} onChange={(v) => set("customizer_enabled", v)} label="Customers can design this product online" description="Shows the “Design it” button on the product page." />
        <Select label="Legacy designer template" value={form.designer_key} onChange={(v) => set("designer_key", v)} options={keyOptions} hint="Only for products that use one of the original built-in designer templates." />
      </Section>

      <Section title="Print areas" description="Each printable surface, in inches. Add a size range for custom-size products.">
        {form.designer_surfaces.mode === "raw" ? (
          <RawNotice
            onOpenAdvanced={() => openTab("advanced")}
            onConvert={() => {
              const raw = form.designer_surfaces.mode === "raw" ? form.designer_surfaces.raw : "[]";
              set("designer_surfaces", { mode: "rows", rows: rawToSurfaceRows(raw) });
            }}
          />
        ) : (
          <StructuredRows<SurfaceRow>
            field={form.designer_surfaces}
            onChange={(v) => set("designer_surfaces", v)}
            onOpenAdvanced={() => openTab("advanced")}
            columns={[
              { key: "key", label: "Key", placeholder: "front", className: "sm:col-span-2" },
              { key: "label", label: "Label", placeholder: "Front", className: "sm:col-span-3" },
              { key: "width", label: "Width (in)", kind: "number", className: "sm:col-span-2" },
              { key: "height", label: "Height (in)", kind: "number", className: "sm:col-span-2" },
              { key: "shape", label: "Shape", kind: "select", options: [{ value: "", label: "—" }, ...SURFACE_SHAPES.map((s) => ({ value: s, label: s }))], className: "sm:col-span-3" },
              { key: "min_width", label: "Min W", kind: "number", placeholder: "custom", className: "sm:col-span-3" },
              { key: "max_width", label: "Max W", kind: "number", placeholder: "custom", className: "sm:col-span-3" },
              { key: "min_height", label: "Min H", kind: "number", placeholder: "custom", className: "sm:col-span-3" },
              { key: "max_height", label: "Max H", kind: "number", placeholder: "custom", className: "sm:col-span-3" },
            ]}
            blank={() => {
              const rows = form.designer_surfaces.mode === "rows" ? form.designer_surfaces.rows : [];
              return rows.length ? blankSurface(`side-${rows.length + 1}`, `Side ${rows.length + 1}`) : blankSurface();
            }}
            addLabel="Add print area"
            empty="No print areas yet. The designer needs at least one."
            itemName="Print area"
          />
        )}
      </Section>

      <Section title="Artwork rules" description="Applied in the designer and to uploaded files.">
        {constraints.mode === "raw" ? (
          <RawNotice onOpenAdvanced={() => openTab("advanced")} />
        ) : (
          <div className="grid gap-4 sm:grid-cols-3">
            <NumberInput label="Bleed" suffix="in" value={constraints.value.bleed} onChange={(v) => setConstraint({ bleed: v })} placeholder="0.125" />
            <NumberInput label="Safe area" suffix="in" value={constraints.value.safe_area} onChange={(v) => setConstraint({ safe_area: v })} placeholder="0.125" hint="Keep text this far inside the trim." />
            <NumberInput label="Minimum resolution" suffix="DPI" value={constraints.value.min_dpi} onChange={(v) => setConstraint({ min_dpi: v })} placeholder="150" />
          </div>
        )}
      </Section>

      <Section title="Proofing">
        {proofing.mode === "raw" ? (
          <RawNotice onOpenAdvanced={() => openTab("advanced")} />
        ) : (
          <div className="space-y-3">
            <Toggle checked={proofing.value.proof_required} onChange={(v) => set("proofing_settings", { mode: "fields", value: { ...proofing.value, proof_required: v } })} label="Proof required" description="A person approves a proof before the job goes to production." />
            <Toggle checked={proofing.value.allow_auto_proof} onChange={(v) => set("proofing_settings", { mode: "fields", value: { ...proofing.value, allow_auto_proof: v } })} label="Allow automatic proofs" description="Designer-made orders can skip the manual proof." />
          </div>
        )}
      </Section>
    </div>
  );
}
