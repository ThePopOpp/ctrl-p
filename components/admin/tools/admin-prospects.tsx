"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Building2, CalendarCheck, CircleAlert, Download, ExternalLink, FileUp, Globe, Loader2, Mail, MapPin, Phone, Plus, Search, Send, Sparkles, Star, Tag, Trash2, TrendingUp, UserRound } from "lucide-react";

import { CollectionView, joinAddress, useCollectionData, type CollectionAction, type CollectionColumn, type CollectionFilter, type CollectionStat } from "@/components/admin/collection/collection-view";
import { DetailList, IconTile } from "@/components/admin/collection/kit";
import { AdminShell } from "@/components/admin/shell/admin-shell";
import { EmptyNotice, FieldLabel, NeedsMigrationNotice, ToolHeader, errorMessage, isNeedsMigration } from "@/components/admin/tools/tool-ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { csvCell } from "@/lib/admin/reports/csv";
import { FINDER_SUGGESTIONS, PROSPECT_STATUSES, prospectStatusMeta, prospectsFromCsv, type Prospect, type ProspectInput } from "@/lib/admin/prospects/prospects";
import { adminApi, downloadText, NeedsMigrationError } from "@/lib/admin/tools/client";
import type { AdminProfile } from "@/lib/admin/types";
import { cn } from "@/lib/utils";

// Admin -> Prospects (ported from Redial's Prospects / lead finder):
// businesses worth pitching print work to. Add them by hand, import a CSV,
// or search Google Places; work them through New -> Contacted -> Qualified,
// then Add to pipeline turns them into sales opportunities.

type Staff = { id: string; full_name: string | null; email: string | null };
type Payload = { prospects: Prospect[]; staff: Staff[]; placesConfigured: boolean };
type FoundBusiness = ProspectInput & { saved: boolean };

const SOURCE_LABEL: Record<string, string> = { manual: "Added by hand", import: "CSV import", google_places: "Google Places" };

export function AdminProspects() {
  return <AdminShell crumb={["Prospects"]}>{(profile) => <ProspectsBody profile={profile} />}</AdminShell>;
}

function ProspectsBody({ profile }: { profile: AdminProfile }) {
  const [missing, setMissing] = useState(false);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [placesConfigured, setPlacesConfigured] = useState(false);
  const [editing, setEditing] = useState<Prospect | "new" | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);

  const data = useCollectionData<Prospect>(async () => {
    try {
      const result = await adminApi<Payload>("/api/admin/prospects");
      setStaff(result.staff);
      setPlacesConfigured(result.placesConfigured);
      setMissing(false);
      return result.prospects;
    } catch (err) {
      if (err instanceof NeedsMigrationError) setMissing(true);
      throw err;
    }
  });

  const staffName = (id: string | null) => (id ? staff.find((member) => member.id === id)?.full_name || staff.find((member) => member.id === id)?.email || "Former staff" : null);
  const categories = useMemo(() => Array.from(new Set(data.items.map((prospect) => prospect.category).filter((value): value is string => !!value))).sort(), [data.items]);

  function merge(updated: Prospect[]) {
    const byId = new Map(updated.map((prospect) => [prospect.id, prospect]));
    data.setItems((items) => {
      const known = new Set(items.map((item) => item.id));
      return [...updated.filter((prospect) => !known.has(prospect.id)), ...items.map((item) => byId.get(item.id) ?? item)];
    });
  }

  async function patch(rows: Prospect[], changes: Record<string, unknown>) {
    const result = await adminApi<{ prospects: Prospect[] }>("/api/admin/prospects", { method: "PATCH", json: { ids: rows.map((row) => row.id), ...changes } });
    merge(result.prospects);
    return `Updated ${rows.length} prospect${rows.length === 1 ? "" : "s"}.`;
  }

  async function convert(rows: Prospect[]) {
    const result = await adminApi<{ converted: { prospect_id: string }[]; skipped: number; failed: { error: string }[] }>("/api/admin/prospects/convert", { method: "POST", json: { ids: rows.map((row) => row.id) } });
    await data.reload();
    const parts = [`Added ${result.converted.length} to the pipeline.`];
    if (result.skipped) parts.push(`${result.skipped} already there.`);
    if (result.failed.length) parts.push(`${result.failed.length} failed: ${result.failed[0].error}`);
    return { text: parts.join(" "), error: result.failed.length > 0 && !result.converted.length };
  }

  function exportCsv(rows: Prospect[]) {
    const header = ["Business", "Contact", "Email", "Phone", "Website", "Address", "City", "State", "Zip", "Category", "Status", "Owner", "Rating", "Reviews", "Source", "Notes"];
    const lines = [header.join(","), ...rows.map((row) => [row.business_name, row.contact_name, row.email, row.phone, row.website, row.address, row.city, row.state, row.zip, row.category, prospectStatusMeta(row.status).label, staffName(row.owner_id), row.rating, row.review_count, SOURCE_LABEL[row.source] ?? row.source, row.notes].map(csvCell).join(","))];
    downloadText(`ctrlp_prospects_${new Date().toISOString().slice(0, 10)}.csv`, lines.join("\r\n") + "\r\n");
    return `Exported ${rows.length}.`;
  }

  const columns: CollectionColumn<Prospect>[] = [
    { id: "business", label: "Business", cell: (row) => row.business_name, sort: (row) => row.business_name.toLowerCase() },
    { id: "contact", label: "Contact", cell: (row) => row.contact_name || row.email || row.phone || <span className="text-muted-foreground">—</span>, sort: (row) => row.contact_name ?? "" },
    { id: "category", label: "Category", cell: (row) => row.category ?? <span className="text-muted-foreground">—</span>, sort: (row) => row.category ?? "" },
    { id: "city", label: "City", cell: (row) => [row.city, row.state].filter(Boolean).join(", ") || <span className="text-muted-foreground">—</span>, sort: (row) => row.city ?? "" },
    { id: "status", label: "Status", cell: (row) => <StatusPill status={row.status} />, sort: (row) => PROSPECT_STATUSES.findIndex((status) => status.id === row.status) },
    { id: "owner", label: "Owner", cell: (row) => staffName(row.owner_id) ?? <span className="text-muted-foreground">—</span>, sort: (row) => staffName(row.owner_id) },
    { id: "rating", label: "Rating", cell: (row) => (row.rating ? `${row.rating} (${row.review_count ?? 0})` : <span className="text-muted-foreground">—</span>), sort: (row) => row.rating ?? 0 },
    { id: "added", label: "Added", cell: (row) => new Date(row.created_at).toLocaleDateString(), sort: (row) => row.created_at },
  ];

  const actions: CollectionAction<Prospect>[] = [
    { label: "Status", icon: TrendingUp, options: PROSPECT_STATUSES.filter((status) => status.id !== "converted").map((status) => ({ value: status.id, label: status.label })), pick: (rows, value) => patch(rows, { status: value }) },
    { label: "Owner", icon: UserRound, options: staff.map((member) => ({ value: member.id, label: member.full_name || member.email || "Staff" })), pick: (rows, value) => patch(rows, { owner_id: value }) },
    { label: "Category", icon: Tag, more: true, input: { placeholder: "e.g. Restaurant", submit: "Set category", suggestions: categories, initial: (rows) => (rows.every((row) => row.category === rows[0].category) ? rows[0].category ?? "" : ""), onSubmit: (rows, value) => patch(rows, { category: value.trim() }) } },
    { label: "Last contacted", icon: CalendarCheck, more: true, when: { submit: "Save date", mode: "date", onSubmit: (rows, iso) => patch(rows, { last_contacted_at: iso }) } },
    {
      label: "Add to pipeline", icon: Send, disabled: (rows) => (rows.every((row) => row.opportunity_id) ? "Already in the pipeline" : false),
      confirm: { title: (rows) => `Add ${rows.length} prospect${rows.length === 1 ? "" : "s"} to the pipeline?`, description: "Each becomes a New Inquiry opportunity owned by the prospect's owner.", confirmLabel: "Add to pipeline" },
      run: convert,
    },
    { label: "Export CSV", icon: Download, more: true, run: (rows) => exportCsv(rows) },
    {
      label: "Delete", icon: Trash2, destructive: true, more: true,
      confirm: { title: (rows) => `Delete ${rows.length} prospect${rows.length === 1 ? "" : "s"}?`, description: "Pipeline opportunities made from them stay.", confirmLabel: "Delete" },
      run: async (rows) => {
        await adminApi(`/api/admin/prospects?ids=${rows.map((row) => row.id).join(",")}`, { method: "DELETE" });
        const gone = new Set(rows.map((row) => row.id));
        data.setItems((items) => items.filter((item) => !gone.has(item.id)));
        return "Deleted.";
      },
    },
  ];

  const hasContact = (row: Prospect) => Boolean(row.email || row.phone);
  const stale = (row: Prospect) => !["converted", "not_a_fit"].includes(row.status) && (!row.last_contacted_at || Date.now() - new Date(row.last_contacted_at).getTime() > 30 * 86_400_000);

  const filters: CollectionFilter<Prospect>[] = [
    { id: "mine", label: "Mine", test: (row) => row.owner_id === profile.id },
    ...PROSPECT_STATUSES.map((status) => ({ id: `s-${status.id}`, label: status.label, group: "Status", test: (row: Prospect) => row.status === status.id })),
    ...categories.map((category) => ({ id: `c-${category}`, label: category, group: "Category", test: (row: Prospect) => row.category === category })),
    ...Object.entries(SOURCE_LABEL).map(([id, label]) => ({ id: `src-${id}`, label, group: "Source", test: (row: Prospect) => row.source === id })),
    { id: "has-email", label: "Has email", icon: Mail, test: (row) => Boolean(row.email) },
    { id: "has-phone", label: "Has phone", icon: Phone, test: (row) => Boolean(row.phone) },
    { id: "no-contact", label: "No email or phone", icon: CircleAlert, test: (row) => !hasContact(row) },
    { id: "has-address", label: "Has address", icon: MapPin, test: (row) => Boolean(row.address || row.city || (row.lat && row.lng)) },
    { id: "stale", label: "Not contacted in 30 days", test: stale },
  ];

  const stats: CollectionStat<Prospect>[] = [
    { id: "all", label: "Prospects", icon: Building2, value: (shown) => shown.length, hint: (_shown, all) => `${all.length} saved` },
    { id: "new", label: "New", icon: Sparkles, filter: "s-new", value: (shown) => shown.filter((row) => row.status === "new").length },
    { id: "contacted", label: "Contacted", icon: Phone, filter: "s-contacted", value: (shown) => shown.filter((row) => row.status === "contacted").length },
    { id: "qualified", label: "Qualified", icon: Star, tone: "warn", filter: "s-qualified", value: (shown) => shown.filter((row) => row.status === "qualified").length },
    { id: "converted", label: "In pipeline", icon: Send, tone: "good", filter: "s-converted", value: (shown) => shown.filter((row) => row.status === "converted").length, hint: (shown) => (shown.length ? `${Math.round((shown.filter((row) => row.status === "converted").length / shown.length) * 100)}% of shown` : null) },
    { id: "stale", label: "Need a follow-up", icon: CalendarCheck, tone: "bad", filter: "stale", value: (shown) => shown.filter(stale).length, hint: () => "No contact in 30 days" },
  ];

  return (
    <>
      <ToolHeader
        title="Prospects"
        description="Businesses worth pitching print work to. Find them with Google Places, import a list or add them by hand; work them from New to Qualified, then add them to the sales Pipeline."
        actions={<>
          <Button variant="outline" size="sm" onClick={() => setImportOpen(true)} disabled={missing}><FileUp className="h-3.5 w-3.5" /> Import CSV</Button>
          <Button variant="outline" size="sm" onClick={() => setFindOpen(true)} disabled={missing}><Search className="h-3.5 w-3.5" /> Find businesses</Button>
          <Button size="sm" onClick={() => setEditing("new")} disabled={missing}><Plus className="h-3.5 w-3.5" /> Add prospect</Button>
        </>}
      />
      {missing ? <NeedsMigrationNotice tool="Prospects" /> : (
        <>
          <CollectionView<Prospect>
            {...data.collection}
            message={message}
            storageKey="admin-prospects"
            noun={["prospect", "prospects"]}
            views={["list", "table", "board", "cards", "calendar", "map"]}
            getId={(row) => row.id}
            title={(row) => row.business_name}
            subtitle={(row) => [row.category, [row.city, row.state].filter(Boolean).join(", "), row.contact_name].filter(Boolean).join(" · ") || null}
            media={() => <IconTile icon={Building2} />}
            badge={(row) => <StatusPill status={row.status} />}
            meta={(row) => (row.rating ? <span className="flex items-center gap-0.5 text-[11px] text-muted-foreground"><Star className="h-3 w-3 fill-amber-400 text-amber-400" />{row.rating} ({row.review_count ?? 0})</span> : null)}
            searchText={(row) => [row.business_name, row.contact_name, row.email, row.phone, row.website, row.city, row.state, row.category, row.notes].filter(Boolean).join(" ")}
            columns={columns}
            sorts={[{ id: "last_contacted", label: "Last contacted", get: (row) => row.last_contacted_at }]}
            defaultSort={{ id: "added", dir: "desc" }}
            filters={filters}
            stats={stats}
            boards={[
              {
                id: "status", label: "Status", lane: (row) => row.status,
                lanes: PROSPECT_STATUSES.map((status) => ({ id: status.id, label: status.label, droppable: status.id !== "converted" })),
                onMove: (rows, lane) => patch(rows, { status: lane }),
              },
              {
                id: "owner", label: "Owner", lane: (row) => row.owner_id ?? "",
                lanes: [{ id: "", label: "No owner", droppable: false }, ...staff.map((member) => ({ id: member.id, label: member.full_name || member.email || "Staff" }))],
                onMove: (rows, lane) => patch(rows, { owner_id: lane }),
              },
            ]}
            dates={[{ id: "added", label: "Added", get: (row) => row.created_at }, { id: "contacted", label: "Last contacted", get: (row) => row.last_contacted_at ?? null }]}
            map={{ getLocation: (row) => ({ lat: row.lat, lng: row.lng, address: joinAddress(row.address, row.city, row.state, row.zip) }) }}
            actions={actions}
            empty={<EmptyNotice icon={Building2} title="No prospects yet">Use Find businesses to search an area (for example &ldquo;restaurants in Mesa, AZ&rdquo;), import a CSV, or add one by hand.</EmptyNotice>}
            preview={(row) => <ProspectPreview prospect={row} staffName={staffName} onSaveNotes={async (notes) => { await patch([row], { notes }); }} />}
            previewActions={(row, close) => (
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => { close(); setEditing(row); }}>Edit</Button>
                {row.opportunity_id ? (
                  <Button size="sm" asChild><Link href={`/admin/pipeline/${row.opportunity_id}`}><ExternalLink className="h-3.5 w-3.5" /> Open opportunity</Link></Button>
                ) : (
                  <Button size="sm" onClick={async () => { try { setMessage(await convert([row])); } catch (err) { setMessage({ text: errorMessage(err), error: true }); } }}><Send className="h-3.5 w-3.5" /> Add to pipeline</Button>
                )}
              </div>
            )}
          />
        </>
      )}

      <ProspectDialog open={editing !== null} prospect={editing === "new" ? null : editing} onOpenChange={(open) => !open && setEditing(null)} onSaved={(saved, note) => { merge(saved); setEditing(null); if (note) setMessage({ text: note }); }} onMissing={() => setMissing(true)} />
      <ImportDialog open={importOpen} onOpenChange={setImportOpen} onImported={async (note) => { setImportOpen(false); setMessage({ text: note }); await data.reload(); }} />
      <FinderSheet open={findOpen} onOpenChange={setFindOpen} configured={placesConfigured} onAdded={async (note) => { setMessage({ text: note }); await data.reload(); }} />
    </>
  );
}

function StatusPill({ status }: { status: string }) {
  const meta = prospectStatusMeta(status);
  return <span className={cn("whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium", meta.tone)}>{meta.label}</span>;
}

function ProspectPreview({ prospect, staffName, onSaveNotes }: { prospect: Prospect; staffName: (id: string | null) => string | null; onSaveNotes: (notes: string) => Promise<void> }) {
  const [notes, setNotes] = useState(prospect.notes ?? "");
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  useEffect(() => {
    setNotes(prospect.notes ?? "");
    setState("idle");
  }, [prospect.id, prospect.notes]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <StatusPill status={prospect.status} />
        {prospect.category && <Badge variant="outline">{prospect.category}</Badge>}
        {prospect.rating ? <span className="flex items-center gap-1 text-xs text-muted-foreground"><Star className="h-3 w-3 fill-amber-400 text-amber-400" />{prospect.rating} · {prospect.review_count ?? 0} reviews</span> : null}
      </div>
      <DetailList rows={[
        ["Contact", prospect.contact_name],
        ["Email", prospect.email ? <a className="underline" href={`mailto:${prospect.email}`}>{prospect.email}</a> : null],
        ["Phone", prospect.phone ? <a className="flex items-center gap-1 underline" href={`tel:${prospect.phone}`}><Phone className="h-3 w-3" />{prospect.phone}</a> : null],
        ["Website", prospect.website ? <a className="flex items-center gap-1 underline" href={prospect.website} target="_blank" rel="noreferrer"><Globe className="h-3 w-3" />{prospect.website.replace(/^https?:\/\//, "")}</a> : null],
        ["Address", joinAddress(prospect.address, prospect.city, prospect.state, prospect.zip) || null],
        ["Owner", staffName(prospect.owner_id)],
        ["Source", SOURCE_LABEL[prospect.source] ?? prospect.source],
        ["Last contacted", prospect.last_contacted_at ? new Date(prospect.last_contacted_at).toLocaleDateString() : null],
        ["Added", new Date(prospect.created_at).toLocaleDateString()],
      ]} />
      <FieldLabel label="Notes">
        <Textarea value={notes} rows={5} onChange={(event) => { setNotes(event.target.value); setState("idle"); }} placeholder="What they print, who decides, when to follow up..." />
      </FieldLabel>
      <div className="flex items-center gap-2">
        <Button size="sm" variant="outline" disabled={state === "saving" || notes === (prospect.notes ?? "")} onClick={async () => {
          setState("saving");
          try { await onSaveNotes(notes); setState("saved"); } catch { setState("error"); }
        }}>{state === "saving" ? "Saving..." : "Save notes"}</Button>
        {state === "saved" && <span className="text-xs text-emerald-600 dark:text-emerald-300">Saved.</span>}
        {state === "error" && <span className="text-xs text-red-600 dark:text-red-300">Couldn&apos;t save.</span>}
      </div>
    </div>
  );
}

const EMPTY_FORM = { business_name: "", contact_name: "", email: "", phone: "", website: "", address: "", city: "", state: "", zip: "", category: "", notes: "" };

function ProspectDialog({ open, prospect, onOpenChange, onSaved, onMissing }: { open: boolean; prospect: Prospect | null; onOpenChange: (open: boolean) => void; onSaved: (rows: Prospect[], note?: string) => void; onMissing: () => void }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setMessage(null);
    setForm(prospect ? Object.fromEntries(Object.keys(EMPTY_FORM).map((key) => [key, String((prospect as Record<string, unknown>)[key] ?? "")])) as typeof EMPTY_FORM : EMPTY_FORM);
  }, [open, prospect]);

  async function save() {
    setSaving(true);
    setMessage(null);
    try {
      if (prospect) {
        const { notes, ...contact } = form;
        const result = await adminApi<{ prospects: Prospect[] }>("/api/admin/prospects", { method: "PATCH", json: { ids: [prospect.id], ...contact, notes } });
        onSaved(result.prospects);
      } else {
        const result = await adminApi<{ prospects: Prospect[]; added: number; message?: string }>("/api/admin/prospects", { method: "POST", json: { prospect: form } });
        if (!result.added) {
          setMessage(result.message ?? "That business is already in your prospects.");
          return;
        }
        onSaved(result.prospects, "Prospect added.");
      }
    } catch (err) {
      if (isNeedsMigration(err)) onMissing();
      setMessage(errorMessage(err, "Couldn't save the prospect."));
    } finally {
      setSaving(false);
    }
  }

  const field = (key: keyof typeof EMPTY_FORM, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <FieldLabel label={label}><Input value={form[key]} onChange={(event) => setForm({ ...form, [key]: event.target.value })} {...props} /></FieldLabel>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{prospect ? "Edit prospect" : "Add prospect"}</DialogTitle>
          <DialogDescription>Only the business name is required.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">{field("business_name", "Business name", { maxLength: 200 })}</div>
          {field("contact_name", "Contact")}
          {field("category", "Category", { placeholder: "e.g. Restaurant" })}
          {field("email", "Email", { type: "email" })}
          {field("phone", "Phone", { type: "tel" })}
          <div className="sm:col-span-2">{field("website", "Website")}</div>
          <div className="sm:col-span-2">{field("address", "Street address")}</div>
          {field("city", "City")}
          <div className="grid grid-cols-2 gap-3">{field("state", "State")}{field("zip", "Zip")}</div>
          <div className="sm:col-span-2"><FieldLabel label="Notes"><Textarea value={form.notes} rows={3} onChange={(event) => setForm({ ...form, notes: event.target.value })} /></FieldLabel></div>
        </div>
        {message && <p className="text-sm text-red-600 dark:text-red-300">{message}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={() => void save()} disabled={saving || !form.business_name.trim()}>{saving ? "Saving..." : prospect ? "Save" : "Add prospect"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ImportDialog({ open, onOpenChange, onImported }: { open: boolean; onOpenChange: (open: boolean) => void; onImported: (note: string) => Promise<void> }) {
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const parsed = useMemo(() => (text.trim() ? prospectsFromCsv(text) : null), [text]);

  useEffect(() => {
    if (open) {
      setText("");
      setMessage(null);
    }
  }, [open]);

  async function upload() {
    if (!parsed?.prospects.length) return;
    setSaving(true);
    setMessage(null);
    try {
      let added = 0;
      let skipped = parsed.skipped;
      for (let index = 0; index < parsed.prospects.length; index += 500) {
        const result = await adminApi<{ added: number; skipped: number }>("/api/admin/prospects", { method: "POST", json: { prospects: parsed.prospects.slice(index, index + 500), source: "import" } });
        added += result.added;
        skipped += result.skipped;
      }
      await onImported(`Imported ${added} prospect${added === 1 ? "" : "s"}${skipped ? `, skipped ${skipped} (blank or already saved)` : ""}.`);
    } catch (err) {
      setMessage(errorMessage(err, "Couldn't import."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Import prospects from CSV</DialogTitle>
          <DialogDescription>The first row must be headers. Recognized columns: Business / Company, Contact, Email, Phone, Website, Address, City, State, Zip, Category, Notes. Businesses already saved are skipped.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <Input type="file" accept=".csv,text/csv" onChange={async (event) => { const file = event.target.files?.[0]; if (file) setText(await file.text()); }} />
          <Textarea value={text} onChange={(event) => setText(event.target.value)} rows={8} className="font-mono text-xs" placeholder={"Company,Contact,Email,Phone,City,State\nSunrise Dental,Dr. Lee,lee@example.com,480-555-0100,Mesa,AZ"} />
          {parsed && (
            <div className="rounded-lg border bg-muted/30 p-3 text-sm">
              {parsed.prospects.length ? `${parsed.prospects.length} prospect${parsed.prospects.length === 1 ? "" : "s"} ready` : "No rows with a business name"}{parsed.skipped ? `, ${parsed.skipped} skipped` : ""}. Columns used: {parsed.columns.join(", ") || "none"}.
            </div>
          )}
          {message && <p className="text-sm text-red-600 dark:text-red-300">{message}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={() => void upload()} disabled={saving || !parsed?.prospects.length}>{saving ? "Importing..." : "Import"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function FinderSheet({ open, onOpenChange, configured, onAdded }: { open: boolean; onOpenChange: (open: boolean) => void; configured: boolean; onAdded: (note: string) => Promise<void> }) {
  const [query, setQuery] = useState("");
  const [location, setLocation] = useState("");
  const [results, setResults] = useState<FoundBusiness[]>([]);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [searching, setSearching] = useState(false);
  const [adding, setAdding] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);

  async function search() {
    setSearching(true);
    setMessage(null);
    try {
      const result = await adminApi<{ results: FoundBusiness[] }>("/api/admin/prospects/find", { method: "POST", json: { query, location } });
      setResults(result.results);
      setPicked(new Set(result.results.map((item, index) => (item.saved ? -1 : index)).filter((index) => index >= 0)));
      if (!result.results.length) setMessage({ text: "No open businesses matched. Try a broader search." });
    } catch (err) {
      setMessage({ text: errorMessage(err, "Search failed."), error: true });
    } finally {
      setSearching(false);
    }
  }

  async function add() {
    const chosen = results.filter((_, index) => picked.has(index));
    if (!chosen.length) return;
    setAdding(true);
    try {
      const result = await adminApi<{ added: number }>("/api/admin/prospects", { method: "POST", json: { prospects: chosen.map(({ saved: _saved, ...rest }) => rest), source: "google_places" } });
      setResults((items) => items.map((item, index) => (picked.has(index) ? { ...item, saved: true } : item)));
      setPicked(new Set());
      await onAdded(`Added ${result.added} business${result.added === 1 ? "" : "es"} from Google Places.`);
      setMessage({ text: `Added ${result.added}.` });
    } catch (err) {
      setMessage({ text: errorMessage(err, "Couldn't add them."), error: true });
    } finally {
      setAdding(false);
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="overflow-y-auto sm:max-w-[44rem]">
        <SheetHeader>
          <SheetTitle>Find businesses</SheetTitle>
          <SheetDescription>Search Google Places for businesses that buy print, then add the ones you want as prospects. Each search is a billed Google Maps Platform request.</SheetDescription>
        </SheetHeader>
        {!configured ? (
          <div className="mt-6 rounded-lg border border-amber-500/40 bg-amber-500/5 p-4 text-sm">
            <div className="font-medium">Business search isn&apos;t set up</div>
            <p className="mt-1 text-muted-foreground">Add <code className="rounded bg-muted px-1 text-xs">GOOGLE_PLACES_API_KEY</code> (a Google Maps Platform key with the Places API (New) enabled) to the server environment. Until then, import a CSV or add prospects by hand.</p>
          </div>
        ) : (
          <div className="mt-6 space-y-4">
            <form className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]" onSubmit={(event) => { event.preventDefault(); void search(); }}>
              <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="What: dentists, gyms..." maxLength={120} />
              <Input value={location} onChange={(event) => setLocation(event.target.value)} placeholder="Where: Mesa, AZ" maxLength={120} />
              <Button type="submit" disabled={searching || !query.trim()}>{searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />} Search</Button>
            </form>
            <div className="flex flex-wrap gap-1.5">
              {FINDER_SUGGESTIONS.map((suggestion) => <button key={suggestion} type="button" onClick={() => setQuery(suggestion)} className="rounded-full border px-2.5 py-0.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground">{suggestion}</button>)}
            </div>
            {message && <p className={cn("text-sm", message.error ? "text-red-600 dark:text-red-300" : "text-muted-foreground")}>{message.text}</p>}
            {results.length > 0 && (
              <>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">{results.length} found · {picked.size} picked</span>
                  <Button size="sm" onClick={() => void add()} disabled={adding || !picked.size}>{adding ? "Adding..." : `Add ${picked.size || ""} as prospects`}</Button>
                </div>
                <ul className="divide-y rounded-xl border">
                  {results.map((result, index) => (
                    <li key={result.place_id ?? index} className="flex items-start gap-3 p-3">
                      <Checkbox className="mt-1" disabled={result.saved} checked={picked.has(index)} onCheckedChange={(value) => setPicked((current) => { const next = new Set(current); if (value === true) next.add(index); else next.delete(index); return next; })} />
                      <div className="min-w-0 flex-1 text-sm">
                        <div className="flex flex-wrap items-center gap-2 font-medium">{result.business_name}{result.saved && <Badge variant="secondary">Saved</Badge>}</div>
                        <div className="text-xs text-muted-foreground">{[result.category, joinAddress(result.address, result.city, result.state, result.zip)].filter(Boolean).join(" · ")}</div>
                        <div className="mt-0.5 flex flex-wrap gap-3 text-xs text-muted-foreground">
                          {result.phone && <span>{result.phone}</span>}
                          {result.website && <a className="underline" href={result.website} target="_blank" rel="noreferrer">{result.website.replace(/^https?:\/\//, "")}</a>}
                          {result.rating ? <span className="flex items-center gap-0.5"><Star className="h-3 w-3 fill-amber-400 text-amber-400" />{result.rating} ({result.review_count ?? 0})</span> : null}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
