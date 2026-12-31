"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, Copy, ExternalLink, File, FileText, Folder, FolderPlus, Film, HardDrive, ImageIcon, Lock, Music, RefreshCw, Search, Trash2, Upload, type LucideIcon } from "lucide-react";

import { AdminShell } from "@/components/admin/shell/admin-shell";
import { EmptyNotice, ErrorNotice, LoadingNotice, ToolHeader, errorMessage } from "@/components/admin/tools/tool-ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { formatBytes } from "@/lib/admin/documents/documents";
import { MAX_MEDIA_BYTES, MEDIA_DEFAULT_BUCKET, crumbs, mediaKind, type MediaEntry, type MediaKind } from "@/lib/admin/media/media";
import { adminApi, uploadWithToken } from "@/lib/admin/tools/client";
import { cn } from "@/lib/utils";

// Admin -> Media library (ported from Redial's Media library): browse every
// Supabase Storage bucket, upload pictures, video and PDFs (button, drag and
// drop, or paste), organize them in folders, and copy links for blog posts,
// emails and products. Buckets owned by other features are read-only.

type BucketInfo = { id: string; name: string; public: boolean; readOnly: boolean; note: string | null };
type Listing = { bucket: BucketInfo; prefix: string; entries: MediaEntry[]; truncated: boolean };

const KIND_ICON: Record<MediaKind, LucideIcon> = { image: ImageIcon, video: Film, audio: Music, pdf: FileText, file: File };

function readLocation() {
  const params = new URLSearchParams(window.location.search);
  return { bucket: params.get("bucket"), prefix: params.get("prefix") ?? "" };
}

export function AdminMedia() {
  return <AdminShell crumb={["Media library"]}>{() => <MediaBody />}</AdminShell>;
}

function MediaBody() {
  const [buckets, setBuckets] = useState<BucketInfo[] | null>(null);
  const [bucketsError, setBucketsError] = useState<string | null>(null);
  const [place, setPlace] = useState<{ bucket: string | null; prefix: string }>(() => (typeof window === "undefined" ? { bucket: null, prefix: "" } : readLocation()));
  const [listing, setListing] = useState<Listing | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [preview, setPreview] = useState<MediaEntry | null>(null);
  const [status, setStatus] = useState<{ text: string; error?: boolean } | null>(null);
  const [uploading, setUploading] = useState<string | null>(null);
  const [folderOpen, setFolderOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const loadBuckets = useCallback(async () => {
    try {
      const result = await adminApi<{ buckets: BucketInfo[] }>("/api/admin/media");
      setBuckets(result.buckets);
      setBucketsError(null);
    } catch (err) {
      setBucketsError(errorMessage(err, "Couldn't load storage buckets."));
    }
  }, []);

  useEffect(() => {
    void loadBuckets();
  }, [loadBuckets]);

  // Pick a bucket once they're known: the URL's, else "media", else the first.
  const bucketId = useMemo(() => {
    if (!buckets?.length) return null;
    if (place.bucket && buckets.some((bucket) => bucket.id === place.bucket)) return place.bucket;
    return (buckets.find((bucket) => bucket.id === MEDIA_DEFAULT_BUCKET) ?? buckets.find((bucket) => !bucket.readOnly) ?? buckets[0]).id;
  }, [buckets, place.bucket]);

  const load = useCallback(async () => {
    if (!bucketId) return;
    setLoading(true);
    setError(null);
    try {
      const result = await adminApi<Listing>(`/api/admin/media?bucket=${encodeURIComponent(bucketId)}&prefix=${encodeURIComponent(place.prefix)}`);
      setListing(result);
      setSelected(new Set());
    } catch (err) {
      setError(errorMessage(err, "Couldn't open that folder."));
    } finally {
      setLoading(false);
    }
  }, [bucketId, place.prefix]);

  useEffect(() => {
    void load();
  }, [load]);

  function go(bucket: string, prefix = "") {
    setPlace({ bucket, prefix });
    setFilter("");
    const params = new URLSearchParams({ bucket });
    if (prefix) params.set("prefix", prefix);
    window.history.pushState(null, "", `/admin/media?${params}`);
  }

  useEffect(() => {
    const onPop = () => setPlace(readLocation());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const bucket = buckets?.find((item) => item.id === bucketId) ?? null;
  const readOnly = !!bucket?.readOnly;

  const upload = useCallback(async (files: File[]) => {
    if (!bucketId || readOnly || !files.length) return;
    const tooBig = files.filter((file) => file.size > MAX_MEDIA_BYTES).map((file) => file.name);
    const ok = files.filter((file) => file.size > 0 && file.size <= MAX_MEDIA_BYTES);
    const failed: string[] = tooBig.map((name) => `${name}: over 50 MB`);
    let done = 0;
    for (const [index, file] of ok.entries()) {
      setUploading(`Uploading ${index + 1} of ${ok.length}: ${file.name}`);
      try {
        const sign = await adminApi<{ bucket: string; path: string; token: string }>("/api/admin/media", { method: "POST", json: { action: "sign", bucket: bucketId, prefix: place.prefix, filename: file.name, size: file.size } });
        await uploadWithToken(sign, file);
        done += 1;
      } catch (err) {
        failed.push(`${file.name}: ${errorMessage(err)}`);
      }
    }
    setUploading(null);
    setStatus(failed.length ? { text: `Uploaded ${done}. ${failed.join("; ")}`, error: true } : { text: `Uploaded ${done} file${done === 1 ? "" : "s"}.` });
    await load();
  }, [bucketId, readOnly, place.prefix, load]);

  // Paste images straight into the library.
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      const files = Array.from(event.clipboardData?.files ?? []);
      if (files.length) {
        event.preventDefault();
        void upload(files.map((file, index) => (file.name && file.name !== "image.png" ? file : new window.File([file], `pasted-${Date.now()}-${index}.${(file.type.split("/")[1] || "png").replace(/[^a-z0-9]/g, "")}`, { type: file.type }))));
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [upload]);

  async function copyLink(entry: MediaEntry) {
    try {
      const url = entry.url && bucket?.public ? entry.url : (await adminApi<{ url: string }>("/api/admin/media", { method: "POST", json: { action: "link", bucket: bucketId, path: entry.path } })).url;
      await navigator.clipboard.writeText(url);
      setStatus({ text: bucket?.public ? "Link copied." : "Link copied. It works for 1 hour (private bucket)." });
    } catch (err) {
      setStatus({ text: errorMessage(err, "Couldn't copy the link."), error: true });
    }
  }

  async function remove(paths: string[]) {
    if (!bucketId || !paths.length) return;
    if (!window.confirm(`Delete ${paths.length} file${paths.length === 1 ? "" : "s"}? Pages or emails that use ${paths.length === 1 ? "it" : "them"} will show a broken image.`)) return;
    try {
      await adminApi("/api/admin/media", { method: "DELETE", json: { bucket: bucketId, paths } });
      setStatus({ text: `Deleted ${paths.length}.` });
      setPreview(null);
      await load();
    } catch (err) {
      setStatus({ text: errorMessage(err, "Couldn't delete."), error: true });
    }
  }

  const entries = (listing?.entries ?? []).filter((entry) => !filter.trim() || entry.name.toLowerCase().includes(filter.trim().toLowerCase()));
  const folders = entries.filter((entry) => entry.kind === "folder");
  const files = entries.filter((entry) => entry.kind === "file");

  if (bucketsError) return <><ToolHeader title="Media library" description="Pictures, video and files in storage." /><ErrorNotice message={bucketsError} onRetry={() => void loadBuckets()} /></>;

  return (
    <div
      onDragOver={(event) => { if (!readOnly && event.dataTransfer.types.includes("Files")) { event.preventDefault(); setDragging(true); } }}
      onDragLeave={(event) => { if (event.currentTarget === event.target) setDragging(false); }}
      onDrop={(event) => { event.preventDefault(); setDragging(false); if (!readOnly) void upload(Array.from(event.dataTransfer.files)); }}
      className={cn(dragging && "rounded-2xl outline-dashed outline-2 outline-offset-4 outline-primary/50")}
    >
      <ToolHeader
        title="Media library"
        description="Pictures, video and PDFs for blog posts, emails, products and social posts. Upload with the button, drag files onto the page, or paste an image. Copy a file's link to use it anywhere."
        actions={<>
          <input ref={fileInput} type="file" multiple className="hidden" onChange={(event) => { void upload(Array.from(event.target.files ?? [])); event.target.value = ""; }} />
          <Button variant="outline" size="sm" onClick={() => setFolderOpen(true)} disabled={!bucket || readOnly}><FolderPlus className="h-3.5 w-3.5" /> New folder</Button>
          <Button size="sm" onClick={() => fileInput.current?.click()} disabled={!bucket || readOnly || !!uploading}><Upload className="h-3.5 w-3.5" /> Upload</Button>
        </>}
      />

      {!buckets ? <LoadingNotice label="Loading storage..." /> : !buckets.length ? (
        <EmptyNotice icon={HardDrive} title="No storage buckets">Apply the admin tools database update to add the &ldquo;media&rdquo; bucket.</EmptyNotice>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap gap-1 rounded-lg border bg-muted/40 p-1 text-xs font-medium">
            {buckets.map((item) => (
              <button key={item.id} type="button" onClick={() => go(item.id)} className={cn("flex items-center gap-1 rounded-md px-2.5 py-1", item.id === bucketId ? "bg-card shadow-sm" : "text-muted-foreground hover:text-foreground")}>
                {!item.public && <Lock className="h-3 w-3" />}{item.name}
              </button>
            ))}
          </div>
          {!buckets.some((item) => item.id === MEDIA_DEFAULT_BUCKET) && (
            <p className="mb-3 text-xs text-muted-foreground">Tip: the admin tools database update adds a public &ldquo;media&rdquo; bucket meant for this library.</p>
          )}
          {bucket?.note && <div className="mb-3 rounded-lg border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-sm"><span className="font-medium">Read-only here.</span> <span className="text-muted-foreground">{bucket.note}</span></div>}

          <div className="mb-3 flex flex-wrap items-center gap-2">
            <nav aria-label="Folder" className="flex min-w-0 flex-1 flex-wrap items-center gap-1 text-sm">
              <button type="button" className="font-medium hover:underline" onClick={() => bucketId && go(bucketId)}>{bucket?.name}</button>
              {crumbs(place.prefix).map((crumb) => (
                <span key={crumb.prefix} className="flex items-center gap-1"><ChevronRight className="h-3.5 w-3.5 text-muted-foreground" /><button type="button" className="hover:underline" onClick={() => bucketId && go(bucketId, crumb.prefix)}>{crumb.name}</button></span>
              ))}
            </nav>
            <div className="relative"><Search className="absolute left-2.5 top-2 h-4 w-4 text-muted-foreground" /><Input value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Filter this folder" className="h-8 w-48 pl-8 text-xs" /></div>
            <Button variant="ghost" size="icon" aria-label="Refresh" onClick={() => void load()}><RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} /></Button>
          </div>

          {(status || uploading) && <div className={cn("mb-3 rounded-lg border px-3 py-2 text-sm", status?.error && !uploading ? "border-red-500/30 text-red-700 dark:text-red-300" : "text-muted-foreground")}>{uploading ?? status?.text}</div>}

          {selected.size > 0 && !readOnly && (
            <div className="mb-3 flex items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm">
              <span className="flex-1">{selected.size} selected</span>
              <Button size="sm" variant="outline" onClick={() => setSelected(new Set())}>Clear</Button>
              <Button size="sm" variant="destructive" onClick={() => void remove(Array.from(selected))}><Trash2 className="h-3.5 w-3.5" /> Delete</Button>
            </div>
          )}

          {error ? <ErrorNotice message={error} onRetry={() => void load()} />
            : loading && !listing ? <LoadingNotice label="Opening folder..." />
              : !folders.length && !files.length ? (
                <EmptyNotice icon={ImageIcon} title={filter ? "Nothing matches" : "This folder is empty"}>{readOnly ? "Nothing here yet." : "Upload files, drag them here, or paste an image."}</EmptyNotice>
              ) : (
                <div className={cn("grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6", loading && "opacity-60")}>
                  {folders.map((folder) => (
                    <button key={folder.path} type="button" onClick={() => bucketId && go(bucketId, folder.path)} className="flex aspect-square flex-col items-center justify-center gap-2 rounded-xl border bg-card p-3 text-sm hover:border-foreground/30">
                      <Folder className="h-10 w-10 text-amber-500" /><span className="w-full truncate text-center">{folder.name}</span>
                    </button>
                  ))}
                  {listing?.truncated && <p className="col-span-full text-xs text-muted-foreground">Showing the first 1,000 items in this folder.</p>}
                  {files.map((file) => {
                    const kind = mediaKind(file.name, file.mime);
                    const Icon = KIND_ICON[kind];
                    const checked = selected.has(file.path);
                    return (
                      <div key={file.path} className={cn("group relative overflow-hidden rounded-xl border bg-card", checked && "ring-2 ring-primary")}>
                        {!readOnly && (
                          <Checkbox aria-label={`Select ${file.name}`} checked={checked} className={cn("absolute left-2 top-2 z-10 bg-background", !checked && "opacity-0 group-hover:opacity-100 focus:opacity-100")}
                            onCheckedChange={(value) => setSelected((current) => { const next = new Set(current); if (value === true) next.add(file.path); else next.delete(file.path); return next; })} />
                        )}
                        <button type="button" onClick={() => setPreview(file)} className="block w-full text-left">
                          <div className="flex aspect-square items-center justify-center bg-muted/40">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            {kind === "image" && file.url ? <img src={file.url} alt={file.name} loading="lazy" className="h-full w-full object-cover" /> : <Icon className="h-10 w-10 text-muted-foreground" />}
                          </div>
                          <div className="space-y-0.5 p-2">
                            <div className="truncate text-xs font-medium">{file.name}</div>
                            <div className="text-[11px] text-muted-foreground">{formatBytes(file.size)}</div>
                          </div>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
        </>
      )}

      <Sheet open={!!preview} onOpenChange={(open) => !open && setPreview(null)}>
        <SheetContent className="overflow-y-auto sm:max-w-xl">
          {preview && (
            <>
              <SheetHeader>
                <SheetTitle className="break-all">{preview.name}</SheetTitle>
                <SheetDescription>{bucket?.name}/{preview.path}</SheetDescription>
              </SheetHeader>
              <div className="mt-5 space-y-4">
                <MediaPreview entry={preview} />
                <div className="flex flex-wrap gap-2">
                  <Badge variant="outline">{mediaKind(preview.name, preview.mime)}</Badge>
                  <Badge variant="outline">{formatBytes(preview.size)}</Badge>
                  {preview.updated_at && <Badge variant="outline">{new Date(preview.updated_at).toLocaleString()}</Badge>}
                  {!bucket?.public && <Badge variant="secondary"><Lock className="mr-1 h-3 w-3" /> Private</Badge>}
                </div>
                {bucket?.public && preview.url && <Input readOnly value={preview.url} onFocus={(event) => event.currentTarget.select()} className="font-mono text-xs" />}
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => void copyLink(preview)}><Copy className="h-3.5 w-3.5" /> Copy link</Button>
                  {preview.url && <Button size="sm" variant="outline" asChild><a href={preview.url} target="_blank" rel="noreferrer"><ExternalLink className="h-3.5 w-3.5" /> Open</a></Button>}
                  {!readOnly && <Button size="sm" variant="outline" className="text-red-600 dark:text-red-300" onClick={() => void remove([preview.path])}><Trash2 className="h-3.5 w-3.5" /> Delete</Button>}
                </div>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      <NewFolderDialog open={folderOpen} onOpenChange={setFolderOpen} onCreate={async (name) => {
        const result = await adminApi<{ prefix: string }>("/api/admin/media", { method: "POST", json: { action: "folder", bucket: bucketId, prefix: place.prefix, name } });
        setFolderOpen(false);
        if (bucketId) go(bucketId, result.prefix);
      }} />
    </div>
  );
}

function MediaPreview({ entry }: { entry: MediaEntry }) {
  const kind = mediaKind(entry.name, entry.mime);
  if (!entry.url) return <div className="flex aspect-video items-center justify-center rounded-xl border bg-muted/40 text-sm text-muted-foreground">No preview</div>;
  /* eslint-disable-next-line @next/next/no-img-element */
  if (kind === "image") return <img src={entry.url} alt={entry.name} className="max-h-[50vh] w-full rounded-xl border bg-[repeating-conic-gradient(#8881_0%_25%,transparent_0%_50%)] bg-[length:16px_16px] object-contain" />;
  if (kind === "video") return <video src={entry.url} controls className="w-full rounded-xl border" />;
  if (kind === "audio") return <audio src={entry.url} controls className="w-full" />;
  if (kind === "pdf") return <iframe src={entry.url} title={entry.name} className="h-[50vh] w-full rounded-xl border" />;
  return <div className="flex aspect-video items-center justify-center rounded-xl border bg-muted/40"><File className="h-12 w-12 text-muted-foreground" /></div>;
}

function NewFolderDialog({ open, onOpenChange, onCreate }: { open: boolean; onOpenChange: (open: boolean) => void; onCreate: (name: string) => Promise<void> }) {
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      setName("");
      setMessage(null);
    }
  }, [open]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>New folder</DialogTitle>
          <DialogDescription>Letters, numbers and dashes. It&apos;s created inside the folder you&apos;re in.</DialogDescription>
        </DialogHeader>
        <form onSubmit={async (event) => {
          event.preventDefault();
          setSaving(true);
          setMessage(null);
          try { await onCreate(name); } catch (err) { setMessage(errorMessage(err, "Couldn't create the folder.")); } finally { setSaving(false); }
        }} className="space-y-3">
          <Input autoFocus value={name} maxLength={60} onChange={(event) => setName(event.target.value)} placeholder="e.g. blog-2027" />
          {message && <p className="text-sm text-red-600 dark:text-red-300">{message}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={saving || !name.trim()}>{saving ? "Creating..." : "Create"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
