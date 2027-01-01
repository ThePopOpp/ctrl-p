"use client";

import { useEffect, useMemo, useState } from "react";
import { Archive, Bot, BookOpenText, CheckCircle2, ClipboardCopy, EyeOff, FileDown, FilePen, Link2, Pencil, Plus, Tag, Tags, Trash2 } from "lucide-react";

import { CollectionView, useCollectionData, type CollectionAction, type CollectionColumn, type CollectionStat } from "@/components/admin/collection/collection-view";
import { DetailList, IconTile } from "@/components/admin/collection/kit";
import { runEach } from "@/components/admin/orders/collection-helpers";
import { AdminShell } from "@/components/admin/shell/admin-shell";
import { EmptyNotice, FieldLabel, NativeSelect, NeedsMigrationNotice, ToolHeader, errorMessage, isNeedsMigration } from "@/components/admin/tools/tool-ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { ARTICLE_STATUSES, KNOWLEDGE_CATEGORIES, excerpt, type KnowledgeArticle } from "@/lib/admin/knowledge/knowledge";
import { addTags, allTags, isThisMonth, plural, removeTags, withinLastDays } from "@/lib/admin/tools/bulk";
import { adminApi, downloadText, NeedsMigrationError } from "@/lib/admin/tools/client";
import { cn } from "@/lib/utils";

// Admin -> Knowledge (ported from Redial's Knowledge, which is read-only
// developer docs; here staff write the shop's answers): pricing rules,
// turnaround, file setup, shipping, policies and how-tos. Published articles
// marked "Agent can read" are meant for the admin agent and the MCP.
// List, table, cards, a board by status, category or agent access, and a
// calendar by last change or creation. No map: articles have no location.

const STATUS_TONE: Record<string, string> = {
  draft: "bg-muted text-muted-foreground",
  published: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  archived: "bg-slate-500/15 text-slate-600 dark:text-slate-300",
};

const SHORT_WORDS = 50;
const when = (value: string) => new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const wordCount = (body: string) => body.trim().split(/\s+/).filter(Boolean).length;
const forAgent = (article: KnowledgeArticle) => article.status === "published" && article.agent_visible;
const articleLink = (article: KnowledgeArticle) => `${window.location.origin}/admin/knowledge?q=${encodeURIComponent(article.slug)}`;
const asMarkdown = (article: KnowledgeArticle) => `# ${article.title}\n\n${article.body.trim()}\n`;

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
  const tags = useMemo(() => allTags(data.items), [data.items]);

  async function patchOne(article: KnowledgeArticle, changes: Record<string, unknown>) {
    const result = await adminApi<{ article: KnowledgeArticle }>(`/api/admin/knowledge?id=${article.id}`, { method: "PATCH", json: changes });
    data.setItems((items) => items.map((item) => (item.id === result.article.id ? result.article : item)));
  }

  /** The same change for every row, one call each; sums up what worked. */
  function patch(rows: KnowledgeArticle[], changes: Record<string, unknown> | ((article: KnowledgeArticle) => Record<string, unknown>)) {
    return runEach(rows, (article) => patchOne(article, typeof changes === "function" ? changes(article) : changes), { verb: "Updated", noun: ["article", "articles"], label: (article) => article.title });
  }

  const columns: CollectionColumn<KnowledgeArticle>[] = [
    { id: "title", label: "Title", cell: (article) => article.title, sort: (article) => article.title.toLowerCase() },
    { id: "category", label: "Category", cell: (article) => article.category, sort: (article) => article.category },
    { id: "status", label: "Status", cell: (article) => <StatusPill status={article.status} />, sort: (article) => article.status },
    { id: "agent", label: "Agent", cell: (article) => (forAgent(article) ? "Can read" : article.agent_visible ? "When published" : "Hidden"), sort: (article) => (forAgent(article) ? 2 : article.agent_visible ? 1 : 0) },
    { id: "tags", label: "Tags", cell: (article) => article.tags.join(", ") || <span className="text-muted-foreground">—</span>, sort: (article) => article.tags.join(", ").toLowerCase() || null },
    { id: "words", label: "Words", className: "tabular-nums", cell: (article) => wordCount(article.body).toLocaleString(), sort: (article) => wordCount(article.body) },
    { id: "created", label: "Created", cell: (article) => when(article.created_at), sort: (article) => article.created_at },
    { id: "updated", label: "Updated", cell: (article) => when(article.updated_at), sort: (article) => article.updated_at },
  ];

  const stats: CollectionStat<KnowledgeArticle>[] = [
    { id: "count", label: "Articles", icon: BookOpenText, value: (shown) => shown.length.toLocaleString(), hint: (shown, all) => (shown.length === all.length ? plural(new Set(all.map((article) => article.category)).size, "category", "categories") : `of ${all.length.toLocaleString()}`) },
    { id: "published", label: "Published", icon: CheckCircle2, tone: "good", filter: "s-published", value: (shown) => shown.filter((article) => article.status === "published").length.toLocaleString(), hint: (shown) => `${shown.filter((article) => article.status === "archived").length} archived` },
    { id: "drafts", label: "Drafts", icon: FilePen, tone: "warn", filter: "s-draft", value: (shown) => shown.filter((article) => article.status === "draft").length.toLocaleString(), hint: (shown) => `${shown.filter((article) => wordCount(article.body) < SHORT_WORDS).length} short or empty` },
    { id: "agent", label: "Agent can read", icon: Bot, filter: "agent", value: (shown) => shown.filter(forAgent).length.toLocaleString(), hint: (shown) => `${shown.filter((article) => isThisMonth(article.updated_at)).length} updated this month` },
  ];

  const actions: CollectionAction<KnowledgeArticle>[] = [
    { label: "Edit", icon: Pencil, single: true, run: (rows) => { setEditing(rows[0]); } },
    { label: "Publish", icon: CheckCircle2, show: (rows) => rows.some((row) => row.status !== "published"), run: (rows) => patch(rows.filter((row) => row.status !== "published"), { status: "published" }) },
    { label: "Back to draft", icon: FilePen, more: true, show: (rows) => rows.some((row) => row.status !== "draft"), run: (rows) => patch(rows.filter((row) => row.status !== "draft"), { status: "draft" }) },
    { label: "Category", icon: BookOpenText, options: categories.map((category) => ({ value: category, label: category })), pick: (rows, value) => patch(rows, { category: value }) },
    { label: "Add tags", icon: Tags, more: true, input: { placeholder: "Tags, comma separated", submit: "Add", suggestions: tags, onSubmit: (rows, value) => patch(rows, (article) => ({ tags: addTags(article.tags, value) })) } },
    {
      label: "Remove tags", icon: Tags, more: true, show: (rows) => rows.some((row) => row.tags.length > 0),
      input: { placeholder: "Tags to remove", submit: "Remove", suggestions: tags, onSubmit: (rows, value) => patch(rows.filter((row) => row.tags.length), (article) => ({ tags: removeTags(article.tags, value) })) },
    },
    { label: "Let agent read", icon: Bot, more: true, show: (rows) => rows.some((row) => !row.agent_visible), run: (rows) => patch(rows.filter((row) => !row.agent_visible), { agent_visible: true }) },
    { label: "Hide from agent", icon: EyeOff, more: true, show: (rows) => rows.some((row) => row.agent_visible), run: (rows) => patch(rows.filter((row) => row.agent_visible), { agent_visible: false }) },
    {
      label: "Copy link", icon: Link2, more: true,
      run: async (rows) => {
        await navigator.clipboard.writeText(rows.map((row) => (rows.length === 1 ? articleLink(row) : `${row.title}: ${articleLink(row)}`)).join("\n"));
        return rows.length === 1 ? "Link copied. It opens Knowledge searched to this article." : `Copied ${rows.length} links, one per line.`;
      },
    },
    {
      label: "Copy text", icon: ClipboardCopy, more: true,
      run: async (rows) => {
        await navigator.clipboard.writeText(rows.map(asMarkdown).join("\n---\n\n"));
        return rows.length === 1 ? "Article text copied." : `Copied ${rows.length} articles as Markdown.`;
      },
    },
    {
      label: "Download Markdown", icon: FileDown, more: true,
      run: (rows) => {
        const name = rows.length === 1 ? rows[0].slug : `knowledge-${new Date().toISOString().slice(0, 10)}`;
        downloadText(`${name}.md`, rows.map(asMarkdown).join("\n---\n\n"), "text/markdown;charset=utf-8");
        return `Downloaded ${plural(rows.length, "article")}.`;
      },
    },
    { label: "Archive", icon: Archive, more: true, show: (rows) => rows.some((row) => row.status !== "archived"), run: (rows) => patch(rows.filter((row) => row.status !== "archived"), { status: "archived" }) },
    {
      label: "Delete", icon: Trash2, destructive: true, more: true,
      confirm: { title: (rows) => `Delete ${plural(rows.length, "article")}?`, description: "This can't be undone. Archive keeps them instead.", confirmLabel: "Delete" },
      run: async (rows) => {
        const gone = new Set<string>();
        const result = await runEach(rows, async (article) => {
          await adminApi(`/api/admin/knowledge?id=${article.id}`, { method: "DELETE" });
          gone.add(article.id);
        }, { verb: "Deleted", noun: ["article", "articles"], label: (article) => article.title });
        data.setItems((items) => items.filter((item) => !gone.has(item.id)));
        return result;
      },
    },
  ];

  const published = data.items.filter((article) => article.status === "published").length;
  const readable = data.items.filter(forAgent).length;

  return (
    <>
      <ToolHeader
        title="Knowledge"
        description={<>The shop&apos;s answers in one place: pricing rules, turnaround, file setup, shipping, policies and how-tos. Published articles marked &ldquo;Agent can read&rdquo; are what the admin agent and the Ctrl+P MCP should rely on.{data.items.length ? ` ${published} published, ${readable} readable by the agent.` : ""}</>}
        actions={<Button onClick={() => setEditing("new")} disabled={missing}><Plus className="h-4 w-4" /> New article</Button>}
      />
      {missing ? <NeedsMigrationNotice tool="Knowledge" /> : (
        <CollectionView<KnowledgeArticle>
          {...data.collection}
          storageKey="admin-knowledge"
          noun={["article", "articles"]}
          getId={(article) => article.id}
          title={(article) => article.title}
          subtitle={(article) => excerpt(article.body, 140) || "No text yet."}
          media={() => <IconTile icon={BookOpenText} />}
          badge={(article) => <><StatusPill status={article.status} />{article.tags.slice(0, 3).map((tag) => <span key={tag} className="rounded-full border px-2 py-0.5 text-[11px] text-muted-foreground">{tag}</span>)}</>}
          meta={(article) => <span className="text-[11px] text-muted-foreground">{article.category} · {plural(wordCount(article.body), "word")}{article.agent_visible ? "" : " · hidden from agent"}</span>}
          searchText={(article) => [article.title, article.slug, article.category, article.tags.join(" "), article.body].join(" ")}
          columns={columns}
          defaultSort={{ id: "title", dir: "asc" }}
          filters={[
            ...ARTICLE_STATUSES.map((status) => ({ id: `s-${status.id}`, label: status.label, group: "Status", test: (article: KnowledgeArticle) => article.status === status.id })),
            ...categories.map((category) => ({ id: `c-${category.replace(/,/g, " ")}`, label: category, group: "Category", test: (article: KnowledgeArticle) => article.category === category })),
            ...tags.map((tag) => ({ id: `t-${tag.toLowerCase()}`, label: tag, group: "Tag", icon: Tag, test: (article: KnowledgeArticle) => article.tags.some((item) => item.toLowerCase() === tag.toLowerCase()) })),
            { id: "agent", label: "Agent can read", group: "Agent", icon: Bot, test: forAgent },
            { id: "agent-hidden", label: "Hidden from agent", group: "Agent", icon: EyeOff, test: (article) => !article.agent_visible },
            { id: "week", label: "Updated in the last 7 days", group: "When", test: (article) => withinLastDays(article.updated_at, 7) },
            { id: "month", label: "Updated this month", group: "When", test: (article) => isThisMonth(article.updated_at) },
            { id: "stale", label: "Not updated in 6 months", group: "When", test: (article) => !withinLastDays(article.updated_at, 182) },
            { id: "short", label: `Short (under ${SHORT_WORDS} words)`, group: "Length", test: (article) => wordCount(article.body) < SHORT_WORDS },
          ]}
          stats={stats}
          boards={[
            {
              id: "status", label: "Status",
              lanes: ARTICLE_STATUSES.map((status) => ({ id: status.id, label: status.label })),
              lane: (article) => article.status,
              onMove: (rows, lane) => patch(rows, { status: lane }),
            },
            {
              id: "category", label: "Category",
              lanes: categories.map((category) => ({ id: category, label: category })),
              lane: (article) => article.category,
              onMove: (rows, lane) => patch(rows, { category: lane }),
            },
            {
              id: "agent", label: "Agent access",
              lanes: [{ id: "read", label: "Agent can read" }, { id: "hidden", label: "Hidden from agent" }],
              lane: (article) => (article.agent_visible ? "read" : "hidden"),
              onMove: (rows, lane) => patch(rows, { agent_visible: lane === "read" }),
            },
          ]}
          dates={[
            { id: "updated", label: "Updated", get: (article) => article.updated_at },
            { id: "created", label: "Created", get: (article) => article.created_at },
          ]}
          actions={actions}
          empty={<EmptyNotice icon={BookOpenText} title="No articles yet">Start with the questions customers ask most: turnaround times, file setup, shipping and pickup, and your refund policy.</EmptyNotice>}
          preview={(article) => (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2"><StatusPill status={article.status} />{article.tags.map((tag) => <Badge key={tag} variant="outline">{tag}</Badge>)}</div>
              <div className="whitespace-pre-wrap rounded-xl border bg-muted/20 p-4 text-sm leading-6">{article.body || <span className="text-muted-foreground">No text yet.</span>}</div>
              <DetailList rows={[["Category", article.category], ["Agent", forAgent(article) ? "Can read" : article.agent_visible ? "Can read once published" : "Hidden"], ["Words", wordCount(article.body).toLocaleString()], ["Slug", article.slug], ["Created", when(article.created_at)], ["Updated", when(article.updated_at)]]} />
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
