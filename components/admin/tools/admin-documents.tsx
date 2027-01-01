"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Archive, CalendarPlus, Download, ExternalLink, File, FileDown, FileImage, FileSpreadsheet, FileText, Folder, FolderInput, HardDrive, Link2, PenTool, Tag, Tags, Trash2, Upload, UserRound, Weight, type LucideIcon } from "lucide-react";

import { CollectionView, useCollectionData, type CollectionAction, type CollectionColumn, type CollectionMessage, type CollectionStat } from "@/components/admin/collection/collection-view";
import { DetailList, IconTile } from "@/components/admin/collection/kit";
import { exportCsv, loadOrderExtras, loadUserAddresses, orderAddress, runEach, type OrderExtra } from "@/components/admin/orders/collection-helpers";
import { AdminShell } from "@/components/admin/shell/admin-shell";
import { EmptyNotice, FieldLabel, NativeSelect, NeedsMigrationNotice, ToolHeader, errorMessage, isNeedsMigration } from "@/components/admin/tools/tool-ui";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { DOCUMENT_CATEGORIES, MAX_DOCUMENT_BYTES, categoryLabel, fileKind, formatBytes, type AdminDocument } from "@/lib/admin/documents/documents";
import { addTags, allTags, isThisMonth, plural, removeTags, sumBytes, withinLastDays } from "@/lib/admin/tools/bulk";
import { adminApi, NeedsMigrationError, uploadWithToken } from "@/lib/admin/tools/client";
import { cn } from "@/lib/utils";

// Admin -> Documents (ported from Redial's Documents): contracts, proposals,
// W-9s and resale certificates, vendor price sheets, policies and brand
// files, in a private bucket. Link a file to a customer, open it, or copy a
// 7-day share link. List, table, cards, a board by folder or type, a
// calendar by upload or change date, and a map of documents linked to a
// customer or order (the order's shipping address, else the customer's
// saved address).

type Person = { id: string; full_name: string | null; email: string | null; company?: string | null };
type Payload = { documents: AdminDocument[]; customers: Person[]; uploaders: Person[] };
type FileKind = ReturnType<typeof fileKind>;
type Places = { orders: Map<string, OrderExtra>; addresses: Map<string, string> };

const KIND_ICON: Record<FileKind, LucideIcon> = { pdf: FileText, image: FileImage, sheet: FileSpreadsheet, doc: FileText, archive: Archive, design: PenTool, file: File };
const KINDS: { id: FileKind; label: string }[] = [
  { id: "pdf", label: "PDF" },
  { id: "doc", label: "Word / text" },
  { id: "sheet", label: "Spreadsheet" },
  { id: "image", label: "Image" },
  { id: "design", label: "Design file" },
  { id: "archive", label: "Zip / archive" },
  { id: "file", label: "Other" },
];
const kindLabel = (kind: FileKind) => KINDS.find((item) => item.id === kind)?.label ?? "Other";
const kindOf = (doc: AdminDocument) => fileKind(doc.name, doc.mime_type);
const personName = (person: Person | undefined) => (person ? person.company || person.full_name || person.email || "Customer" : null);
const when = (value: string) => new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const NO_PLACES: Places = { orders: new Map(), addresses: new Map() };

async function documentLink(id: string, purpose: "open" | "download" | "share") {
  return (await adminApi<{ url: string; expiresAt: string }>("/api/admin/documents/link", { method: "POST", json: { id, purpose } })).url;
}

/** Starts a download without leaving the page (download links ask the browser to save). */
function triggerDownload(url: string) {
  const link = Object.assign(document.createElement("a"), { href: url, rel: "noreferrer" });
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export function AdminDocuments() {
  return <AdminShell crumb={["Documents"]}>{() => <DocumentsBody />}</AdminShell>;
}

function DocumentsBody() {
  const [missing, setMissing] = useState(false);
  const [customers, setCustomers] = useState<Person[]>([]);
  const [uploaders, setUploaders] = useState<Person[]>([]);
  const [uploadFiles, setUploadFiles] = useState<File[] | null>(null);
  const [dragging, setDragging] = useState(false);
  const [message, setMessage] = useState<CollectionMessage | null>(null);
  const [places, setPlaces] = useState<Places>(NO_PLACES);
  const fileInput = useRef<HTMLInputElement>(null);

  const data = useCollectionData<AdminDocument>(async () => {
    try {
      const result = await adminApi<Payload>("/api/admin/documents");
      setCustomers(result.customers);
      setUploaders(result.uploaders);
      setMissing(false);
      return result.documents;
    } catch (err) {
      if (err instanceof NeedsMigrationError) setMissing(true);
      throw err;
    }
  });

  const customerById = useMemo(() => new Map(customers.map((customer) => [customer.id, customer])), [customers]);
  const customerOf = (doc: AdminDocument) => personName(doc.customer_user_id ? customerById.get(doc.customer_user_id) : undefined);
  const folders = useMemo(() => Array.from(new Set(["General", ...data.items.map((doc) => doc.folder)])).sort(), [data.items]);
  const tags = useMemo(() => allTags(data.items), [data.items]);

  // Addresses for the map: linked orders (shipping address) and linked customers (saved address).
  const linkKey = useMemo(
    () => data.items.filter((doc) => doc.customer_user_id || doc.order_id).map((doc) => `${doc.customer_user_id ?? ""}:${doc.order_id ?? ""}`).sort().join(","),
    [data.items],
  );
  useEffect(() => {
    if (!linkKey) {
      setPlaces(NO_PLACES);
      return;
    }
    let live = true;
    const pairs = linkKey.split(",").map((pair) => pair.split(":"));
    const customerIds = pairs.map(([customer]) => customer).filter(Boolean);
    const orderIds = pairs.map(([, order]) => order).filter(Boolean);
    void Promise.all([loadOrderExtras(orderIds), loadUserAddresses(customerIds)])
      .then(([extras, saved]) => {
        if (live) setPlaces({ orders: extras.orders, addresses: new Map([...extras.userAddresses, ...saved]) });
      })
      .catch(() => {
        /* the map just shows fewer pins */
      });
    return () => {
      live = false;
    };
  }, [linkKey]);

  const orderOf = (doc: AdminDocument) => (doc.order_id ? places.orders.get(doc.order_id) : undefined);
  const orderLabel = (doc: AdminDocument) => {
    if (!doc.order_id) return null;
    const number = orderOf(doc)?.order_number;
    return number ? `Order ${number.startsWith("#") ? number : `#${number}`}` : "Linked order";
  };
  const addressOf = (doc: AdminDocument) => {
    if (doc.order_id) {
      const found = orderAddress(orderOf(doc), places.addresses, doc.customer_user_id);
      if (found) return found.address;
    }
    return doc.customer_user_id ? places.addresses.get(doc.customer_user_id) ?? null : null;
  };

  async function patchOne(doc: AdminDocument, changes: Record<string, unknown>) {
    const { document } = await adminApi<{ document: AdminDocument }>(`/api/admin/documents?id=${doc.id}`, { method: "PATCH", json: changes });
    data.setItems((items) => items.map((item) => (item.id === document.id ? document : item)));
  }

  /** The same change for every row, one call each; sums up what worked. */
  function patch(rows: AdminDocument[], changes: Record<string, unknown> | ((doc: AdminDocument) => Record<string, unknown>)) {
    return runEach(rows, (doc) => patchOne(doc, typeof changes === "function" ? changes(doc) : changes), { verb: "Updated", noun: ["document", "documents"], label: (doc) => doc.name });
  }

  async function open(doc: AdminDocument) {
    // Open the tab first (synchronously) so pop-up blockers allow it.
    const tab = window.open("about:blank", "_blank");
    try {
      const url = await documentLink(doc.id, "open");
      if (tab) tab.location.href = url;
      else window.location.href = url;
    } catch (err) {
      tab?.close();
      setMessage({ text: errorMessage(err, "Couldn't open that file."), error: true });
    }
  }

  async function download(rows: AdminDocument[]): Promise<CollectionMessage> {
    let started = 0;
    const failed: string[] = [];
    for (const doc of rows) {
      try {
        const url = await documentLink(doc.id, "download");
        if (started) await new Promise((resolve) => window.setTimeout(resolve, 400));
        triggerDownload(url);
        started += 1;
      } catch (err) {
        failed.push(`${doc.name}: ${errorMessage(err)}`);
      }
    }
    const text = [started === 1 ? "Download started." : started ? `Started ${started} downloads. Your browser may ask to allow several files.` : "", failed.length ? `${failed.length} failed (${failed[0]}).` : ""].filter(Boolean).join(" ");
    return { text: text || "Nothing to download.", error: !started && failed.length > 0 };
  }

  async function copyShare(rows: AdminDocument[]) {
    const links: string[] = [];
    for (const doc of rows) {
      const url = await documentLink(doc.id, "share");
      links.push(rows.length === 1 ? url : `${doc.name}: ${url}`);
    }
    await navigator.clipboard.writeText(links.join("\n"));
    return rows.length === 1 ? "Share link copied. Anyone with it can open the file for 7 days." : `Copied ${rows.length} share links, one per line. Anyone with them can open the files for 7 days.`;
  }

  function pickFiles(list: FileList | null) {
    const files = Array.from(list ?? []);
    if (!files.length) return;
    const tooBig = files.filter((file) => file.size > MAX_DOCUMENT_BYTES);
    if (tooBig.length) setMessage({ text: `${tooBig.map((file) => file.name).join(", ")} ${tooBig.length === 1 ? "is" : "are"} over 100 MB and won't be uploaded.`, error: true });
    const ok = files.filter((file) => file.size <= MAX_DOCUMENT_BYTES && file.size > 0);
    if (ok.length) setUploadFiles(ok);
  }

  const columns: CollectionColumn<AdminDocument>[] = [
    { id: "name", label: "Name", cell: (doc) => doc.name, sort: (doc) => doc.name.toLowerCase() },
    { id: "folder", label: "Folder", cell: (doc) => doc.folder, sort: (doc) => doc.folder },
    { id: "category", label: "Type", cell: (doc) => categoryLabel(doc.category), sort: (doc) => categoryLabel(doc.category) },
    { id: "kind", label: "File", cell: (doc) => kindLabel(kindOf(doc)), sort: (doc) => kindLabel(kindOf(doc)) },
    { id: "customer", label: "Customer", cell: (doc) => customerOf(doc) ?? <span className="text-muted-foreground">—</span>, sort: (doc) => customerOf(doc) },
    { id: "order", label: "Order", cell: (doc) => orderLabel(doc) ?? <span className="text-muted-foreground">—</span>, sort: (doc) => orderOf(doc)?.order_number ?? (doc.order_id ? "~" : null) },
    { id: "tags", label: "Tags", cell: (doc) => doc.tags.join(", ") || <span className="text-muted-foreground">—</span>, sort: (doc) => doc.tags.join(", ").toLowerCase() || null },
    { id: "size", label: "Size", cell: (doc) => formatBytes(doc.size_bytes), sort: (doc) => doc.size_bytes ?? 0 },
    { id: "uploaded", label: "Uploaded", cell: (doc) => when(doc.created_at), sort: (doc) => doc.created_at },
    { id: "updated", label: "Changed", cell: (doc) => when(doc.updated_at), sort: (doc) => doc.updated_at },
  ];

  const stats: CollectionStat<AdminDocument>[] = [
    { id: "count", label: "Documents", icon: HardDrive, value: (shown) => shown.length.toLocaleString(), hint: (shown, all) => (shown.length === all.length ? plural(new Set(all.map((doc) => doc.folder)).size, "folder") : `of ${all.length.toLocaleString()}`) },
    { id: "size", label: "Total size", icon: Weight, value: (shown) => formatBytes(sumBytes(shown, (doc) => doc.size_bytes)) },
    { id: "linked", label: "Linked to a customer", icon: UserRound, filter: "linked", value: (shown) => shown.filter((doc) => doc.customer_user_id).length.toLocaleString(), hint: (shown) => `${shown.filter((doc) => doc.order_id).length} linked to an order` },
    { id: "month", label: "Added this month", icon: CalendarPlus, tone: "good", filter: "month", value: (shown) => shown.filter((doc) => isThisMonth(doc.created_at)).length.toLocaleString(), hint: (shown) => `${shown.filter((doc) => withinLastDays(doc.updated_at, 7)).length} changed this week` },
  ];

  const actions: CollectionAction<AdminDocument>[] = [
    { label: "Open", icon: ExternalLink, single: true, run: (rows) => { void open(rows[0]); } },
    { label: "Download", icon: Download, run: (rows) => download(rows) },
    { label: "Copy share link", icon: Link2, run: (rows) => copyShare(rows) },
    { label: "Move to folder", icon: FolderInput, input: { placeholder: "Folder name", submit: "Move", suggestions: folders, onSubmit: (rows, value) => patch(rows, { folder: value.trim() || "General" }) } },
    { label: "Type", icon: Tag, more: true, options: DOCUMENT_CATEGORIES.map((category) => ({ value: category.id, label: category.label })), pick: (rows, value) => patch(rows, { category: value }) },
    { label: "Add tags", icon: Tags, more: true, input: { placeholder: "Tags, comma separated", submit: "Add", suggestions: tags, onSubmit: (rows, value) => patch(rows, (doc) => ({ tags: addTags(doc.tags, value) })) } },
    {
      label: "Remove tags", icon: Tags, more: true, show: (rows) => rows.some((doc) => doc.tags.length > 0),
      input: { placeholder: "Tags to remove", submit: "Remove", suggestions: tags, onSubmit: (rows, value) => patch(rows.filter((doc) => doc.tags.length), (doc) => ({ tags: removeTags(doc.tags, value) })) },
    },
    {
      label: "Unlink customer", icon: UserRound, more: true, show: (rows) => rows.some((doc) => doc.customer_user_id),
      run: (rows) => patch(rows.filter((doc) => doc.customer_user_id), { customer_user_id: null }),
    },
    {
      label: "Export CSV", icon: FileDown, more: true,
      run: (rows) => exportCsv("documents", rows, [
        ["Name", (doc) => doc.name], ["Folder", (doc) => doc.folder], ["Type", (doc) => categoryLabel(doc.category)], ["File", (doc) => kindLabel(kindOf(doc))],
        ["Customer", (doc) => customerOf(doc)], ["Order", (doc) => orderOf(doc)?.order_number ?? doc.order_id], ["Tags", (doc) => doc.tags.join(", ")],
        ["Size (bytes)", (doc) => doc.size_bytes], ["Description", (doc) => doc.description], ["Uploaded", (doc) => doc.created_at], ["Changed", (doc) => doc.updated_at],
      ], ["document", "documents"]),
    },
    {
      label: "Delete", icon: Trash2, destructive: true, more: true,
      confirm: { title: (rows) => `Delete ${plural(rows.length, "document")}?`, description: "The files are removed from storage too. Share links stop working. This can't be undone.", confirmLabel: "Delete" },
      run: async (rows) => {
        const gone = new Set<string>();
        const result = await runEach(rows, async (doc) => {
          await adminApi(`/api/admin/documents?id=${doc.id}`, { method: "DELETE" });
          gone.add(doc.id);
        }, { verb: "Deleted", noun: ["document", "documents"], label: (doc) => doc.name });
        data.setItems((items) => items.filter((item) => !gone.has(item.id)));
        return result;
      },
    },
  ];

  const hasLinks = data.items.some((doc) => doc.customer_user_id || doc.order_id);

  return (
    <div
      onDragOver={(event) => { if (!missing && event.dataTransfer.types.includes("Files")) { event.preventDefault(); setDragging(true); } }}
      onDragLeave={(event) => { if (event.currentTarget === event.target) setDragging(false); }}
      onDrop={(event) => { if (missing || !event.dataTransfer.types.includes("Files")) return; event.preventDefault(); setDragging(false); pickFiles(event.dataTransfer.files); }}
      className={cn("relative", dragging && "rounded-2xl outline-dashed outline-2 outline-offset-4 outline-primary/50")}
    >
      <ToolHeader
        title="Documents"
        description="Contracts, proposals, W-9s and resale certificates, vendor price sheets, policies and brand files, kept private. Drag files anywhere on this page to upload. Share links last 7 days."
        actions={<>
          <input ref={fileInput} type="file" multiple className="hidden" onChange={(event) => { pickFiles(event.target.files); event.target.value = ""; }} />
          <Button onClick={() => fileInput.current?.click()} disabled={missing}><Upload className="h-4 w-4" /> Upload</Button>
        </>}
      />
      {missing ? <NeedsMigrationNotice tool="Documents" /> : (
        <CollectionView<AdminDocument>
          {...data.collection}
          message={message}
          storageKey="admin-documents"
          noun={["document", "documents"]}
          getId={(doc) => doc.id}
          title={(doc) => doc.name}
          subtitle={(doc) => [doc.folder, categoryLabel(doc.category), customerOf(doc), orderLabel(doc)].filter(Boolean).join(" · ")}
          media={(doc) => <IconTile icon={KIND_ICON[kindOf(doc)]} />}
          badge={(doc) => (doc.tags.length ? <>{doc.tags.slice(0, 3).map((tag) => <span key={tag} className="rounded-full border px-2 py-0.5 text-[11px] text-muted-foreground">{tag}</span>)}</> : null)}
          meta={(doc) => <span className="text-[11px] text-muted-foreground">{formatBytes(doc.size_bytes)} · {when(doc.created_at)}</span>}
          searchText={(doc) => [doc.name, doc.folder, categoryLabel(doc.category), kindLabel(kindOf(doc)), doc.description, doc.tags.join(" "), customerOf(doc), orderOf(doc)?.order_number].filter(Boolean).join(" ")}
          columns={columns}
          defaultSort={{ id: "uploaded", dir: "desc" }}
          filters={[
            ...folders.map((folder) => ({ id: `f-${folder.replace(/,/g, " ")}`, label: folder, group: "Folder", icon: Folder, test: (doc: AdminDocument) => doc.folder === folder })),
            ...DOCUMENT_CATEGORIES.map((category) => ({ id: `c-${category.id}`, label: category.label, group: "Type", test: (doc: AdminDocument) => doc.category === category.id })),
            ...KINDS.map((kind) => ({ id: `k-${kind.id}`, label: kind.label, group: "File", icon: KIND_ICON[kind.id], test: (doc: AdminDocument) => kindOf(doc) === kind.id })),
            ...tags.map((tag) => ({ id: `t-${tag.toLowerCase()}`, label: tag, group: "Tag", icon: Tag, test: (doc: AdminDocument) => doc.tags.some((item) => item.toLowerCase() === tag.toLowerCase()) })),
            { id: "linked", label: "Linked to a customer", group: "Linked", test: (doc) => !!doc.customer_user_id },
            { id: "order", label: "Linked to an order", group: "Linked", test: (doc) => !!doc.order_id },
            { id: "unlinked", label: "Not linked", group: "Linked", test: (doc) => !doc.customer_user_id && !doc.order_id },
            { id: "month", label: "Added this month", group: "When", test: (doc) => isThisMonth(doc.created_at) },
            { id: "week", label: "Changed in the last 7 days", group: "When", test: (doc) => withinLastDays(doc.updated_at, 7) },
          ]}
          stats={stats}
          boards={[
            {
              id: "folder", label: "Folder",
              lanes: folders.map((folder) => ({ id: folder, label: folder })),
              lane: (doc) => doc.folder,
              onMove: (rows, lane) => patch(rows, { folder: lane }),
            },
            {
              id: "category", label: "Type",
              lanes: DOCUMENT_CATEGORIES.map((category) => ({ id: category.id, label: category.label })),
              lane: (doc) => doc.category,
              onMove: (rows, lane) => patch(rows, { category: lane }),
            },
          ]}
          dates={[
            { id: "uploaded", label: "Uploaded", get: (doc) => doc.created_at },
            { id: "updated", label: "Last changed", get: (doc) => doc.updated_at },
          ]}
          map={hasLinks ? { getLocation: (doc) => { const address = addressOf(doc); return address ? { address } : null; } } : undefined}
          actions={actions}
          empty={<EmptyNotice icon={FileText} title="No documents yet">Upload contracts, W-9s, vendor price lists or anything else the shop needs to keep. Drag files onto this page or use Upload.</EmptyNotice>}
          preview={(doc) => <DocumentEditor key={doc.id} doc={doc} folders={folders} customers={customers} order={orderLabel(doc)} address={addressOf(doc)} uploader={personName(uploaders.find((person) => person.id === doc.uploaded_by)) ?? null} onSave={async (changes) => { await patchOne(doc, changes); }} />}
          previewActions={(doc) => (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => void open(doc)}><ExternalLink className="h-3.5 w-3.5" /> Open</Button>
              <Button size="sm" variant="outline" onClick={async () => setMessage(await download([doc]))}><Download className="h-3.5 w-3.5" /> Download</Button>
              <Button size="sm" variant="outline" onClick={async () => { try { setMessage({ text: await copyShare([doc]) }); } catch (err) { setMessage({ text: errorMessage(err), error: true }); } }}><Link2 className="h-3.5 w-3.5" /> Share link</Button>
            </div>
          )}
        />
      )}
      <UploadDialog files={uploadFiles} folders={folders} customers={customers} onClose={() => setUploadFiles(null)} onMissing={() => setMissing(true)}
        onUploaded={(docs, failed) => {
          data.setItems((items) => [...docs, ...items]);
          setUploadFiles(null);
          setMessage(failed.length ? { text: `Uploaded ${docs.length}. Failed: ${failed.join("; ")}`, error: true } : { text: `Uploaded ${plural(docs.length, "document")}.` });
        }} />
    </div>
  );
}

function CustomerSelect({ value, onChange, customers }: { value: string; onChange: (value: string) => void; customers: Person[] }) {
  return <NativeSelect value={value} onChange={onChange} options={[{ value: "", label: "Not linked" }, ...customers.map((customer) => ({ value: customer.id, label: [customer.company, customer.full_name, customer.email].filter(Boolean).join(" · ") || "Customer" }))]} />;
}

function UploadDialog({ files, folders, customers, onClose, onUploaded, onMissing }: { files: File[] | null; folders: string[]; customers: Person[]; onClose: () => void; onUploaded: (docs: AdminDocument[], failed: string[]) => void; onMissing: () => void }) {
  const [form, setForm] = useState({ folder: "General", category: "other", customer_user_id: "", description: "", tags: "" });
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const open = !!files?.length;

  useEffect(() => {
    if (open) {
      setProgress(null);
      setError(null);
    }
  }, [open]);

  async function upload() {
    if (!files) return;
    const done: AdminDocument[] = [];
    const failed: string[] = [];
    setError(null);
    for (const [index, file] of files.entries()) {
      setProgress(`Uploading ${index + 1} of ${files.length}: ${file.name}`);
      try {
        const sign = await adminApi<{ bucket: string; path: string; token: string }>("/api/admin/documents", { method: "POST", json: { action: "sign", filename: file.name, size: file.size } });
        await uploadWithToken(sign, file);
        const { document } = await adminApi<{ document: AdminDocument }>("/api/admin/documents", {
          method: "POST",
          json: { action: "complete", path: sign.path, name: file.name, size: file.size, mime_type: file.type, ...form, customer_user_id: form.customer_user_id || null },
        });
        done.push(document);
      } catch (err) {
        if (isNeedsMigration(err)) {
          onMissing();
          setError("Documents need the admin tools database update before files can be stored.");
          setProgress(null);
          return;
        }
        failed.push(`${file.name}: ${errorMessage(err)}`);
      }
    }
    setProgress(null);
    if (!done.length) setError(failed.join("; ") || "Nothing was uploaded.");
    else onUploaded(done, failed);
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next && !progress) onClose(); }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Upload {files?.length === 1 ? "document" : `${files?.length ?? 0} documents`}</DialogTitle>
          <DialogDescription>{files?.map((file) => `${file.name} (${formatBytes(file.size)})`).join(", ")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <FieldLabel label="Folder">
              <Input value={form.folder} list="document-folders" maxLength={80} onChange={(event) => setForm({ ...form, folder: event.target.value })} />
              <datalist id="document-folders">{folders.map((folder) => <option key={folder} value={folder} />)}</datalist>
            </FieldLabel>
            <FieldLabel label="Type"><NativeSelect value={form.category} onChange={(value) => setForm({ ...form, category: value })} options={DOCUMENT_CATEGORIES.map((category) => ({ value: category.id, label: category.label }))} /></FieldLabel>
          </div>
          <FieldLabel label="Customer"><CustomerSelect value={form.customer_user_id} onChange={(value) => setForm({ ...form, customer_user_id: value })} customers={customers} /></FieldLabel>
          <FieldLabel label="Tags" hint="Comma separated"><Input value={form.tags} onChange={(event) => setForm({ ...form, tags: event.target.value })} /></FieldLabel>
          <FieldLabel label="Description"><Textarea value={form.description} rows={2} onChange={(event) => setForm({ ...form, description: event.target.value })} /></FieldLabel>
          {progress && <p className="text-sm text-muted-foreground">{progress}</p>}
          {error && <p className="text-sm text-red-600 dark:text-red-300">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={!!progress}>Cancel</Button>
          <Button onClick={() => void upload()} disabled={!!progress}><Upload className="h-4 w-4" /> {progress ? "Uploading..." : "Upload"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DocumentEditor({ doc, folders, customers, order, address, uploader, onSave }: { doc: AdminDocument; folders: string[]; customers: Person[]; order: string | null; address: string | null; uploader: string | null; onSave: (changes: Record<string, unknown>) => Promise<void> }) {
  const [form, setForm] = useState({ name: doc.name, folder: doc.folder, category: doc.category as string, customer_user_id: doc.customer_user_id ?? "", description: doc.description ?? "", tags: doc.tags.join(", ") });
  const [state, setState] = useState<{ text: string; error?: boolean } | null>(null);
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    setState(null);
    try {
      await onSave({ ...form, customer_user_id: form.customer_user_id || null });
      setState({ text: "Saved." });
    } catch (err) {
      setState({ text: errorMessage(err, "Couldn't save."), error: true });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3">
      <FieldLabel label="Name"><Input value={form.name} maxLength={255} onChange={(event) => setForm({ ...form, name: event.target.value })} /></FieldLabel>
      <div className="grid gap-3 sm:grid-cols-2">
        <FieldLabel label="Folder">
          <Input value={form.folder} list="document-folders-edit" maxLength={80} onChange={(event) => setForm({ ...form, folder: event.target.value })} />
          <datalist id="document-folders-edit">{folders.map((folder) => <option key={folder} value={folder} />)}</datalist>
        </FieldLabel>
        <FieldLabel label="Type"><NativeSelect value={form.category} onChange={(value) => setForm({ ...form, category: value })} options={DOCUMENT_CATEGORIES.map((category) => ({ value: category.id, label: category.label }))} /></FieldLabel>
      </div>
      <FieldLabel label="Customer"><CustomerSelect value={form.customer_user_id} onChange={(value) => setForm({ ...form, customer_user_id: value })} customers={customers} /></FieldLabel>
      <FieldLabel label="Tags" hint="Comma separated"><Input value={form.tags} onChange={(event) => setForm({ ...form, tags: event.target.value })} /></FieldLabel>
      <FieldLabel label="Description"><Textarea value={form.description} rows={3} onChange={(event) => setForm({ ...form, description: event.target.value })} /></FieldLabel>
      {state && <p className={cn("text-sm", state.error ? "text-red-600 dark:text-red-300" : "text-emerald-600 dark:text-emerald-300")}>{state.text}</p>}
      <Button onClick={() => void save()} disabled={saving || !form.name.trim()} className="w-full">{saving ? "Saving..." : "Save changes"}</Button>
      <DetailList rows={[
        ["Size", formatBytes(doc.size_bytes)],
        ["File type", doc.mime_type],
        ...(order ? [["Order", order] as [string, string]] : []),
        ...(address ? [["Address", address] as [string, string]] : []),
        ["Uploaded", `${new Date(doc.created_at).toLocaleString()}${uploader ? ` by ${uploader}` : ""}`],
        ["Last changed", new Date(doc.updated_at).toLocaleString()],
      ]} />
    </div>
  );
}
