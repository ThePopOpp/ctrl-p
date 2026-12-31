"use client";

import { useEffect, useMemo, useState } from "react";
import { Archive, Bot, BookOpenText, CheckCircle2, EyeOff, Pencil, Plus, Trash2 } from "lucide-react";

import { CollectionView, useCollectionData, type CollectionAction, type CollectionColumn } from "@/components/admin/collection/collection-view";
import { DetailList, IconTile } from "@/components/admin/collection/kit";
import { AdminShell } from "@/components/admin/shell/admin-shell";
import { EmptyNotice, FieldLabel, NativeSelect, NeedsMigrationNotice, ToolHeader, errorMessage, isNeedsMigration } from "@/components/admin/tools/tool-ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { ARTICLE_STATUSES, KNOWLEDGE_CATEGORIES, excerpt, type KnowledgeArticle } from "@/lib/admin/knowledge/knowledge";
import { adminApi, NeedsMigrationError } from "@/lib/admin/tools/client";
import { cn } from "@/lib/utils";

// Admin -> Knowledge (ported from Redial's Knowledge, which is read-only
// developer docs; here staff write the shop's answers): pricing rules,
// turnaround, file setup, shipping, policies and how-tos. Published articles
// marked "Agent can read" are meant for the admin agent and the MCP.

const STATUS_TONE: Record<string, string> = {
  draft: "bg-muted text-muted-foreground",
  published: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  archived: "bg-slate-500/15 text-slate-600 dark:text-slate-300",
};

const when = (value: string) => new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

export function AdminKnowledge() {
  return <AdminShell crumb={["Knowledge"]}>{() => <KnowledgeBody />}</AdminShell>;
}

function KnowledgeBody() {
  const [missing, setMissing] = useState(false);
  const [editing, setEditing] = useState<KnowledgeArticle | "new" | null>(null);
  const data = useCollectionData<KnowledgeArticle>(async () => {
    try {
      const result = await adminApi<{ articles: KnowledgeArticle[] }>("/api/admin/knowledge");
      setMissing(false);
      return result.articles;
    } catch (err) {
      if (err instanceof NeedsMigrationError) setMissing(true);
      throw err;
    }
  });

  const categories = useMemo(() => Array.from(new Set([...KNOWLEDGE_CATEGORIES, ...data.items.map((article) => article.category)])).sort(), [data.items]);

  async function patch(rows: KnowledgeArticle[], changes: Record<string, unknown>) {
    const updated = await Promise.all(rows.map((row) => adminApi<{ article: KnowledgeArticle }>(`/api/admin/knowledge?id=${row.id}`, { method: "PATCH", json: changes })));
    const byId = new Map(updated.map(({ article }) => [article.id, article]));
    data.setItems((items) => items.map((item) => byId.get(item.id) ?? item));
    return `Updated ${rows.length} article${rows.length === 1 ? "" : "s"}.`;
  }

  const columns: CollectionColumn<KnowledgeArticle>[] = [
    { id: "title", label: "Title", cell: (article) => article.title, sort: (article) => article.title.toLowerCase() },
    { id: "category", label: "Category", cell: (article) => article.category, sort: (article) => article.category },
    { id: "status", label: "Status", cell: (article) => <StatusPill status={article.status} />, sort: (article) => article.status },
    { id: "agent", label: "Agent", cell: (article) => (article.agent_visible ? "Can read" : "Hidden"), sort: (article) => (article.agent_visible ? 1 : 0) },
    { id: "tags", label: "Tags", cell: (article) => article.tags.join(", ") || <span className="text-muted-foreground">—</span> },
    { id: "updated", label: "Updated", cell: (article) => when(article.updated_at), sort: (article) => article.updated_at },
  ];

  const actions: CollectionAction<KnowledgeArticle>[] = [
    { label: "Edit", icon: Pencil, single: true, run: (rows) => { setEditing(rows[0]); } },
    { label: "Publish", icon: CheckCircle2, show: (rows) => rows.some((row) => row.status !== "published"), run: (rows) => patch(rows, { status: "published" }) },
    { label: "Category", icon: BookOpenText, options: categories.map((category) => ({ value: category, label: category })), pick: (rows, value) => patch(rows, { category: value }) },
    { label: "Hide from agent", icon: EyeOff, more: true, show: (rows) => rows.some((row) => row.agent_visible), run: (rows) => patch(rows, { agent_visible: false }) },
    { label: "Let agent read", icon: Bot, more: true, show: (rows) => rows.some((row) => !row.agent_visible), run: (rows) => patch(rows, { agent_visible: true }) },
    { label: "Archive", icon: Archive, more: true, run: (rows) => patch(rows, { status: "archived" }) },
    {
      label: "Delete", icon: Trash2, destructive: true, more: true,
      confirm: { title: (rows) => `Delete ${rows.length} article${rows.length === 1 ? "" : "s"}?`, description: "This can't be undone. Archive keeps them instead.", confirmLabel: "Delete" },
      run: async (rows) => {
        await Promise.all(rows.map((row) => adminApi(`/api/admin/knowledge?id=${row.id}`, { method: "DELETE" })));
        const gone = new Set(rows.map((row) => row.id));
        data.setItems((items) => items.filter((item) => !gone.has(item.id)));
        return "Deleted.";
      },
    },
  ];

  const published = data.items.filter((article) => article.status === "published").length;
  const forAgent = data.items.filter((article) => article.status === "published" && article.agent_visible).length;

  return (
    <>
      <ToolHeader
        title="Knowledge"
        description={<>The shop&apos;s answers in one place: pricing rules, turnaround, file setup, shipping, policies and how-tos. Published articles marked &ldquo;Agent can read&rdquo; are what the admin agent and the Ctrl+P MCP should rely on.{data.items.length ? ` ${published} published, ${forAgent} readable by the agent.` : ""}</>}
        actions={<Button onClick={() => setEditing("new")} disabled={missing}><Plus className="h-4 w-4" /> New article</Button>}
      />
      {missing ? <NeedsMigrationNotice tool="Knowledge" /> : (
        <CollectionView<KnowledgeArticle>
          {...data.collection}
          storageKey="admin-knowledge"
          noun={["article", "articles"]}
          views={["list", "table", "cards"]}
          getId={(article) => article.id}
          title={(article) => article.title}
          subtitle={(article) => excerpt(article.body, 140) || "No text yet."}
          media={() => <IconTile icon={BookOpenText} />}
          badge={(article) => <StatusPill status={article.status} />}
          meta={(article) => <span className="text-[11px] text-muted-foreground">{article.category}{article.agent_visible ? "" : " · hidden from agent"}</span>}
          searchText={(article) => [article.title, article.category, article.tags.join(" "), article.body].join(" ")}
          columns={columns}
          defaultSort={{ id: "title", dir: "asc" }}
          filters={[
            ...ARTICLE_STATUSES.map((status) => ({ id: `s-${status.id}`, label: status.label, group: "Status", test: (article: KnowledgeArticle) => article.status === status.id })),
            ...categories.map((category) => ({ id: `c-${category}`, label: category, group: "Category", test: (article: KnowledgeArticle) => article.category === category })),
            { id: "agent", label: "Agent can read", test: (article) => article.status === "published" && article.agent_visible },
          ]}
          actions={actions}
          empty={<EmptyNotice icon={BookOpenText} title="No articles yet">Start with the questions customers ask most: turnaround times, file setup, shipping and pickup, and your refund policy.</EmptyNotice>}
          preview={(article) => (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2"><StatusPill status={article.status} />{article.tags.map((tag) => <Badge key={tag} variant="outline">{tag}</Badge>)}</div>
              <div className="whitespace-pre-wrap rounded-xl border bg-muted/20 p-4 text-sm leading-6">{article.body || <span className="text-muted-foreground">No text yet.</span>}</div>
              <DetailList rows={[["Category", article.category], ["Agent", article.agent_visible ? "Can read (when published)" : "Hidden"], ["Slug", article.slug], ["Updated", when(article.updated_at)]]} />
            </div>
          )}
          previewActions={(article, close) => <Button size="sm" onClick={() => { close(); setEditing(article); }}><Pencil className="h-3.5 w-3.5" /> Edit</Button>}
        />
      )}
      <ArticleEditor
        open={editing !== null}
        article={editing === "new" ? null : editing}
        categories={categories}
        onOpenChange={(open) => !open && setEditing(null)}
        onSaved={(article) => {
          data.setItems((items) => (items.some((item) => item.id === article.id) ? items.map((item) => (item.id === article.id ? article : item)) : [article, ...items]));
          setEditing(null);
        }}
        onMissing={() => setMissing(true)}
      />
    </>
  );
}

function StatusPill({ status }: { status: string }) {
  return <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium capitalize", STATUS_TONE[status] ?? STATUS_TONE.draft)}>{status}</span>;
}

function ArticleEditor({ open, article, categories, onOpenChange, onSaved, onMissing }: { open: boolean; article: KnowledgeArticle | null; categories: string[]; onOpenChange: (open: boolean) => void; onSaved: (article: KnowledgeArticle) => void; onMissing: () => void }) {
  const [form, setForm] = useState({ title: "", category: "General", tags: "", status: "draft", agent_visible: true, body: "" });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setMessage(null);
    setForm(article
      ? { title: article.title, category: article.category, tags: article.tags.join(", "), status: article.status, agent_visible: article.agent_visible, body: article.body }
      : { title: "", category: "General", tags: "", status: "draft", agent_visible: true, body: "" });
  }, [open, article]);

  async function save() {
    setSaving(true);
    setMessage(null);
    try {
      const json = { ...form, tags: form.tags };
      const result = article
        ? await adminApi<{ article: KnowledgeArticle }>(`/api/admin/knowledge?id=${article.id}`, { method: "PATCH", json })
        : await adminApi<{ article: KnowledgeArticle }>("/api/admin/knowledge", { method: "POST", json });
      onSaved(result.article);
    } catch (err) {
      if (isNeedsMigration(err)) onMissing();
      setMessage(errorMessage(err, "Couldn't save the article."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="overflow-y-auto sm:max-w-[48rem]">
        <SheetHeader>
          <SheetTitle>{article ? "Edit article" : "New article"}</SheetTitle>
          <SheetDescription>Write it the way you&apos;d answer a customer or a new hire. Plain text or Markdown.</SheetDescription>
        </SheetHeader>
        <div className="mt-6 space-y-4">
          <FieldLabel label="Title"><Input value={form.title} maxLength={200} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="e.g. How we price vinyl banners" /></FieldLabel>
          <div className="grid gap-3 sm:grid-cols-3">
            <FieldLabel label="Category">
              <Input value={form.category} list="knowledge-categories" maxLength={80} onChange={(event) => setForm({ ...form, category: event.target.value })} />
              <datalist id="knowledge-categories">{categories.map((category) => <option key={category} value={category} />)}</datalist>
            </FieldLabel>
            <FieldLabel label="Status"><NativeSelect value={form.status} onChange={(value) => setForm({ ...form, status: value })} options={ARTICLE_STATUSES.map((status) => ({ value: status.id, label: status.label }))} /></FieldLabel>
            <FieldLabel label="Tags" hint="Comma separated"><Input value={form.tags} onChange={(event) => setForm({ ...form, tags: event.target.value })} /></FieldLabel>
          </div>
          <label className="flex items-center gap-2 text-sm"><Checkbox checked={form.agent_visible} onCheckedChange={(value) => setForm({ ...form, agent_visible: value === true })} /> Agent can read this (once published)</label>
          <FieldLabel label="Article"><Textarea value={form.body} rows={18} className="font-mono text-[13px]" onChange={(event) => setForm({ ...form, body: event.target.value })} /></FieldLabel>
          {message && <p className="text-sm text-red-600 dark:text-red-300">{message}</p>}
          <div className="flex gap-2">
            <Button className="flex-1" onClick={() => void save()} disabled={saving || !form.title.trim()}>{saving ? "Saving..." : "Save article"}</Button>
            <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
