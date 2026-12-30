"use client";

import { Section, StructuredRows } from "./fields";
import { GarmentColorsSection } from "./garment-colors-section";
import { blankOption, rawToOptionRows, type OptionField, type OptionRow } from "./model";
import type { TabProps } from "./types";

export const OPTION_META: Record<OptionField, { title: string; description: string; item: string; placeholder: string }> = {
  sizes: { title: "Sizes", description: "The sizes customers can pick.", item: "Size", placeholder: "e.g. 3 × 6 ft" },
  materials: { title: "Materials", description: "Stocks, substrates or fabrics.", item: "Material", placeholder: "e.g. 13oz vinyl" },
  print_options: { title: "Print options", description: "Sides, color, ink.", item: "Print option", placeholder: "e.g. Double-sided" },
  finishing_options: { title: "Finishing", description: "Grommets, hems, lamination, cutting.", item: "Finish", placeholder: "e.g. Grommets every 2 ft" },
  turnaround_times: { title: "Turnaround", description: "Production speeds offered.", item: "Turnaround", placeholder: "e.g. Rush (1–2 days)" },
  shipping_options: { title: "Shipping", description: "Pickup and delivery choices.", item: "Shipping option", placeholder: "e.g. Local pickup" },
};

export function OptionsTab({ form, update, openTab }: TabProps) {
  const setField = (field: OptionField, value: (typeof form.options)[OptionField]) => update((f) => ({ ...f, options: { ...f.options, [field]: value } }));
  // Apparel (or any product that already has colors) gets the garment color list.
  const showColors = form.category.trim() === "custom-merch" || /garment_colors/.test(form.advanced.attributes);
  return (
    <div className="space-y-4">
      {showColors && <GarmentColorsSection form={form} update={update} openTab={openTab} />}
      <p className="text-xs text-muted-foreground">
        Each choice has a label customers see, plus an optional code, a price change and a note. Leave the price blank when the choice doesn&apos;t change the price.
      </p>
      {(Object.keys(OPTION_META) as OptionField[]).map((field) => {
        const meta = OPTION_META[field];
        const value = form.options[field];
        return (
          <Section key={field} title={meta.title} description={meta.description}>
            <StructuredRows<OptionRow>
              field={value}
              onChange={(next) => setField(field, next)}
              onOpenAdvanced={() => openTab("advanced")}
              onConvert={value.mode === "raw" ? () => setField(field, { mode: "rows", rows: rawToOptionRows(value.raw) }) : undefined}
              columns={[
                { key: "label", label: "Label", placeholder: meta.placeholder, className: "sm:col-span-4" },
                { key: "value", label: "Code", placeholder: "optional", className: "sm:col-span-2" },
                { key: "price_delta", label: "Price +/−", kind: "number", prefix: "$", placeholder: "0.00", className: "sm:col-span-2" },
                { key: "note", label: "Note", placeholder: "optional", className: "sm:col-span-4" },
              ]}
              blank={blankOption}
              addLabel={`Add ${meta.item.toLowerCase()}`}
              empty={`No ${meta.title.toLowerCase()} yet.`}
              itemName={meta.item}
            />
          </Section>
        );
      })}
    </div>
  );
}
