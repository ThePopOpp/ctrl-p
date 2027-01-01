"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CalendarPlus, Copy, Download, ExternalLink, File, FileText, Film, Folder, FolderInput, FolderPlus, HardDrive, ImageIcon, Lock, Music, Trash2, Upload, Weight, type LucideIcon } from "lucide-react";

import { CollectionView, useCollectionData, type CollectionAction, type CollectionColumn, type CollectionMessage, type CollectionStat } from "@/components/admin/collection/collection-view";
import { DetailList, IconTile } from "@/components/admin/collection/kit";
import { AdminShell } from "@/components/admin/shell/admin-shell";
import { EmptyNotice, ErrorNotice, LoadingNotice, NativeSelect, ToolHeader, errorMessage } from "@/components/admin/tools/tool-ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { formatBytes } from "@/lib/admin/documents/documents";
import { MEDIA_TYPES, folderLabel, mediaType, type MediaFile, type MediaType } from "@/lib/admin/media/library";
import { MAX_MEDIA_BYTES, MEDIA_DEFAULT_BUCKET, folderName, mediaKind, type MediaKind } from "@/lib/admin/media/media";
import { isThisMonth, plural, sumBytes } from "@/lib/admin/tools/bulk";
import { adminApi, uploadWithToken } from "@/lib/admin/tools/client";
import { cn } from "@/lib/utils";

// Admin -> Media library (ported from Redial's Media library): every file in
// a Supabase Storage bucket as one list, so search, filters, the board (by
// folder or type) and the calendar work across folders. Upload pictures,
// video and PDFs (button, drag and drop, or paste) into a folder, move files
// between folders, copy links for blog posts, emails and products, download
// or delete. Buckets owned by other features are read-only.

type BucketInfo = { id: string; name: string; public: boolean; readOnly: boolean; note: string | null };
type Library = { bucket: BucketInfo; files: MediaFile[]; folders: string[]; truncated: boolean };

const KIND_ICON: Record<MediaKind, LucideIcon> = { image: ImageIcon, video: Film, audio: Music, pdf: FileText, file: File };
const TYPE_ICON: Record<MediaType, LucideIcon> = { image: ImageIcon, video: Film, audio: Music, doc: FileText, other: File };
const TYPE_LABEL: Record<MediaType, string> = { image: "Image", video: "Video", audio: "Audio", doc: "Document", other: "Other" };
const TOP = "/"; // lane / filter id for the top level of a bucket
const LARGE_BYTES = 5 * 1024 * 1024;

const typeOf = (file: MediaFile) => mediaType(file.name, file.mime);
const when = (value: string | null) => (value ? new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—");

/** "blog / 2027" or "Top level" -> a safe storage folder path ("" = top level). */
function cleanFolder(input: string) {
  const value = input.trim();
  if (!value || value === TOP || value.toLowerCase() === folderLabel("").toLowerCase()) return "";
  return value.split("/").map((part) => folderName(part)).filter(Boolean).join("/");
}

function readBucketParam() {
  const params = new URLSearchParams(window.location.search);
  return { bucket: params.get("bucket"), prefix: params.get("prefix") ?? "" };
}

/** Starts a download without leaving the page (the link itself asks the browser to save). */
function triggerDownload(url: string) {
  const link = Object.assign(document.createElement("a"), { href: url, rel: "noreferrer" });
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export function AdminMedia() {
  return <AdminShell crumb={["Media library"]}>{() => <MediaBody />}</AdminShell>;
}

function MediaBody() {
  const [buckets, setBuckets] = useState<BucketInfo[] | null>(null);
  const [bucketsError, setBucketsError] = useState<string | null>(null);
  const [initial] = useState(() => (typeof window === "undefined" ? { bucket: null, prefix: "" } : readBucketParam()));
  const [chosenBucket, setChosenBucket] = useState<string | null>(initial.bucket);
  const [uploadFolder, setUploadFolder] = useState(initial.prefix);
  const [folders, setFolders] = useState<string[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [message, setMessage] = useState<CollectionMessage | null>(null);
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

  // The URL's bucket, else "media", else the first one that isn't read-only.
  const bucketId = useMemo(() => {
    if (!buckets?.length) return null;
    if (chosenBucket && buckets.some((bucket) => bucket.id === chosenBucket)) return chosenBucket;
    return (buckets.find((bucket) => bucket.id === MEDIA_DEFAULT_BUCKET) ?? buckets.find((bucket) => !bucket.readOnly) ?? buckets[0]).id;
  }, [buckets, chosenBucket]);
  const bucket = buckets?.find((item) => item.id === bucketId) ?? null;
  const readOnly = !!bucket?.readOnly;
  const readOnlyReason = readOnly ? "This bucket is read-only here" : null;

  const data = useCollectionData<MediaFile>(async () => {
    if (!bucketId) return [];
    const result = await adminApi<Library>(`/api/admin/media?bucket=${encodeURIComponent(bucketId)}&all=1`);
    setFolders(result.folders);
    setTruncated(result.truncated);
    setLoadedFor(bucketId);
    return result.files;
  }, [bucketId]);

  const { reload } = data;

  function chooseBucket(id: string) {
    if (id === bucketId) return;
    setChosenBucket(id);
    setUploadFolder("");
    setFolders([]);
    data.setItems([]);
    const params = new URLSearchParams(window.location.search);
    params.set("bucket", id);
    params.delete("prefix");
    window.history.replaceState(window.history.state, "", `${window.location.pathname}?${params}`);
  }

  // Every folder, including empty ones and the top level when it holds files.
  const allFolders = useMemo(() => {
    const set = new Set(folders);
    for (const file of data.items) if (file.folder) set.add(file.folder);
    const list = [...set].sort((a, b) => a.localeCompare(b));
    return data.items.some((file) => !file.folder) || !list.length ? ["", ...list] : list;
  }, [folders, data.items]);

  const upload = useCallback(async (files: File[]) => {
    if (!bucketId || readOnly || !files.length) return;
    const tooBig = files.filter((file) => file.size > MAX_MEDIA_BYTES).map((file) => file.name);
    const ok = files.filter((file) => file.size > 0 && file.size <= MAX_MEDIA_BYTES);
    const failed: string[] = tooBig.map((name) => `${name}: over 50 MB`);
    let done = 0;
    for (const [index, file] of ok.entries()) {
      setUploading(`Uploading ${index + 1} of ${ok.length}: ${file.name}`);
      try {
        const sign = await adminApi<{ bucket: string; path: string; token: string }>("/api/admin/media", { method: "POST", json: { action: "sign", bucket: bucketId, prefix: uploadFolder, filename: file.name, size: file.size } });
        await uploadWithToken(sign, file);
        done += 1;
      } catch (err) {
        failed.push(`${file.name}: ${errorMessage(err)}`);
      }
    }
    setUploading(null);
    setMessage(failed.length ? { text: `Uploaded ${done}. ${failed.join("; ")}`, error: true } : { text: `Uploaded ${plural(done, "file")} to ${folderLabel(uploadFolder)}.` });
    await reload();
  }, [bucketId, readOnly, uploadFolder, reload]);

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

  /** Links for these files: public URLs as they are, else fresh 1-hour links. */
  async function linksFor(rows: MediaFile[], download = false): Promise<string[]> {
    if (!bucketId || !rows.length) return [];
    if (bucket?.public && !download) return rows.map((row) => row.url).filter((url): url is string => !!url);
    const result = await adminApi<{ links: { path: string; url: string }[] }>("/api/admin/media", { method: "POST", json: { action: "links", bucket: bucketId, paths: rows.map((row) => row.path), download } });
    const byPath = new Map(result.links.map((link) => [link.path, link.url]));
    return rows.map((row) => byPath.get(row.path)).filter((url): url is string => !!url);
  }

  async function copyLinks(rows: MediaFile[]) {
    const urls = await linksFor(rows);
    if (!urls.length) throw new Error("Couldn't make links for those files.");
    await navigator.clipboard.writeText(urls.join("\n"));
    const what = urls.length === 1 ? "Link copied." : `Copied ${urls.length} links, one per line.`;
    return bucket?.public ? what : `${what} Private bucket: links work for 1 hour.`;
  }

  async function openFile(row: MediaFile) {
    const tab = window.open("about:blank", "_blank");
    try {
      const [url] = bucket?.public && row.url ? [row.url] : await linksFor([row]);
      if (!url) throw new Error("Couldn't open that file.");
      if (tab) tab.location.href = url;
      else window.location.href = url;
    } catch (err) {
      tab?.close();
      setMessage({ text: errorMessage(err, "Couldn't open that file."), error: true });
    }
  }

  async function download(rows: MediaFile[]) {
    const urls = await linksFor(rows, true);
    for (const [index, url] of urls.entries()) {
      if (index) await new Promise((resolve) => window.setTimeout(resolve, 400));
      triggerDownload(url);
    }
    return urls.length === 1 ? "Download started." : `Started ${urls.length} downloads. Your browser may ask to allow several files.`;
  }

  async function moveTo(rows: MediaFile[], folder: string): Promise<CollectionMessage> {
    if (!bucketId) return { text: "Pick a bucket first.", error: true };
    const paths = rows.filter((row) => row.folder !== folder).map((row) => row.path);
    if (!paths.length) return { text: `Already in ${folderLabel(folder)}.` };
    const result = await adminApi<{ moved: { from: string; to: string }[]; failed: { path: string; error: string }[] }>("/api/admin/media", { method: "POST", json: { action: "move", bucket: bucketId, paths, folder } });
    await data.reload();
    const moved = result.moved.length;
    const parts = [];
    if (moved) parts.push(`Moved ${plural(moved, "file")} to ${folderLabel(folder)}. Old links to ${moved === 1 ? "it" : "them"} no longer work.`);
    if (result.failed.length) parts.push(`${result.failed.length} couldn't move (${result.failed[0].path.split("/").pop()}: ${result.failed[0].error}).`);
    return { text: parts.join(" ") || "Nothing moved.", error: !moved && result.failed.length > 0 };
  }

  async function remove(rows: MediaFile[]) {
    if (!bucketId || !rows.length) return "";
    await adminApi("/api/admin/media", { method: "DELETE", json: { bucket: bucketId, paths: rows.map((row) => row.path) } });
    const gone = new Set(rows.map((row) => row.path));
    data.setItems((items) => items.filter((item) => !gone.has(item.path)));
    return `Deleted ${plural(rows.length, "file")}.`;
  }

  const columns: CollectionColumn<MediaFile>[] = [
    { id: "thumb", label: "Preview", hideLabel: true, className: "w-12", cell: (row) => <Thumb file={row} /> },
    { id: "name", label: "Name", cell: (row) => <span className="break-all">{row.name}</span>, sort: (row) => row.name.toLowerCase() },
    { id: "folder", label: "Folder", cell: (row) => folderLabel(row.folder), sort: (row) => row.folder || " " },
    { id: "type", label: "Type", cell: (row) => TYPE_LABEL[typeOf(row)], sort: (row) => typeOf(row) },
    { id: "size", label: "Size", cell: (row) => formatBytes(row.size), sort: (row) => row.size ?? 0 },
    { id: "uploaded", label: "Uploaded", cell: (row) => when(row.created_at), sort: (row) => row.created_at },
    { id: "changed", label: "Changed", cell: (row) => when(row.updated_at), sort: (row) => row.updated_at },
  ];

  const stats: CollectionStat<MediaFile>[] = [
    { id: "count", label: "Files", icon: HardDrive, value: (shown) => shown.length.toLocaleString(), hint: (shown, all) => (shown.length === all.length ? plural(allFolders.filter(Boolean).length, "folder") : `of ${all.length.toLocaleString()}`) },
    { id: "size", label: "Total size", icon: Weight, value: (shown) => formatBytes(sumBytes(shown, (row) => row.size)), hint: (shown) => `${shown.filter((row) => (row.size ?? 0) > LARGE_BYTES).length} over 5 MB` },
    { id: "images", label: "Images", icon: ImageIcon, filter: "t-image", value: (shown) => shown.filter((row) => typeOf(row) === "image").length.toLocaleString(), hint: (shown) => `${shown.filter((row) => typeOf(row) === "video").length} videos · ${shown.filter((row) => typeOf(row) === "doc").length} documents` },
    { id: "month", label: "Uploaded this month", icon: CalendarPlus, tone: "good", filter: "month", value: (shown) => shown.filter((row) => isThisMonth(row.created_at)).length.toLocaleString(), hint: (shown) => formatBytes(sumBytes(shown.filter((row) => isThisMonth(row.created_at)), (row) => row.size)) },
  ];

  const actions: CollectionAction<MediaFile>[] = [
    { label: "Copy link", icon: Copy, run: (rows) => copyLinks(rows) },
    { label: "Open", icon: ExternalLink, single: true, run: (rows) => { void openFile(rows[0]); } },
    { label: "Download", icon: Download, run: (rows) => download(rows) },
    {
      label: "Move to folder", icon: FolderInput, disabled: () => readOnlyReason,
      input: {
        placeholder: "Folder, e.g. blog/2027",
        submit: "Move",
        suggestions: allFolders.map(folderLabel),
        validate: (value) => (value.trim() && cleanFolder(value) === "" && value.trim().toLowerCase() !== "top level" && value.trim() !== TOP ? "Use letters, numbers and dashes." : null),
        onSubmit: (rows, value) => moveTo(rows, cleanFolder(value)),
      },
    },
    {
      label: "Delete", icon: Trash2, destructive: true, more: true, disabled: () => readOnlyReason,
      confirm: {
        title: (rows) => `Delete ${plural(rows.length, "file")}?`,
        description: (rows) => `Pages, emails or products that use ${rows.length === 1 ? "it" : "them"} will show a broken image or link. This can't be undone.`,
        confirmLabel: "Delete",
      },
      run: (rows) => remove(rows),
    },
  ];

  if (bucketsError) return <><ToolHeader title="Media library" description="Pictures, video and files in storage." /><ErrorNotice message={bucketsError} onRetry={() => void loadBuckets()} /></>;

  return (
    <div
      onDragOver={(event) => { if (!readOnly && bucket && event.dataTransfer.types.includes("Files")) { event.preventDefault(); setDragging(true); } }}
      onDragLeave={(event) => { if (event.currentTarget === event.target) setDragging(false); }}
      onDrop={(event) => { if (!event.dataTransfer.types.includes("Files")) return; event.preventDefault(); setDragging(false); if (!readOnly) void upload(Array.from(event.dataTransfer.files)); }}
      className={cn(dragging && "rounded-2xl outline-dashed outline-2 outline-offset-4 outline-primary/50")}
    >
      <ToolHeader
        title="Media library"
        description="Pictures, video and PDFs for blog posts, emails, products and social posts. Upload with the button, drag files onto the page, or paste an image. Copy a file's link to use it anywhere."
        actions={<>
          <input ref={fileInput} type="file" multiple className="hidden" onChange={(event) => { void upload(Array.from(event.target.files ?? [])); event.target.value = ""; }} />
          {bucket && !readOnly && (
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <span className="whitespace-nowrap">Upload to</span>
              <NativeSelect aria-label="Folder to upload into" className="h-9 w-44 text-xs" value={uploadFolder} onChange={setUploadFolder}
                options={(allFolders.includes(uploadFolder) ? allFolders : [uploadFolder, ...allFolders]).map((folder) => ({ value: folder, label: folderLabel(folder) }))} />
            </label>
          )}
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
              <button key={item.id} type="button" onClick={() => chooseBucket(item.id)} className={cn("flex items-center gap-1 rounded-md px-2.5 py-1", item.id === bucketId ? "bg-card shadow-sm" : "text-muted-foreground hover:text-foreground")}>
                {!item.public && <Lock className="h-3 w-3" />}{item.name}
              </button>
            ))}
          </div>
          {!buckets.some((item) => item.id === MEDIA_DEFAULT_BUCKET) && (
            <p className="mb-3 text-xs text-muted-foreground">Tip: the admin tools database update adds a public &ldquo;media&rdquo; bucket meant for this library.</p>
          )}
          {bucket?.note && <div className="mb-3 rounded-lg border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-sm"><span className="font-medium">Read-only here.</span> <span className="text-muted-foreground">{bucket.note}</span></div>}
          {truncated && <p className="mb-3 text-xs text-muted-foreground">This bucket is large: showing the first 5,000 files.</p>}
          {uploading && <div className="mb-3 rounded-lg border px-3 py-2 text-sm text-muted-foreground">{uploading}</div>}

          <CollectionView<MediaFile>
            {...data.collection}
            loading={data.loading || loadedFor !== bucketId}
            message={message}
            storageKey="admin-media"
            noun={["file", "files"]}
            defaultView="cards"
            getId={(row) => row.path}
            title={(row) => row.name}
            subtitle={(row) => `${folderLabel(row.folder)} · ${formatBytes(row.size)}`}
            media={(row) => <Thumb file={row} />}
            cardMedia={(row) => <CardImage file={row} />}
            meta={(row) => <span className="text-[11px] text-muted-foreground">{TYPE_LABEL[typeOf(row)]} · {when(row.created_at)}</span>}
            searchText={(row) => [row.name, row.path, TYPE_LABEL[typeOf(row)], row.mime].filter(Boolean).join(" ")}
            columns={columns}
            defaultSort={{ id: "uploaded", dir: "desc" }}
            filters={[
              ...MEDIA_TYPES.map((type) => ({ id: `t-${type.id}`, label: type.label, group: "Type", icon: TYPE_ICON[type.id], test: (row: MediaFile) => typeOf(row) === type.id })),
              ...allFolders.map((folder) => ({ id: `folder-${folder.replace(/,/g, " ") || TOP}`, label: folderLabel(folder), group: "Folder", icon: Folder, test: (row: MediaFile) => row.folder === folder })),
              { id: "month", label: "Uploaded this month", group: "When", test: (row) => isThisMonth(row.created_at) },
              { id: "large", label: "Over 5 MB", group: "Size", test: (row) => (row.size ?? 0) > LARGE_BYTES },
            ]}
            stats={stats}
            boards={[
              {
                id: "folder", label: "Folder",
                lanes: allFolders.map((folder) => ({ id: folder || TOP, label: folderLabel(folder), droppable: !readOnly })),
                lane: (row) => row.folder || TOP,
                onMove: readOnly ? undefined : (rows, lane) => moveTo(rows, lane === TOP ? "" : lane),
              },
              { id: "type", label: "Type", lanes: MEDIA_TYPES.map((type) => ({ id: type.id, label: type.label, droppable: false })), lane: (row) => typeOf(row) },
            ]}
            dates={[
              { id: "uploaded", label: "Uploaded", get: (row) => row.created_at },
              { id: "changed", label: "Last changed", get: (row) => row.updated_at },
            ]}
            actions={actions}
            empty={readOnly ? "Nothing in this bucket yet." : "Nothing here yet. Upload files, drag them onto the page, or paste an image."}
            preview={(row) => (
              <div className="space-y-4">
                <MediaPreview file={row} />
                <div className="flex flex-wrap gap-2">
                  <Badge variant="outline">{TYPE_LABEL[typeOf(row)]}</Badge>
                  <Badge variant="outline">{formatBytes(row.size)}</Badge>
                  {!bucket?.public && <Badge variant="secondary"><Lock className="mr-1 h-3 w-3" /> Private</Badge>}
                </div>
                {bucket?.public && row.url && <Input readOnly value={row.url} onFocus={(event) => event.currentTarget.select()} className="font-mono text-xs" aria-label="Public link" />}
                <DetailList rows={[["Folder", folderLabel(row.folder)], ["Path", <span key="path" className="break-all font-mono text-xs">{bucket?.name}/{row.path}</span>], ["File type", row.mime], ["Uploaded", row.created_at ? new Date(row.created_at).toLocaleString() : null], ["Last changed", row.updated_at ? new Date(row.updated_at).toLocaleString() : null]]} />
              </div>
            )}
            previewActions={(row, close) => (
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={async () => { try { setMessage({ text: await copyLinks([row]) }); } catch (err) { setMessage({ text: errorMessage(err, "Couldn't copy the link."), error: true }); } }}><Copy className="h-3.5 w-3.5" /> Copy link</Button>
                <Button size="sm" variant="outline" onClick={() => void openFile(row)}><ExternalLink className="h-3.5 w-3.5" /> Open</Button>
                <Button size="sm" variant="outline" onClick={async () => { try { setMessage({ text: await download([row]) }); } catch (err) { setMessage({ text: errorMessage(err, "Couldn't download."), error: true }); } }}><Download className="h-3.5 w-3.5" /> Download</Button>
                {!readOnly && (
                  <Button size="sm" variant="outline" className="text-red-600 dark:text-red-300" onClick={async () => {
                    if (!window.confirm(`Delete ${row.name}? Pages or emails that use it will show a broken image.`)) return;
                    try { setMessage({ text: await remove([row]) }); close(); } catch (err) { setMessage({ text: errorMessage(err, "Couldn't delete."), error: true }); }
                  }}><Trash2 className="h-3.5 w-3.5" /> Delete</Button>
                )}
              </div>
            )}
          />
        </>
      )}

      <NewFolderDialog open={folderOpen} parent={uploadFolder} onOpenChange={setFolderOpen} onCreate={async (name) => {
        const result = await adminApi<{ prefix: string }>("/api/admin/media", { method: "POST", json: { action: "folder", bucket: bucketId, prefix: uploadFolder, name } });
        setFolderOpen(false);
        setFolders((list) => (list.includes(result.prefix) ? list : [...list, result.prefix]));
        setUploadFolder(result.prefix);
        setMessage({ text: `Created ${result.prefix}. New uploads go there.` });
      }} />
    </div>
  );
}

function Thumb({ file }: { file: MediaFile }) {
  const kind = mediaKind(file.name, file.mime);
  /* eslint-disable-next-line @next/next/no-img-element */
  if (kind === "image" && file.url) return <img src={file.url} alt="" loading="lazy" className="h-9 w-9 shrink-0 rounded-lg border object-cover" />;
  return <IconTile icon={KIND_ICON[kind]} />;
}

function CardImage({ file }: { file: MediaFile }) {
  const kind = mediaKind(file.name, file.mime);
  const Icon = KIND_ICON[kind];
  /* eslint-disable-next-line @next/next/no-img-element */
  if (kind === "image" && file.url) return <img src={file.url} alt={file.name} loading="lazy" className="h-full w-full object-cover" />;
  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-muted-foreground">
      <Icon className="h-10 w-10" />
      <span className="text-[11px] uppercase tracking-wide">{file.name.includes(".") ? file.name.split(".").pop() : TYPE_LABEL[mediaType(file.name, file.mime)]}</span>
    </div>
  );
}

function MediaPreview({ file }: { file: MediaFile }) {
  const kind = mediaKind(file.name, file.mime);
  if (!file.url) return <div className="flex aspect-video items-center justify-center rounded-xl border bg-muted/40 text-sm text-muted-foreground">No preview. Use Open to view it.</div>;
  /* eslint-disable-next-line @next/next/no-img-element */
  if (kind === "image") return <img src={file.url} alt={file.name} className="max-h-[50vh] w-full rounded-xl border bg-[repeating-conic-gradient(#8881_0%_25%,transparent_0%_50%)] bg-[length:16px_16px] object-contain" />;
  if (kind === "video") return <video src={file.url} controls className="w-full rounded-xl border" />;
  if (kind === "audio") return <audio src={file.url} controls className="w-full" />;
  if (kind === "pdf") return <iframe src={file.url} title={file.name} className="h-[50vh] w-full rounded-xl border" />;
  return <div className="flex aspect-video items-center justify-center rounded-xl border bg-muted/40"><File className="h-12 w-12 text-muted-foreground" /></div>;
}

function NewFolderDialog({ open, parent, onOpenChange, onCreate }: { open: boolean; parent: string; onOpenChange: (open: boolean) => void; onCreate: (name: string) => Promise<void> }) {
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
          <DialogDescription>Letters, numbers and dashes. It&apos;s created inside {parent ? <strong>{parent}</strong> : "the top level"} (the &ldquo;Upload to&rdquo; folder).</DialogDescription>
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
