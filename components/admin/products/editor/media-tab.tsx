"use client";

import { useRef, useState, type ReactNode } from "react";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, ImagePlus, Link as LinkIcon, Loader2, Sparkles, Star, Trash2, Upload } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

import { uploadProductImage } from "./api";
import { RawNotice, Section, TextInput } from "./fields";
import { galleryItem, type GalleryItem } from "./model";
import { ShowcaseCard } from "./showcase-card";
import type { TabProps } from "./types";

function useUploader(sku: string) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (files: File[], onUrl: (urls: string[]) => void) => {
    if (!files.length) return;
    setBusy(true);
    setError("");
    const urls: string[] = [];
    try {
      for (const file of files) urls.push(await uploadProductImage(file, sku));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      if (urls.length) onUrl(urls);
      setBusy(false);
    }
  };
  return { busy, error, run };
}

function UrlAdder({ onAdd, placeholder = "Or paste an image URL" }: { onAdd: (url: string) => void; placeholder?: string }) {
  const [url, setUrl] = useState("");
  const add = () => {
    const value = url.trim();
    if (!/^https?:\/\//i.test(value)) return;
    onAdd(value);
    setUrl("");
  };
  return (
    <div className="flex gap-2">
      <div className="relative flex-1">
        <LinkIcon className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input value={url} aria-label={placeholder} placeholder={placeholder} className="pl-8 text-xs" onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), add())} />
      </div>
      <Button type="button" variant="outline" size="sm" onClick={add} disabled={!/^https?:\/\//i.test(url.trim())}>Add</Button>
    </div>
  );
}

/** One image: drop or click to upload, replace, remove, or paste a URL. */
export function ImageField({ label, value, onChange, sku, hint, emptyText = "Drop an image or click to upload", aspect = "aspect-[4/3]", extra }: {
  label: string;
  value: string;
  onChange: (url: string) => void;
  sku: string;
  hint?: ReactNode;
  emptyText?: string;
  aspect?: string;
  extra?: ReactNode;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const { busy, error, run } = useUploader(sku);
  const [over, setOver] = useState(false);
  const upload = (files: File[]) => run(files.slice(0, 1), (urls) => onChange(urls[0]));

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
        {extra}
      </div>
      <div
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); void upload(Array.from(e.dataTransfer.files)); }}
        className={cn("group relative overflow-hidden rounded-lg border bg-secondary/30", aspect, over && "ring-2 ring-primary")}
      >
        {value ? (
          <>
            <img src={value} alt={`${label} preview`} className="h-full w-full object-contain" />
            <div className="absolute inset-x-0 bottom-0 flex justify-end gap-1.5 bg-gradient-to-t from-black/60 to-transparent p-2 opacity-100 transition-opacity sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
              <Button type="button" size="xs" variant="secondary" onClick={() => fileRef.current?.click()} disabled={busy}>
                <Upload className="h-3 w-3" /> Replace
              </Button>
              <Button type="button" size="xs" variant="destructive" onClick={() => onChange("")}>
                <Trash2 className="h-3 w-3" /> Remove
              </Button>
            </div>
          </>
        ) : (
          <button type="button" onClick={() => fileRef.current?.click()} disabled={busy} className="flex h-full w-full flex-col items-center justify-center gap-2 border-2 border-dashed border-transparent p-4 text-muted-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring">
            {busy ? <Loader2 className="h-6 w-6 animate-spin" /> : <Upload className="h-6 w-6" />}
            <span className="text-xs font-medium">{busy ? "Uploading…" : emptyText}</span>
            <span className="text-[11px]">JPG, PNG, WebP · up to 10 MB</span>
          </button>
        )}
        {busy && value && <div className="absolute inset-0 grid place-items-center bg-background/60"><Loader2 className="h-6 w-6 animate-spin" /></div>}
      </div>
      <input ref={fileRef} type="file" accept="image/*" className="hidden" aria-hidden tabIndex={-1} onChange={(e) => { const files = Array.from(e.target.files ?? []); e.target.value = ""; void upload(files); }} />
      <UrlAdder onAdd={onChange} placeholder={value ? "Replace with an image URL" : "Or paste an image URL"} />
      {error ? <p className="text-xs text-destructive" role="alert">{error}</p> : hint ? <p className="text-[11px] text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function Tile({ item, index, featured, onFeature, onRemove }: { item: GalleryItem; index: number; featured: boolean; onFeature: () => void; onRemove: () => void }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: item.id });
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={cn("group relative aspect-square overflow-hidden rounded-lg border bg-secondary/30", isDragging && "z-10 shadow-lg", featured && "ring-2 ring-primary")}>
      <img src={item.url} alt={`Gallery image ${index + 1}`} className="h-full w-full object-cover" />
      <button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners} aria-label={`Reorder image ${index + 1}`} className="absolute left-1 top-1 grid h-6 w-6 cursor-grab place-items-center rounded bg-black/50 text-white">
        <GripVertical className="h-3.5 w-3.5" />
      </button>
      {featured && <span className="absolute bottom-1 left-1 rounded bg-primary px-1.5 py-0.5 text-[9px] font-semibold uppercase text-primary-foreground">Featured</span>}
      <div className="absolute right-1 top-1 flex gap-1 opacity-100 transition-opacity sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
        {!featured && (
          <button type="button" onClick={onFeature} aria-label={`Use image ${index + 1} as the featured image`} title="Set as featured" className="grid h-6 w-6 place-items-center rounded bg-black/50 text-white hover:bg-black/70">
            <Star className="h-3.5 w-3.5" />
          </button>
        )}
        <button type="button" onClick={onRemove} aria-label={`Remove image ${index + 1}`} title="Remove" className="grid h-6 w-6 place-items-center rounded bg-red-600/80 text-white hover:bg-red-600">
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </li>
  );
}

function Gallery({ items, onChange, featuredUrl, onFeature, sku }: { items: GalleryItem[]; onChange: (items: GalleryItem[]) => void; featuredUrl: string; onFeature: (url: string) => void; sku: string }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const { busy, error, run } = useUploader(sku);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const add = (urls: string[]) => onChange([...items, ...urls.filter((u) => !items.some((i) => i.url === u)).map(galleryItem)]);
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    const from = items.findIndex((i) => i.id === e.active.id);
    const to = items.findIndex((i) => i.id === e.over?.id);
    if (from >= 0 && to >= 0) onChange(arrayMove(items, from, to));
  };

  return (
    <div className="space-y-2" onDragOver={(e) => e.dataTransfer.types.includes("Files") && e.preventDefault()} onDrop={(e) => { if (!e.dataTransfer.files.length) return; e.preventDefault(); void run(Array.from(e.dataTransfer.files), add); }}>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={items.map((i) => i.id)} strategy={rectSortingStrategy}>
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-5" aria-label="Gallery images">
            {items.map((item, index) => (
              <Tile key={item.id} item={item} index={index} featured={item.url === featuredUrl} onFeature={() => onFeature(item.url)} onRemove={() => onChange(items.filter((i) => i.id !== item.id))} />
            ))}
            <li>
              <button type="button" onClick={() => fileRef.current?.click()} disabled={busy} className="flex aspect-square w-full flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed text-muted-foreground transition-colors hover:border-primary hover:text-primary disabled:opacity-60">
                {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImagePlus className="h-5 w-5" />}
                <span className="text-[11px]">{busy ? "Uploading…" : "Add images"}</span>
              </button>
            </li>
          </ul>
        </SortableContext>
      </DndContext>
      <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" aria-hidden tabIndex={-1} onChange={(e) => { const files = Array.from(e.target.files ?? []); e.target.value = ""; void run(files, add); }} />
      <UrlAdder onAdd={(url) => add([url])} />
      {error && <p className="text-xs text-destructive" role="alert">{error}</p>}
      <p className="text-[11px] text-muted-foreground">Drag to reorder. Drop files anywhere here to upload several at once.</p>
    </div>
  );
}

export function MediaTab({ form, set, openTab, onGenerate, canGenerate, productId }: TabProps & { onGenerate: () => void; canGenerate: boolean; productId: string | null }) {
  const sku = form.sku || form.slug || "product";
  const gallery = form.gallery;
  return (
    <div className="space-y-4">
      <Section
        title="Featured image"
        description="The main photo on the shop card and product page."
        action={
          <Button type="button" size="sm" variant="outline" onClick={onGenerate} disabled={!canGenerate} title={canGenerate ? "Generate a product photo with AI" : "Save the product first"}>
            <Sparkles className="h-3.5 w-3.5" /> Generate product photo
          </Button>
        }
      >
        <div className="max-w-xl">
          <ImageField label="Featured image" value={form.image_url} onChange={(url) => set("image_url", url)} sku={sku} />
        </div>
      </Section>

      <ShowcaseCard productId={productId} productName={form.name} category={form.category} onGenerate={onGenerate} />

      <Section title="Gallery" description="More photos, shown under the featured image.">
        {gallery.mode === "raw" ? (
          <RawNotice onOpenAdvanced={() => openTab("advanced")} />
        ) : (
          <Gallery items={gallery.rows} onChange={(rows) => set("gallery", { ...gallery, rows })} featuredUrl={form.image_url} onFeature={(url) => set("image_url", url)} sku={sku} />
        )}
      </Section>

      <Section title="Mockup base photo" description="A clean photo of the blank product. The AI mockup generator places customers' designs on it.">
        <div className="max-w-md">
          <ImageField label="Mockup base image" value={form.mockup_base_image_url} onChange={(url) => set("mockup_base_image_url", url)} sku={sku} hint="Plain background, product square to the camera, no artwork on it." />
        </div>
      </Section>

      <Section title="Video">
        <TextInput label="Video URL" value={form.video_url} onChange={(v) => set("video_url", v)} placeholder="https://youtube.com/…" type="url" />
      </Section>
    </div>
  );
}
