"use client";

import { ChipsInput, NumberInput, RawNotice, Section, StringList, StructuredRows, TextInput } from "./fields";
import { blankFaq, blankFeature, blankFile, blankSpec, blankText, type FaqRow, type FeatureRow, type FileRequirements, type FileRow, type SpecRow, type TextRow } from "./model";
import type { TabProps } from "./types";

export function ContentTab({ form, set, openTab }: TabProps) {
  const fur = form.file_upload_requirements;
  const setFur = (patch: Partial<FileRequirements>) => fur.mode === "fields" && set("file_upload_requirements", { mode: "fields", value: { ...fur.value, ...patch } });
  const advanced = () => openTab("advanced");

  return (
    <div className="space-y-4">
      <Section title="Features" description="3–6 customer benefits, shown as highlights.">
        <StructuredRows<FeatureRow>
          field={form.features}
          onChange={(v) => set("features", v)}
          onOpenAdvanced={advanced}
          columns={[
            { key: "title", label: "Title", placeholder: "e.g. Weatherproof", className: "sm:col-span-4" },
            { key: "description", label: "Description", placeholder: "One sentence", className: "sm:col-span-8" },
          ]}
          blank={blankFeature}
          addLabel="Add feature"
          empty="No features yet."
          itemName="Feature"
        />
      </Section>

      <Section title="Specifications" description="Label and value pairs for the specs table.">
        <StructuredRows<SpecRow>
          field={form.specifications}
          onChange={(v) => set("specifications", v)}
          onOpenAdvanced={advanced}
          columns={[
            { key: "label", label: "Label", placeholder: "e.g. Material", className: "sm:col-span-4" },
            { key: "value", label: "Value", placeholder: "e.g. 13oz scrim vinyl", className: "sm:col-span-8" },
          ]}
          blank={blankSpec}
          addLabel="Add specification"
          empty="No specifications yet."
          itemName="Specification"
        />
      </Section>

      <Section title="FAQs" description="Drag to change the order they appear in.">
        <StructuredRows<FaqRow>
          field={form.faqs}
          onChange={(v) => set("faqs", v)}
          onOpenAdvanced={advanced}
          columns={[
            { key: "question", label: "Question", className: "sm:col-span-12" },
            { key: "answer", label: "Answer", kind: "textarea", className: "sm:col-span-12" },
          ]}
          blank={blankFaq}
          addLabel="Add FAQ"
          empty="No FAQs yet."
          itemName="FAQ"
        />
      </Section>

      <Section title="Tips" description="Practical ordering and artwork tips.">
        <StructuredRows<TextRow>
          field={form.tips}
          onChange={(v) => set("tips", v)}
          onOpenAdvanced={advanced}
          columns={[{ key: "text", label: "Tip", placeholder: "e.g. Keep text 1 in from the edges", className: "sm:col-span-12" }]}
          blank={blankText}
          addLabel="Add tip"
          empty="No tips yet."
          itemName="Tip"
        />
      </Section>

      <Section title="File upload requirements" description="What customers' artwork files need.">
        {fur.mode === "raw" ? (
          <RawNotice onOpenAdvanced={advanced} />
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <NumberInput label="Minimum resolution" suffix="DPI" value={fur.value.min_dpi} onChange={(v) => setFur({ min_dpi: v })} placeholder="150" />
              <TextInput label="Color mode" value={fur.value.color_mode} onChange={(v) => setFur({ color_mode: v })} placeholder="e.g. cmyk" />
            </div>
            <ChipsInput label="Accepted formats" value={fur.value.formats} onChange={(v) => setFur({ formats: v.map((f) => f.toLowerCase().replace(/^\./, "")) })} placeholder="pdf, ai, png…" suggestions={["pdf", "ai", "eps", "psd", "png", "jpg", "tif", "svg"]} />
            <div>
              <span className="mb-1.5 block text-xs font-medium text-muted-foreground">Other requirements</span>
              <StringList items={fur.value.notes} onChange={(notes) => setFur({ notes })} placeholder="e.g. Outline all fonts" addLabel="Add requirement" itemName="Requirement" />
            </div>
          </>
        )}
      </Section>

      <Section title="Template files" description="Downloadable templates (links to PDFs, AI files…).">
        <StructuredRows<FileRow>
          field={form.template_files}
          onChange={(v) => set("template_files", v)}
          onOpenAdvanced={advanced}
          columns={[
            { key: "url", label: "URL", placeholder: "https://…/template.pdf", className: "sm:col-span-8" },
            { key: "label", label: "Label", placeholder: "optional", className: "sm:col-span-4" },
          ]}
          blank={blankFile}
          addLabel="Add template"
          empty="No templates yet."
          itemName="Template"
        />
      </Section>
    </div>
  );
}
