"use client";

import { useId, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { PRODUCT_STATUSES } from "@/lib/products/admin-types";
import { cn } from "@/lib/utils";

import { ChipsInput, Field, Section, Select, TextInput, Toggle } from "./fields";
import { slugify } from "./model";
import type { TabProps } from "./types";

const STOCK = [
  { value: "in_stock", label: "In stock" },
  { value: "made_to_order", label: "Made to order" },
  { value: "backorder", label: "On backorder" },
  { value: "out_of_stock", label: "Out of stock" },
];

const STATUS_LABEL: Record<string, string> = { draft: "Draft — hidden from the shop", active: "Active — live in the shop", archived: "Archived — hidden, kept for records" };

export function OverviewTab({ form, set, update, categories, productTypes }: TabProps & { categories: { value: string; label: string }[]; productTypes: string[] }) {
  const ids = { name: useId(), slug: useId(), category: useId(), type: useId(), desc: useId() };
  const [preview, setPreview] = useState(false);
  const stockOptions = STOCK.some((s) => s.value === form.stock_status) ? STOCK : [...STOCK, { value: form.stock_status, label: form.stock_status }];

  return (
    <div className="space-y-4">
      <Section title="Basics">
        <Field label="Product name" htmlFor={ids.name}>
          <Input
            id={ids.name}
            value={form.name}
            placeholder="e.g. 13oz Vinyl Banner"
            className="h-10 text-base font-medium"
            onChange={(e) => {
              const name = e.target.value;
              update((f) => ({ ...f, name, slug: f.slugTouched ? f.slug : slugify(name) }));
            }}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextInput label="SKU" value={form.sku} onChange={(v) => set("sku", v)} placeholder={form.name ? slugify(form.name) : "e.g. bn-13oz"} hint="Unique. Used for storage folders and orders." />
          <Field label="Web address" htmlFor={ids.slug} hint={form.slugTouched ? "Changing it breaks links people already shared." : "Follows the name until you edit it."}>
            <div className="flex items-center gap-1">
              <span className="shrink-0 text-xs text-muted-foreground">/shop/</span>
              <Input id={ids.slug} value={form.slug} onChange={(e) => update((f) => ({ ...f, slug: e.target.value.toLowerCase().replace(/\s+/g, "-"), slugTouched: true }))} />
            </div>
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Select label="Status" value={form.status} onChange={(v) => set("status", v as typeof form.status)} options={PRODUCT_STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] }))} />
          <Field label="Category" htmlFor={ids.category} hint="Pick one or type a new one.">
            <Input id={ids.category} list={`${ids.category}-list`} value={form.category} placeholder="e.g. banners" onChange={(e) => set("category", e.target.value)} />
            <datalist id={`${ids.category}-list`}>
              {categories.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </datalist>
          </Field>
          <Field label="Product type" htmlFor={ids.type}>
            <Input id={ids.type} list={`${ids.type}-list`} value={form.product_type} placeholder="e.g. banner" onChange={(e) => set("product_type", e.target.value)} />
            <datalist id={`${ids.type}-list`}>
              {productTypes.map((t) => <option key={t} value={t} />)}
            </datalist>
          </Field>
        </div>
        <ChipsInput label="Tags" value={form.tags} onChange={(v) => set("tags", v)} placeholder="Type a tag and press Enter" hint="Search terms customers might use." />
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label="Stock" value={form.stock_status} onChange={(v) => set("stock_status", v)} options={stockOptions} />
          <div className="rounded-lg border p-3">
            <Toggle checked={form.featured} onChange={(v) => set("featured", v)} label="Featured" description="Shown first in the shop and on the home page." />
          </div>
        </div>
      </Section>

      <Section title="Copy" description="What customers read on the product page.">
        <TextInput label="Tagline" value={form.tagline} onChange={(v) => set("tagline", v)} placeholder="One short line under the name" maxLength={200} />
        <Field label="Short description" hint="One or two sentences for cards and search results.">
          <Textarea rows={2} value={form.short_description} onChange={(e) => set("short_description", e.target.value)} />
        </Field>
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label htmlFor={ids.desc} className="text-xs font-medium text-muted-foreground">Description</label>
            <div className="flex gap-1" role="group" aria-label="Description view">
              {(["Write", "Preview"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={(mode === "Preview") === preview}
                  onClick={() => setPreview(mode === "Preview")}
                  className={cn("h-7 rounded-md px-2.5 text-xs font-medium", (mode === "Preview") === preview ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground")}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>
          {preview ? (
            <div className="min-h-[200px] rounded-md border bg-background p-3 text-sm leading-relaxed [&_a]:underline [&_h1]:mb-2 [&_h1]:text-lg [&_h1]:font-semibold [&_h2]:mb-1.5 [&_h2]:mt-3 [&_h2]:text-base [&_h2]:font-semibold [&_h3]:mt-2 [&_h3]:font-semibold [&_li]:my-0.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-2 [&_strong]:font-semibold [&_ul]:list-disc [&_ul]:pl-5">
              {form.description.trim() ? <ReactMarkdown remarkPlugins={[remarkGfm]}>{form.description}</ReactMarkdown> : <p className="text-muted-foreground">Nothing to preview yet.</p>}
            </div>
          ) : (
            <Textarea id={ids.desc} rows={10} value={form.description} onChange={(e) => set("description", e.target.value)} placeholder="Markdown: **bold**, - lists, ## headings" className="font-mono text-[13px]" />
          )}
          <p className="mt-1 text-[11px] text-muted-foreground">Markdown supported.</p>
        </div>
      </Section>
    </div>
  );
}
