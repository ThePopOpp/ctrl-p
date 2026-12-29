"use client";

import { useId } from "react";

import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

import { CharCount, Field, NumberInput, Section, Select, TextInput } from "./fields";
import type { TabProps } from "./types";

const TAX = [
  { value: "taxable", label: "Taxable" },
  { value: "shipping", label: "Shipping only" },
  { value: "none", label: "Not taxable" },
];

export function SeoTab({ form, set }: TabProps) {
  const ids = { title: useId(), desc: useId() };
  const title = form.seo_title || form.name || "Product name";
  const description = form.seo_description || form.short_description || "Add a short description so search engines have something to show.";
  const taxOptions = TAX.some((t) => t.value === form.tax_status) ? TAX : [...TAX, { value: form.tax_status, label: form.tax_status }];

  return (
    <div className="space-y-4">
      <Section title="Search" description="Blank fields fall back to the product name and short description.">
        <Field label="Search title" htmlFor={ids.title} hint={<span className="flex justify-between"><span>About 50–60 characters.</span><CharCount value={form.seo_title} ideal={60} max={70} /></span>}>
          <Input id={ids.title} value={form.seo_title} placeholder={form.name} onChange={(e) => set("seo_title", e.target.value)} />
        </Field>
        <Field label="Search description" htmlFor={ids.desc} hint={<span className="flex justify-between"><span>About 120–155 characters.</span><CharCount value={form.seo_description} ideal={155} max={170} /></span>}>
          <Textarea id={ids.desc} rows={3} value={form.seo_description} placeholder={form.short_description} onChange={(e) => set("seo_description", e.target.value)} />
        </Field>
        <div className="rounded-lg border bg-background p-3" aria-label="Search result preview">
          <div className="text-[11px] text-muted-foreground">controlp.io › shop › {form.slug || "product"}</div>
          <div className="truncate text-base text-blue-700 dark:text-blue-400">{title.length > 60 ? `${title.slice(0, 60)}…` : title}</div>
          <div className="line-clamp-2 text-xs text-muted-foreground">{description.length > 160 ? `${description.slice(0, 160)}…` : description}</div>
        </div>
      </Section>

      <Section title="Shipping" description="Packed weight and size, for shipping quotes.">
        <div className="grid gap-4 sm:grid-cols-4">
          <NumberInput label="Weight" suffix="lb" value={form.weight_lbs} onChange={(v) => set("weight_lbs", v)} />
          <NumberInput label="Length" suffix="in" value={form.dimension_length_in} onChange={(v) => set("dimension_length_in", v)} />
          <NumberInput label="Width" suffix="in" value={form.dimension_width_in} onChange={(v) => set("dimension_width_in", v)} />
          <NumberInput label="Height" suffix="in" value={form.dimension_height_in} onChange={(v) => set("dimension_height_in", v)} />
        </div>
        <TextInput label="Shipping class" value={form.shipping_class} onChange={(v) => set("shipping_class", v)} placeholder="e.g. oversize" />
      </Section>

      <Section title="Tax">
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label="Tax status" value={form.tax_status} onChange={(v) => set("tax_status", v)} options={taxOptions} />
          <TextInput label="Tax class" value={form.tax_class} onChange={(v) => set("tax_class", v)} placeholder="Standard" />
        </div>
      </Section>
    </div>
  );
}
