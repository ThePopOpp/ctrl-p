"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Archive, Download, ExternalLink, File, FileImage, FileSpreadsheet, FileText, Folder, FolderInput, Link2, PenTool, Tag, Trash2, Upload, type LucideIcon } from "lucide-react";

import { CollectionView, useCollectionData, type CollectionAction, type CollectionColumn } from "@/components/admin/collection/collection-view";
import { DetailList, IconTile } from "@/components/admin/collection/kit";
import { AdminShell } from "@/components/admin/shell/admin-shell";
import { EmptyNotice, FieldLabel, NativeSelect, NeedsMigrationNotice, ToolHeader, errorMessage, isNeedsMigration } from "@/components/admin/tools/tool-ui";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { DOCUMENT_CATEGORIES, MAX_DOCUMENT_BYTES, categoryLabel, fileKind, formatBytes, type AdminDocument } from "@/lib/admin/documents/documents";
import { adminApi, NeedsMigrationError, uploadWithToken } from "@/lib/admin/tools/client";
import { cn } from "@/lib/utils";

// Admin -> Documents (ported from Redial's Documents): contracts, proposals,
// W-9s and resale certificates, vendor price sheets, policies and brand
// files, in a private bucket. Link a file to a customer, open it, or copy a
// 7-day share link.

type Person = { id: string; full_name: string | null; email: string | null; company?: string | null };
type Payload = { documents: AdminDocument[]; customers: Person[]; uploaders: Person[] };

const KIND_ICON: Record<ReturnType<typeof fileKind>, LucideIcon> = { pdf: FileText, image: FileImage, sheet: FileSpreadsheet, doc: FileText, archive: Archive, design: PenTool, file: File };
const personName = (person: Person | undefined) => (person ? person.company || person.full_name || person.email || "Customer" : null);

async function documentLink(id: string, purpose: "open" | "download" | "share") {
  return (await adminApi<{ url: string; expiresAt: string }>("/api/admin/documents/link", { method: "POST", json: { id, purpose } })).url;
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
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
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
  const folders = useMemo(() => Array.from(new Set(["General", ...data.items.map((doc) => doc.folder)])).sort(), [data.items]);

  async function patch(rows: AdminDocument[], changes: Record<string, unknown>) {
    const updated = await Promise.all(rows.map((row) => adminApi<{ document: AdminDocument }>(`/api/admin/documents?id=${row.id}`, { method: "PATCH", json: changes })));
    const byId = new Map(updated.map(({ document }) => [document.id, document]));
    data.setItems((items) => items.map((item) => byId.get(item.id) ?? item));
    return `Updated ${rows.length} document${rows.length === 1 ? "" : "s"}.`;
  }

  async function open(doc: AdminDocument, purpose: "open" | "download") {
    // Open the tab first (synchronously) so pop-up blockers allow it.
    const tab = window.open("about:blank", "_blank");
    try {
      const url = await documentLink(doc.id, purpose);
      if (tab) tab.location.href = url;
      else window.location.href = url;
    } catch (err) {
      tab?.close();
      setMessage({ text: errorMessage(err, "Couldn't open that file."), error: true });
    }
  }

  async function copyShare(doc: AdminDocument) {
    const url = await documentLink(doc.id, "share");
    await navigator.clipboard.writeText(url);
    return "Share link copied. Anyone with it can open the file for 7 days.";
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
    { id: "category", label: "Type", cell: (doc) => categoryLabel(doc.category), sort: (doc) => doc.category },
    { id: "customer", label: "Customer", cell: (doc) => personName(doc.customer_user_id ? customerById.get(doc.customer_user_id) : undefined) ?? <span className="text-muted-foreground">—</span>, sort: (doc) => personName(doc.customer_user_id ? customerById.get(doc.customer_user_id) : undefined) },
    { id: "size", label: "Size", cell: (doc) => formatBytes(doc.size_bytes), sort: (doc) => doc.size_bytes ?? 0 },
    { id: "uploaded", label: "Uploaded", cell: (doc) => new Date(doc.created_at).toLocaleDateString(), sort: (doc) => doc.created_at },
  ];

  const actions: CollectionAction<AdminDocument>[] = [
    { label: "Open", icon: ExternalLink, single: true, run: (rows) => { void open(rows[0], "open"); } },
    { label: "Copy share link", icon: Link2, single: true, run: (rows) => copyShare(rows[0]) },
    { label: "Move to folder", icon: FolderInput, input: { placeholder: "Folder name", submit: "Move", suggestions: folders, onSubmit: (rows, value) => patch(rows, { folder: value.trim() || "General" }) } },
    { label: "Type", icon: Tag, more: true, options: DOCUMENT_CATEGORIES.map((category) => ({ value: category.id, label: category.label })), pick: (rows, value) => patch(rows, { category: value }) },
    { label: "Download", icon: Download, single: true, more: true, run: (rows) => { void open(rows[0], "download"); } },
    {
      label: "Delete", icon: Trash2, destructive: true, more: true,
      confirm: { title: (rows) => `Delete ${rows.length} document${rows.length === 1 ? "" : "s"}?`, description: "The files are removed from storage too. Share links stop working.", confirmLabel: "Delete" },
      run: async (rows) => {
        for (const row of rows) await adminApi(`/api/admin/documents?id=${row.id}`, { method: "DELETE" });
        const gone = new Set(rows.map((row) => row.id));
        data.setItems((items) => items.filter((item) => !gone.has(item.id)));
        return "Deleted.";
      },
    },
  ];

  return (
    <div
      onDragOver={(event) => { if (!missing && event.dataTransfer.types.includes("Files")) { event.preventDefault(); setDragging(true); } }}
      onDragLeave={(event) => { if (event.currentTarget === event.target) setDragging(false); }}
      onDrop={(event) => { if (missing) return; event.preventDefault(); setDragging(false); pickFiles(event.dataTransfer.files); }}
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
          views={["list", "table", "cards"]}
          getId={(doc) => doc.id}
          title={(doc) => doc.name}
          subtitle={(doc) => [doc.folder, categoryLabel(doc.category), personName(doc.customer_user_id ? customerById.get(doc.customer_user_id) : undefined)].filter(Boolean).join(" · ")}
          media={(doc) => <IconTile icon={KIND_ICON[fileKind(doc.name, doc.mime_type)]} />}
          meta={(doc) => <span className="text-[11px] text-muted-foreground">{formatBytes(doc.size_bytes)}</span>}
          searchText={(doc) => [doc.name, doc.folder, categoryLabel(doc.category), doc.description, doc.tags.join(" "), personName(doc.customer_user_id ? customerById.get(doc.customer_user_id) : undefined)].filter(Boolean).join(" ")}
          columns={columns}
          defaultSort={{ id: "uploaded", dir: "desc" }}
          filters={[
            ...folders.map((folder) => ({ id: `f-${folder}`, label: folder, group: "Folder", icon: Folder, test: (doc: AdminDocument) => doc.folder === folder })),
            ...DOCUMENT_CATEGORIES.map((category) => ({ id: `c-${category.id}`, label: category.label, group: "Type", test: (doc: AdminDocument) => doc.category === category.id })),
            { id: "linked", label: "Linked to a customer", test: (doc) => !!doc.customer_user_id },
          ]}
          actions={actions}
          empty={<EmptyNotice icon={FileText} title="No documents yet">Upload contracts, W-9s, vendor price lists or anything else the shop needs to keep. Drag files onto this page or use Upload.</EmptyNotice>}
          preview={(doc) => <DocumentEditor key={doc.id} doc={doc} folders={folders} customers={customers} uploader={personName(uploaders.find((person) => person.id === doc.uploaded_by)) ?? null} onSave={async (changes) => { await patch([doc], changes); }} />}
          previewActions={(doc) => (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => void open(doc, "open")}><ExternalLink className="h-3.5 w-3.5" /> Open</Button>
              <Button size="sm" variant="outline" onClick={() => void open(doc, "download")}><Download className="h-3.5 w-3.5" /> Download</Button>
              <Button size="sm" variant="outline" onClick={async () => { try { setMessage({ text: await copyShare(doc) }); } catch (err) { setMessage({ text: errorMessage(err), error: true }); } }}><Link2 className="h-3.5 w-3.5" /> Share link</Button>
            </div>
          )}
        />
      )}
      <UploadDialog files={uploadFiles} folders={folders} customers={customers} onClose={() => setUploadFiles(null)} onMissing={() => setMissing(true)}
        onUploaded={(docs, failed) => {
          data.setItems((items) => [...docs, ...items]);
          setUploadFiles(null);
          setMessage(failed.length ? { text: `Uploaded ${docs.length}. Failed: ${failed.join("; ")}`, error: true } : { text: `Uploaded ${docs.length} document${docs.length === 1 ? "" : "s"}.` });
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

function DocumentEditor({ doc, folders, customers, uploader, onSave }: { doc: AdminDocument; folders: string[]; customers: Person[]; uploader: string | null; onSave: (changes: Record<string, unknown>) => Promise<void> }) {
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
      <DetailList rows={[["Size", formatBytes(doc.size_bytes)], ["File type", doc.mime_type], ["Uploaded", `${new Date(doc.created_at).toLocaleString()}${uploader ? ` by ${uploader}` : ""}`]]} />
    </div>
  );
}
