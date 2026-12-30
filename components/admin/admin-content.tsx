"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AlignLeft, Archive, ArrowRight, Bot, Edit2, GripVertical, Image, LayoutList, List, Minus, Plus, Send, Trash2, Type, Video, X, Zap } from "lucide-react";

import { getCurrentAdminProfile } from "@/lib/admin/admin-api";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import type { AdminUser, ContentItem, ContentStatus, ContentType, GalleryItem } from "@/lib/admin/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { AdminShell } from "@/components/admin/shell/admin-shell";
import { StatCards } from "@/components/admin/shell/stat-cards";
import { CONTENT_TYPE_META, ContentCollection } from "@/components/admin/content/content-collection";
import { runEach } from "@/components/admin/content/collection-utils";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

// ─── Types ─────────────────────────────────────────────────────────────────────

type BlockType = "p" | "h1" | "h2" | "h3" | "img" | "video" | "quote" | "list" | "hr";
type ContentBlock = { id: string; type: BlockType; content: string; alt?: string; caption?: string };


// ─── Constants ─────────────────────────────────────────────────────────────────

const TYPE_META = CONTENT_TYPE_META;

const STATUS_META: Record<ContentStatus, { label: string; color: string }> = {
  draft:     { label: "Draft",     color: "bg-muted text-muted-foreground" },
  scheduled: { label: "Scheduled", color: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
  published: { label: "Published", color: "bg-green-500/15 text-green-700 dark:text-green-300" },
  archived:  { label: "Archived",  color: "bg-muted/60 text-muted-foreground" },
};

const SOCIAL_CHAR_LIMIT: Partial<Record<ContentType, number>> = {
  social_facebook: 500,
  social_linkedin: 700,
  social_instagram: 2200,
  social_pinterest: 500,
};

const CONVERT_OPTIONS: ContentType[] = [
  "email_template", "social_facebook", "social_linkedin", "social_instagram", "social_pinterest",
];

const BLOCK_TYPES: { type: BlockType; label: string; icon: React.ElementType }[] = [
  { type: "p",     label: "Paragraph",   icon: AlignLeft },
  { type: "h1",    label: "Heading 1",   icon: Type },
  { type: "h2",    label: "Heading 2",   icon: Type },
  { type: "h3",    label: "Heading 3",   icon: Type },
  { type: "img",   label: "Image",       icon: Image },
  { type: "video", label: "Video Embed", icon: Video },
  { type: "quote", label: "Quote",       icon: List },
  { type: "list",  label: "Bullet List", icon: LayoutList },
  { type: "hr",    label: "Divider",     icon: Minus },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function uid() { return Math.random().toString(36).slice(2); }

function slugify(s: string) {
  return s.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

function csvToArray(s: string) {
  return s.split(",").map((x) => x.trim()).filter(Boolean);
}

function blocksToHtml(blocks: ContentBlock[]) {
  return blocks.map((b) => {
    switch (b.type) {
      case "h1": return `<h1>${b.content}</h1>`;
      case "h2": return `<h2>${b.content}</h2>`;
      case "h3": return `<h3>${b.content}</h3>`;
      case "img": return `<figure><img src="${b.content}" alt="${b.alt || ""}" />${b.caption ? `<figcaption>${b.caption}</figcaption>` : ""}</figure>`;
      case "video": return `<div class="video-embed"><iframe src="${b.content}" frameborder="0" allowfullscreen></iframe>${b.caption ? `<p>${b.caption}</p>` : ""}</div>`;
      case "quote": return `<blockquote>${b.content}</blockquote>`;
      case "list": return `<ul>${b.content.split("\n").filter(Boolean).map((i) => `<li>${i}</li>`).join("")}</ul>`;
      case "hr": return `<hr />`;
      default: return `<p>${b.content}</p>`;
    }
  }).join("\n");
}

function htmlToBlocks(html: string): ContentBlock[] {
  if (!html.trim()) return [{ id: uid(), type: "p", content: "" }];
  if (typeof window === "undefined") return [{ id: uid(), type: "p", content: html }];
  const doc = new DOMParser().parseFromString(html, "text/html");
  const blocks: ContentBlock[] = [];
  doc.body.childNodes.forEach((node) => {
    const el = node as Element;
    const tag = el.tagName?.toLowerCase();
    const id = uid();
    if (tag === "h1") blocks.push({ id, type: "h1", content: el.textContent || "" });
    else if (tag === "h2") blocks.push({ id, type: "h2", content: el.textContent || "" });
    else if (tag === "h3") blocks.push({ id, type: "h3", content: el.textContent || "" });
    else if (tag === "blockquote") blocks.push({ id, type: "quote", content: el.textContent || "" });
    else if (tag === "hr") blocks.push({ id, type: "hr", content: "" });
    else if (tag === "figure") {
      const img = el.querySelector("img");
      const cap = el.querySelector("figcaption");
      if (img) blocks.push({ id, type: "img", content: img.getAttribute("src") || "", alt: img.getAttribute("alt") || "", caption: cap?.textContent || "" });
    } else if (tag === "ul" || tag === "ol") {
      const items = Array.from(el.querySelectorAll("li")).map((li) => li.textContent || "");
      blocks.push({ id, type: "list", content: items.join("\n") });
    } else if (el.textContent?.trim()) {
      blocks.push({ id, type: "p", content: el.textContent.trim() });
    }
  });
  return blocks.length ? blocks : [{ id: uid(), type: "p", content: "" }];
}

async function apiCall(method: string, body: Record<string, unknown>) {
  const db = getSupabaseBrowserClient();
  const token = (await db?.auth.getSession())?.data.session?.access_token;
  const res = await fetch("/api/admin/content", {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({})) as Record<string, unknown>;
  if (!res.ok) throw new Error(String(json.error || "Request failed"));
  return json;
}

async function fetchItems(type = "all", status = "all"): Promise<ContentItem[]> {
  const db = getSupabaseBrowserClient();
  const token = (await db?.auth.getSession())?.data.session?.access_token;
  const params = new URLSearchParams();
  if (type !== "all") params.set("type", type);
  if (status !== "all") params.set("status", status);
  const res = await fetch(`/api/admin/content?${params}`, {
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}) },
  });
  const json = await res.json().catch(() => ({ items: [] })) as { items?: ContentItem[]; error?: string };
  if (!res.ok) throw new Error(json.error ?? "Couldn't load content.");
  return (json.items ?? []) as ContentItem[];
}

// ─── Block Editor ──────────────────────────────────────────────────────────────

function BlockEditor({ blocks, onChange }: { blocks: ContentBlock[]; onChange: (b: ContentBlock[]) => void }) {
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [dropIdx, setDropIdx] = useState<number | null>(null);
  const [addOpen, setAddOpen] = useState(false);

  function update(id: string, patch: Partial<ContentBlock>) {
    onChange(blocks.map((b) => b.id === id ? { ...b, ...patch } : b));
  }
  function remove(id: string) { onChange(blocks.filter((b) => b.id !== id)); }
  function addBlock(type: BlockType) {
    onChange([...blocks, { id: uid(), type, content: "" }]);
    setAddOpen(false);
  }
  function drop(toIdx: number) {
    if (dragIdx === null || dragIdx === toIdx) return;
    const next = [...blocks];
    const [moved] = next.splice(dragIdx, 1);
    next.splice(toIdx, 0, moved);
    onChange(next);
    setDragIdx(null);
    setDropIdx(null);
  }

  return (
    <div className="space-y-2">
      {blocks.map((block, i) => (
        <div
          key={block.id}
          draggable
          onDragStart={() => setDragIdx(i)}
          onDragOver={(e) => { e.preventDefault(); setDropIdx(i); }}
          onDragEnd={() => { setDragIdx(null); setDropIdx(null); }}
          onDrop={() => drop(i)}
          className={cn(
            "group flex gap-2 rounded-lg border bg-card/50 p-2 transition-all",
            dropIdx === i && dragIdx !== i && "border-primary/60 bg-primary/5",
          )}
        >
          <div className="flex flex-col gap-1 pt-1">
            <button type="button" className="cursor-grab text-muted-foreground opacity-0 group-hover:opacity-100 active:cursor-grabbing">
              <GripVertical className="h-4 w-4" />
            </button>
          </div>
          <div className="flex-1 space-y-1.5">
            {block.type === "hr" ? (
              <div className="my-2 border-t border-border" />
            ) : block.type === "img" ? (
              <div className="space-y-1.5">
                <Input placeholder="Image URL" value={block.content} onChange={(e) => update(block.id, { content: e.target.value })} className="text-sm" />
                <div className="flex gap-2">
                  <Input placeholder="Alt text" value={block.alt || ""} onChange={(e) => update(block.id, { alt: e.target.value })} className="text-xs" />
                  <Input placeholder="Caption (optional)" value={block.caption || ""} onChange={(e) => update(block.id, { caption: e.target.value })} className="text-xs" />
                </div>
                {block.content && <img src={block.content} alt={block.alt} className="mt-1 max-h-[120px] rounded object-cover" />}
              </div>
            ) : block.type === "video" ? (
              <div className="space-y-1.5">
                <Input placeholder="Video embed URL (YouTube, Vimeo, etc.)" value={block.content} onChange={(e) => update(block.id, { content: e.target.value })} className="text-sm" />
                <Input placeholder="Caption (optional)" value={block.caption || ""} onChange={(e) => update(block.id, { caption: e.target.value })} className="text-xs" />
              </div>
            ) : block.type === "list" ? (
              <Textarea
                placeholder="One item per line"
                value={block.content}
                onChange={(e) => update(block.id, { content: e.target.value })}
                className={cn("min-h-[80px] resize-none text-sm")}
              />
            ) : (
              <Textarea
                placeholder={block.type === "quote" ? "Quote text…" : block.type === "h1" ? "Heading 1…" : block.type === "h2" ? "Heading 2…" : block.type === "h3" ? "Heading 3…" : "Paragraph text…"}
                value={block.content}
                onChange={(e) => update(block.id, { content: e.target.value })}
                className={cn(
                  "min-h-[52px] resize-none border-0 bg-transparent p-0 shadow-none focus-visible:ring-0",
                  block.type === "h1" && "text-2xl font-bold",
                  block.type === "h2" && "text-xl font-semibold",
                  block.type === "h3" && "text-lg font-medium",
                  block.type === "quote" && "border-l-2 border-primary/40 pl-3 italic",
                )}
              />
            )}
          </div>
          <div className="flex flex-col gap-1 pt-1">
            <span className="text-[10px] text-muted-foreground opacity-0 group-hover:opacity-100">{block.type}</span>
            <button type="button" onClick={() => remove(block.id)} className="rounded p-0.5 text-muted-foreground opacity-0 hover:text-red-500 group-hover:opacity-100">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      ))}

      {/* Add block */}
      <div className="relative">
        <Button type="button" variant="outline" size="sm" className="h-7 gap-1.5 text-xs" onClick={() => setAddOpen(!addOpen)}>
          <Plus className="h-3.5 w-3.5" /> Add block
        </Button>
        {addOpen && (
          <div className="absolute left-0 top-8 z-10 w-52 rounded-lg border bg-card shadow-lg">
            {BLOCK_TYPES.map(({ type, label, icon: Icon }) => (
              <button key={type} type="button" onClick={() => addBlock(type)} className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] hover:bg-accent">
                <Icon className="h-3.5 w-3.5 text-muted-foreground" /> {label}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Type Badge ────────────────────────────────────────────────────────────────

function TypeBadge({ type }: { type: ContentType }) {
  const { label, color, icon: Icon } = TYPE_META[type];
  return <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium", color)}><Icon className="h-3 w-3" />{label}</span>;
}


// ─── Main Component ────────────────────────────────────────────────────────────

const EMPTY_FORM = {
  content_type: "blog_post" as ContentType,
  title: "", slug: "", subject: "", preheader: "", excerpt: "",
  featured_image_url: "", video_url: "", image_url: "",
  hashtags: "", tags: "", categories: "",
  status: "draft" as ContentStatus,
  published_at: "", meta_title: "", meta_description: "", author_id: "", source_id: "",
};

export function AdminContent() {
  const [authState, setAuthState] = useState<"checking" | "allowed" | "denied">("checking");
  const [items, setItems] = useState<ContentItem[]>([]);
  const [staffUsers, setStaffUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Type tiles narrow the list to one content type (click again to clear).
  const [activeType, setActiveType] = useState<"all" | ContentType>("all");
  const [loadError, setLoadError] = useState<string | null>(null);

  // Editor
  const [editorOpen, setEditorOpen] = useState(false);
  const [editItem, setEditItem] = useState<ContentItem | null>(null);
  const [editorTab, setEditorTab] = useState<"visual" | "html">("visual");
  const [blocks, setBlocks] = useState<ContentBlock[]>([]);
  const [htmlContent, setHtmlContent] = useState("");
  const [form, setForm] = useState(EMPTY_FORM);
  const [gallery, setGallery] = useState<GalleryItem[]>([]);

  useEffect(() => {
    async function boot() {
      const profile = await getCurrentAdminProfile();
      if (!profile) { setAuthState("denied"); return; }
      if (profile.role !== "super_admin" && profile.role !== "admin") { setAuthState("denied"); return; }
      setAuthState("allowed");
      await reloadItems();
    }
    boot();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function reloadItems() {
    setLoading(true);
    try {
      setItems(await fetchItems());
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Couldn't load content.");
    } finally {
      setLoading(false);
    }
  }

  const visibleItems = activeType === "all" ? items : items.filter((item) => item.content_type === activeType);

  function openNew(type: ContentType = "blog_post", fromItem?: ContentItem) {
    setEditItem(null);
    const initialContent = fromItem ? fromItem.content : "";
    setBlocks(htmlToBlocks(initialContent));
    setHtmlContent(initialContent);
    setGallery(fromItem?.gallery ?? []);
    setForm({
      ...EMPTY_FORM,
      content_type: type,
      title: fromItem ? `${TYPE_META[type].label}: ${fromItem.title}` : "",
      source_id: fromItem?.id ?? "",
      subject: fromItem?.title ?? "",
      categories: (fromItem?.categories ?? []).join(", "),
      tags: (fromItem?.tags ?? []).join(", "),
    });
    setEditorTab("visual");
    setEditorOpen(true);
  }

  function openEdit(item: ContentItem) {
    setEditItem(item);
    setBlocks(htmlToBlocks(item.content));
    setHtmlContent(item.content);
    setGallery(item.gallery ?? []);
    setForm({
      content_type: item.content_type,
      title: item.title,
      slug: item.slug ?? "",
      subject: item.subject ?? "",
      preheader: item.preheader ?? "",
      excerpt: item.excerpt ?? "",
      featured_image_url: item.featured_image_url ?? "",
      video_url: item.video_url ?? "",
      image_url: item.image_url ?? "",
      hashtags: (item.hashtags ?? []).join(", "),
      tags: (item.tags ?? []).join(", "),
      categories: (item.categories ?? []).join(", "),
      status: item.status,
      published_at: item.published_at ? item.published_at.slice(0, 16) : "",
      meta_title: item.meta_title ?? "",
      meta_description: item.meta_description ?? "",
      author_id: item.author_id ?? "",
      source_id: item.source_id ?? "",
    });
    setEditorTab("visual");
    setEditorOpen(true);
  }

  function switchEditorTab(tab: "visual" | "html") {
    if (tab === "html") setHtmlContent(blocksToHtml(blocks));
    if (tab === "visual") setBlocks(htmlToBlocks(htmlContent));
    setEditorTab(tab);
  }

  async function save(statusOverride?: ContentStatus) {
    setSaving(true);
    const content = editorTab === "html" ? htmlContent : blocksToHtml(blocks);
    const payload = {
      ...form,
      id: editItem?.id,
      content,
      gallery,
      tags: csvToArray(form.tags),
      categories: csvToArray(form.categories),
      hashtags: csvToArray(form.hashtags),
      status: statusOverride ?? form.status,
      published_at: form.published_at || null,
      author_id: form.author_id || null,
      source_id: form.source_id || null,
    };
    try {
      const result = await apiCall(editItem ? "PATCH" : "POST", payload) as { item: ContentItem };
      setItems((prev) => editItem
        ? prev.map((i) => i.id === editItem.id ? result.item : i)
        : [result.item, ...prev]
      );
      setEditorOpen(false);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  async function deleteItem(id: string) {
    if (!confirm("Delete this content item?")) return;
    await apiCall("DELETE", { id });
    setItems((prev) => prev.filter((i) => i.id !== id));
  }

  async function patchStatus(item: ContentItem, status: ContentStatus) {
    const result = await apiCall("PATCH", {
      ...item,
      gallery: item.gallery,
      tags: item.tags,
      categories: item.categories,
      hashtags: item.hashtags,
      status,
    }) as { item: ContentItem };
    setItems((prev) => prev.map((i) => i.id === item.id ? result.item : i));
  }

  async function setStatus(id: string, status: ContentStatus) {
    const item = items.find((i) => i.id === id);
    if (!item) return;
    try {
      await patchStatus(item, status);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Status change failed");
    }
  }

  /** Status change for the list's quick actions and board drags. */
  function setStatuses(rows: ContentItem[], status: ContentStatus) {
    return runEach(rows, (row) => patchStatus(row, status), `Set ${STATUS_META[status].label.toLowerCase()}:`, ["item", "items"], (row) => row.title);
  }

  function removeItems(rows: ContentItem[]) {
    return runEach(rows, async (row) => {
      await apiCall("DELETE", { id: row.id });
      setItems((prev) => prev.filter((i) => i.id !== row.id));
    }, "Deleted", ["item", "items"], (row) => row.title);
  }

  const charLimit = SOCIAL_CHAR_LIMIT[form.content_type];
  const currentContent = editorTab === "html" ? htmlContent : blocksToHtml(blocks);
  const charCount = currentContent.replace(/<[^>]+>/g, "").length;

  function addGalleryItem() { setGallery([...gallery, { url: "", alt: "", caption: "" }]); }
  function removeGalleryItem(i: number) { setGallery(gallery.filter((_, idx) => idx !== i)); }
  function updateGalleryItem(i: number, patch: Partial<GalleryItem>) {
    setGallery(gallery.map((g, idx) => idx === i ? { ...g, ...patch } : g));
  }

  return (
    <AdminShell crumb={["Content"]} bleed actions={<Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs" asChild><Link href="/admin/agent"><Bot className="h-3.5 w-3.5 text-primary" />AI Agent</Link></Button>}>
      {() => (
        <>
          {authState === "checking" && (
            <div className="flex h-[calc(100vh-48px)] items-center justify-center text-sm text-muted-foreground">
              <Zap className="mr-2 h-4 w-4 animate-pulse text-primary" /> Loading…
            </div>
          )}
          {authState === "denied" && (
            <div className="flex h-[calc(100vh-48px)] items-center justify-center p-6">
              <Card className="max-w-md border-red-500/30">
                <CardContent className="p-5">
                  <div className="font-semibold text-red-600">Admin access required</div>
                  <Button className="mt-4" asChild><a href="/admin">Back to dashboard</a></Button>
                </CardContent>
              </Card>
            </div>
          )}
          {authState === "allowed" && (
            <div className="p-5">
              {/* Page header */}
              <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h1 className="text-lg font-semibold">Content</h1>
                  <p className="text-sm text-muted-foreground">Blog posts, email templates, and social media cards.</p>
                </div>
                <Button size="sm" className="h-8 gap-1.5 text-xs" onClick={() => openNew()}>
                  <Plus className="h-3.5 w-3.5" /> New Content
                </Button>
              </div>

              {/* Stats */}
              <StatCards
                pageKey="content"
                gridClassName="grid-cols-2 sm:grid-cols-4 lg:grid-cols-6"
                items={(["all", "blog_post", "email_template", "social_facebook", "social_linkedin", "social_instagram"] as const).map((t) => ({
                  key: t,
                  label: t === "all" ? "All Content" : TYPE_META[t].label,
                  value: t === "all" ? items.length : items.filter((i) => i.content_type === t).length,
                  hint: activeType === t ? "Filtering" : undefined,
                  onClick: () => setActiveType((current) => (current === t ? "all" : t)),
                  className: cn("hover:border-primary/40", activeType === t && "border-primary/60 bg-primary/5"),
                }))}
              />

              <ContentCollection
                items={visibleItems}
                loading={loading}
                error={loadError}
                onRetry={() => void reloadItems()}
                storageKey="admin-content-items"
                urlPrefix="content_"
                noun={["item", "items"]}
                defaultView="cards"
                showType
                onEdit={openEdit}
                setStatus={setStatuses}
                remove={removeItems}
                extraActions={[
                  {
                    label: "Convert",
                    icon: ArrowRight,
                    single: true,
                    options: CONVERT_OPTIONS.map((ct) => ({ value: ct, label: `Convert to ${TYPE_META[ct].label}` })),
                    pick: (rows, value) => openNew(value as ContentType, rows[0]),
                  },
                ]}
                previewActions={(item, close) => (
                  <>
                    <Button variant="ghost" size="sm" className="mr-auto text-red-500 hover:text-red-600" onClick={() => { close(); void deleteItem(item.id); }}><Trash2 className="h-4 w-4" />Delete</Button>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="outline" size="sm"><ArrowRight className="h-4 w-4" />Convert</Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {CONVERT_OPTIONS.map((ct) => {
                          const m = TYPE_META[ct]; const Icon = m.icon;
                          return <DropdownMenuItem key={ct} onSelect={() => { close(); openNew(ct, item); }}><Icon className="mr-2 h-3.5 w-3.5" />{m.label}</DropdownMenuItem>;
                        })}
                      </DropdownMenuContent>
                    </DropdownMenu>
                    {item.status !== "archived" && <Button variant="outline" size="sm" onClick={() => void setStatus(item.id, "archived")}><Archive className="h-4 w-4" />Archive</Button>}
                    {item.status !== "published" && <Button variant="outline" size="sm" onClick={() => void setStatus(item.id, "published")}><Send className="h-4 w-4" />Publish</Button>}
                    <Button size="sm" onClick={() => { close(); openEdit(item); }}><Edit2 className="h-4 w-4" />Edit</Button>
                  </>
                )}
                lead={activeType !== "all" ? (
                  <button type="button" onClick={() => setActiveType("all")} className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-primary/50 bg-primary/10 px-3 text-xs font-medium">
                    {TYPE_META[activeType].label} only <X className="h-3.5 w-3.5" />
                  </button>
                ) : undefined}
                empty={
                  <span>
                    {items.length ? "No content matches." : <>No content yet. <button type="button" className="text-primary underline" onClick={() => openNew()}>Create your first post.</button></>}
                  </span>
                }
              />
            </div>
          )}


        {/* ── Editor Sheet ── */}
        <Sheet open={editorOpen} onOpenChange={setEditorOpen}>
          <SheetContent className="flex w-full max-w-3xl flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
            <SheetHeader className="shrink-0 border-b px-5 py-3.5">
              <div className="flex items-center gap-3">
                <SheetTitle className="text-base">{editItem ? "Edit Content" : "New Content"}</SheetTitle>
                {editItem && <TypeBadge type={editItem.content_type} />}
              </div>
            </SheetHeader>

            <div className="flex flex-1 overflow-hidden">
              {/* ── Editor main column ── */}
              <div className="flex flex-1 flex-col overflow-hidden">
                {/* Content type selector (new only) */}
                {!editItem && (
                  <div className="shrink-0 border-b bg-muted/30 px-5 py-3">
                    <div className="flex flex-wrap gap-2">
                      {(Object.keys(TYPE_META) as ContentType[]).map((ct) => {
                        const { label, color, icon: Icon } = TYPE_META[ct];
                        return (
                          <button key={ct} type="button" onClick={() => setForm((f) => ({ ...f, content_type: ct }))} className={cn("flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium border transition-all", form.content_type === ct ? "border-primary/60 " + color : "border-transparent bg-muted text-muted-foreground hover:border-border")}>
                            <Icon className="h-3 w-3" />{label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Editor tabs */}
                <div className="shrink-0 border-b bg-muted/20 px-5">
                  <div className="flex gap-1 py-2">
                    {([["visual", "Visual"] , ["html", "HTML"]] as const).map(([tab, label]) => (
                      <button key={tab} type="button" onClick={() => switchEditorTab(tab)} className={cn("rounded px-3 py-1 text-[12px] font-medium transition-colors", editorTab === tab ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
                        {label}
                      </button>
                    ))}
                    {charLimit && (
                      <span className={cn("ml-auto flex items-center text-[11px]", charCount > charLimit ? "text-red-500" : "text-muted-foreground")}>
                        {charCount} / {charLimit} chars
                      </span>
                    )}
                  </div>
                </div>

                {/* Editor content */}
                <div className="flex-1 overflow-y-auto p-5">
                  {/* Title */}
                  <div className="mb-4">
                    <Input
                      placeholder={form.content_type === "email_template" ? "Template name…" : "Title…"}
                      value={form.title}
                      onChange={(e) => setForm((f) => ({
                        ...f, title: e.target.value,
                        slug: f.slug || slugify(e.target.value),
                      }))}
                      className="border-0 bg-transparent px-0 text-xl font-bold shadow-none focus-visible:ring-0 placeholder:text-muted-foreground/50"
                    />
                  </div>

                  {/* Email template extra fields */}
                  {form.content_type === "email_template" && (
                    <div className="mb-4 space-y-2 rounded-lg border bg-card/50 p-3">
                      <Input placeholder="Subject line *" value={form.subject} onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))} className="text-sm" />
                      <Input placeholder="Preheader text (preview text shown in inbox)" value={form.preheader} onChange={(e) => setForm((f) => ({ ...f, preheader: e.target.value }))} className="text-sm" />
                    </div>
                  )}

                  {/* Visual block editor */}
                  {editorTab === "visual" && <BlockEditor blocks={blocks} onChange={setBlocks} />}

                  {/* HTML editor */}
                  {editorTab === "html" && (
                    <Textarea
                      value={htmlContent}
                      onChange={(e) => setHtmlContent(e.target.value)}
                      className="min-h-[400px] font-mono text-[12px]"
                      placeholder="<p>Enter HTML content…</p>"
                    />
                  )}
                </div>
              </div>

              {/* ── Sidebar panel ── */}
              <div className="w-[260px] shrink-0 overflow-y-auto border-l bg-card/40 px-4 py-4 space-y-5">

                {/* Publish / Actions */}
                <div className="space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Publish</p>
                  <Select value={form.status} onValueChange={(v) => setForm((f) => ({ ...f, status: v as ContentStatus }))}>
                    <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="draft">Draft</SelectItem>
                      <SelectItem value="scheduled">Scheduled</SelectItem>
                      <SelectItem value="published">Published</SelectItem>
                      <SelectItem value="archived">Archived</SelectItem>
                    </SelectContent>
                  </Select>
                  {(form.status === "scheduled" || form.status === "published") && (
                    <Input
                      type="datetime-local"
                      value={form.published_at}
                      onChange={(e) => setForm((f) => ({ ...f, published_at: e.target.value }))}
                      className="h-8 text-xs"
                    />
                  )}
                  <div className="flex gap-1.5 pt-1">
                    <Button size="sm" className="flex-1 h-7 text-xs" disabled={saving} onClick={() => save()}>
                      {saving ? "Saving…" : "Save"}
                    </Button>
                    {form.status !== "published" && (
                      <Button size="sm" variant="outline" className="flex-1 h-7 text-xs gap-1" disabled={saving} onClick={() => save("published")}>
                        <Send className="h-3 w-3" /> Publish
                      </Button>
                    )}
                  </div>
                  {editItem && (
                    <Button size="sm" variant="ghost" className="w-full h-7 text-xs text-red-500 hover:text-red-600" onClick={() => { deleteItem(editItem.id); setEditorOpen(false); }}>
                      <Trash2 className="mr-1 h-3 w-3" /> Delete
                    </Button>
                  )}
                </div>

                {/* Blog post fields */}
                {form.content_type === "blog_post" && (
                  <div className="space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Permalink</p>
                    <Input placeholder="slug" value={form.slug} onChange={(e) => setForm((f) => ({ ...f, slug: slugify(e.target.value) }))} className="h-8 font-mono text-xs" />
                    <Input placeholder="Excerpt" value={form.excerpt} onChange={(e) => setForm((f) => ({ ...f, excerpt: e.target.value }))} className="h-8 text-xs" />
                  </div>
                )}

                {/* Social card fields */}
                {form.content_type.startsWith("social_") && (
                  <div className="space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Social</p>
                    <Input placeholder="Image URL" value={form.image_url} onChange={(e) => setForm((f) => ({ ...f, image_url: e.target.value }))} className="h-8 text-xs" />
                    <Input placeholder="Hashtags (comma separated)" value={form.hashtags} onChange={(e) => setForm((f) => ({ ...f, hashtags: e.target.value }))} className="h-8 text-xs" />
                  </div>
                )}

                {/* Author */}
                <div className="space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Author</p>
                  <Input placeholder="Author name or ID" value={form.author_id} onChange={(e) => setForm((f) => ({ ...f, author_id: e.target.value }))} className="h-8 text-xs" />
                </div>

                {/* Taxonomy */}
                <div className="space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Categories</p>
                  <Input placeholder="Print, Signs, Wraps…" value={form.categories} onChange={(e) => setForm((f) => ({ ...f, categories: e.target.value }))} className="h-8 text-xs" />
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Tags</p>
                  <Input placeholder="banner, vinyl, outdoor…" value={form.tags} onChange={(e) => setForm((f) => ({ ...f, tags: e.target.value }))} className="h-8 text-xs" />
                </div>

                {/* Media */}
                <div className="space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Featured Image</p>
                  <Input placeholder="https://…" value={form.featured_image_url} onChange={(e) => setForm((f) => ({ ...f, featured_image_url: e.target.value }))} className="h-8 text-xs" />
                  {form.featured_image_url && <img src={form.featured_image_url} alt="preview" className="rounded object-cover w-full h-28" />}
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Video URL</p>
                  <Input placeholder="YouTube / Vimeo URL" value={form.video_url} onChange={(e) => setForm((f) => ({ ...f, video_url: e.target.value }))} className="h-8 text-xs" />
                </div>

                {/* Gallery */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Gallery</p>
                    <Button type="button" variant="ghost" size="icon" className="h-5 w-5" onClick={addGalleryItem}><Plus className="h-3.5 w-3.5" /></Button>
                  </div>
                  {gallery.map((g, gi) => (
                    <div key={gi} className="rounded border bg-background/50 p-2 space-y-1">
                      <div className="flex items-center gap-1">
                        <Input placeholder="Image URL" value={g.url} onChange={(e) => updateGalleryItem(gi, { url: e.target.value })} className="h-6 text-[11px]" />
                        <Button type="button" variant="ghost" size="icon" className="h-6 w-6 shrink-0" onClick={() => removeGalleryItem(gi)}><X className="h-3 w-3" /></Button>
                      </div>
                      <Input placeholder="Alt text" value={g.alt} onChange={(e) => updateGalleryItem(gi, { alt: e.target.value })} className="h-6 text-[11px]" />
                    </div>
                  ))}
                </div>

                {/* SEO (blog only) */}
                {form.content_type === "blog_post" && (
                  <div className="space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">SEO</p>
                    <Input placeholder="Meta title" value={form.meta_title} onChange={(e) => setForm((f) => ({ ...f, meta_title: e.target.value }))} className="h-8 text-xs" />
                    <Textarea placeholder="Meta description" value={form.meta_description} onChange={(e) => setForm((f) => ({ ...f, meta_description: e.target.value }))} className="min-h-[60px] resize-none text-xs" />
                  </div>
                )}

                {/* Convert to (blog posts only) */}
                {(editItem?.content_type === "blog_post" || form.content_type === "blog_post") && editItem && (
                  <div className="space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Convert to</p>
                    <div className="space-y-1">
                      {CONVERT_OPTIONS.map((ct) => {
                        const m = TYPE_META[ct]; const Icon = m.icon;
                        return (
                          <Button key={ct} type="button" variant="outline" size="sm" className="w-full justify-start h-7 gap-1.5 text-xs" onClick={() => { openNew(ct, editItem); }}>
                            <Icon className="h-3.5 w-3.5" />{m.label}
                          </Button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* AI Agent */}
                <div>
                  <Button variant="outline" size="sm" className="w-full h-7 gap-1.5 text-xs" asChild>
                    <Link href={`/admin/agent`} target="_blank">
                      <Bot className="h-3.5 w-3.5 text-primary" />Write with AI Agent
                    </Link>
                  </Button>
                </div>

              </div>
            </div>
          </SheetContent>
        </Sheet>

        </>
      )}
    </AdminShell>
  );
}
