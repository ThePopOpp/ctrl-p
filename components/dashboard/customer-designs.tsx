"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Copy, ExternalLink, Loader2, Palette, Pencil, PenTool, Search, ShoppingCart, Trash2, X } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ReorderButton } from "@/components/dashboard/customer-reorder";
import {
  CustomerShell,
  DesignPreview,
  EmptyState,
  ErrorBanner,
  PageHeader,
  SkeletonRows,
  StatusBadge,
  customerFetch,
  fmtDate,
  useCustomerPage,
  type CustomerDesignDraft,
} from "@/components/dashboard/customer-shell";

const FROZEN = new Set(["ordered", "in_production"]);

const TABS: { value: string; label: string; match: (d: CustomerDesignDraft) => boolean }[] = [
  { value: "all", label: "All", match: (d) => d.status !== "archived" },
  { value: "draft", label: "Drafts", match: (d) => !d.status || d.status === "draft" },
  { value: "review", label: "Ready for review", match: (d) => d.status === "ready_for_review" },
  { value: "ordered", label: "Ordered", match: (d) => FROZEN.has(String(d.status)) },
  { value: "archived", label: "Archived", match: (d) => d.status === "archived" },
];

export function CustomerDesigns() {
  const { data, getToken, shellProps } = useCustomerPage("Designs");
  const [drafts, setDrafts] = useState<CustomerDesignDraft[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [tab, setTab] = useState("all");
  const [query, setQuery] = useState("");
  const [toast, setToast] = useState("");

  const load = useCallback(async () => {
    setLoadError("");
    try {
      const res = await customerFetch<{ drafts: CustomerDesignDraft[] }>(getToken, "/api/dashboard/customer/design-drafts");
      setDrafts(res.drafts ?? []);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Could not load your designs.");
    }
  }, [getToken]);

  useEffect(() => {
    if (data) load();
  }, [data, load]);

  function flash(msg: string) {
    setToast(msg);
    window.setTimeout(() => setToast(""), 3500);
  }

  const visible = useMemo(() => {
    const t = TABS.find((x) => x.value === tab) ?? TABS[0];
    const needle = query.trim().toLowerCase();
    return (drafts ?? []).filter((d) => t.match(d) && (!needle || [d.title, d.product_label, d.products?.name].some((v) => String(v || "").toLowerCase().includes(needle))));
  }, [drafts, tab, query]);

  const counts = useMemo(() => Object.fromEntries(TABS.map((t) => [t.value, (drafts ?? []).filter(t.match).length])), [drafts]);

  return (
    <CustomerShell {...shellProps} searchQuery={query} onSearchChange={setQuery} searchPlaceholder="Search designs...">
      {toast && <div role="status" className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-xl border bg-card px-5 py-3 text-sm shadow-xl">{toast}</div>}
      {data && (
        <>
          <PageHeader
            title="Designs"
            description="Designs you've saved in the designer. Open one to keep editing, make a copy to try a variation, or order it."
            actions={
              <>
                <Button variant="outline" asChild><a href="/dashboard/customer/design-systems"><Palette className="h-4 w-4" />Design systems</a></Button>
                <Button asChild><a href="/designer.html"><PenTool className="h-4 w-4" />Start a design</a></Button>
              </>
            }
          />

          <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter designs">
              {TABS.map((t) => (
                <button
                  key={t.value}
                  type="button"
                  role="tab"
                  aria-selected={tab === t.value}
                  onClick={() => setTab(t.value)}
                  className={cn("h-8 rounded-full border px-3 text-xs", tab === t.value ? "border-primary bg-primary/15 font-medium" : "text-muted-foreground hover:bg-accent")}
                >
                  {t.label}{drafts && <span className="ml-1 text-muted-foreground">{counts[t.value] ?? 0}</span>}
                </button>
              ))}
            </div>
            <div className="relative sm:ml-auto md:hidden">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input className="pl-9" placeholder="Search designs..." value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search designs" />
            </div>
          </div>

          {loadError && <ErrorBanner text={loadError} onRetry={load} />}
          {!drafts && !loadError && <SkeletonRows rows={4} />}

          {drafts && (
            visible.length ? (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                {visible.map((d) => (
                  <DesignCard
                    key={d.id}
                    draft={d}
                    getToken={getToken}
                    onRenamed={(next) => setDrafts((prev) => (prev ?? []).map((x) => (x.id === next.id ? { ...x, ...next } : x)))}
                    onDuplicated={(copy) => { setDrafts((prev) => [copy, ...(prev ?? [])]); setTab("all"); flash(`Made a copy: ${copy.title}`); }}
                    onDeleted={(id) => { setDrafts((prev) => (prev ?? []).filter((x) => x.id !== id)); flash("Design deleted."); }}
                    onError={flash}
                  />
                ))}
              </div>
            ) : (
              <EmptyState text={drafts.length ? "No designs match." : "You haven't saved any designs yet. Start one in the designer and use Save to keep it here."} />
            )
          )}
        </>
      )}
    </CustomerShell>
  );
}

function DesignCard({
  draft, getToken, onRenamed, onDuplicated, onDeleted, onError,
}: {
  draft: CustomerDesignDraft;
  getToken: () => Promise<string | null>;
  onRenamed: (d: CustomerDesignDraft) => void;
  onDuplicated: (d: CustomerDesignDraft) => void;
  onDeleted: (id: string) => void;
  onError: (msg: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(draft.title || "");
  const [busy, setBusy] = useState<"" | "rename" | "copy" | "delete">("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const frozen = FROZEN.has(String(draft.status));
  const productName = draft.products?.name || draft.product_label || "Custom design";

  async function rename() {
    const next = title.trim();
    if (!next || next === draft.title) { setEditing(false); setTitle(draft.title || ""); return; }
    setBusy("rename");
    try {
      const res = await customerFetch<{ draft: CustomerDesignDraft }>(getToken, `/api/dashboard/customer/design-drafts/${draft.id}`, { method: "PATCH", body: JSON.stringify({ title: next }) });
      onRenamed(res.draft);
      setEditing(false);
    } catch (e) {
      onError(e instanceof Error ? e.message : "Could not rename.");
    } finally {
      setBusy("");
    }
  }

  async function duplicate() {
    setBusy("copy");
    try {
      const res = await customerFetch<{ draft: CustomerDesignDraft }>(getToken, `/api/dashboard/customer/design-drafts/${draft.id}/duplicate`, { method: "POST" });
      onDuplicated(res.draft);
    } catch (e) {
      onError(e instanceof Error ? e.message : "Could not copy this design.");
    } finally {
      setBusy("");
    }
  }

  async function remove() {
    setBusy("delete");
    try {
      await customerFetch(getToken, `/api/dashboard/customer/design-drafts?id=${encodeURIComponent(draft.id)}`, { method: "DELETE" });
      onDeleted(draft.id);
    } catch (e) {
      onError(e instanceof Error ? e.message : "Could not delete.");
      setBusy("");
    }
  }

  return (
    <Card className="flex flex-col overflow-hidden">
      <a href={`/designer.html?draft=${draft.id}`} className="block border-b" title="Open in designer">
        <DesignPreview draft={draft} className="aspect-[4/3] w-full" />
      </a>
      <CardContent className="flex flex-1 flex-col gap-2 p-3">
        {editing ? (
          <form className="flex gap-1" onSubmit={(e) => { e.preventDefault(); rename(); }}>
            <Input autoFocus value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} className="h-8 text-sm" aria-label="Design name"
              onKeyDown={(e) => { if (e.key === "Escape") { setEditing(false); setTitle(draft.title || ""); } }} />
            <Button type="submit" size="icon" className="h-8 w-8 shrink-0" disabled={busy === "rename"} aria-label="Save name">
              {busy === "rename" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
            </Button>
            <Button type="button" size="icon" variant="ghost" className="h-8 w-8 shrink-0" onClick={() => { setEditing(false); setTitle(draft.title || ""); }} aria-label="Cancel rename">
              <X className="h-3.5 w-3.5" />
            </Button>
          </form>
        ) : (
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate font-medium" title={draft.title || undefined}>{draft.title || "Untitled design"}</div>
              <div className="truncate text-xs text-muted-foreground">{productName}</div>
            </div>
            <button type="button" onClick={() => setEditing(true)} className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground" aria-label="Rename design" title="Rename">
              <Pencil className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>Saved {fmtDate(draft.last_saved_at || draft.created_at)}</span>
          <StatusBadge value={draft.status || "draft"} />
        </div>
        {frozen && <p className="text-[11px] text-muted-foreground">On an order: editing it saves a new copy, so your order keeps this version.</p>}

        <div className="mt-auto flex flex-wrap gap-1.5 pt-1">
          <Button size="sm" className="h-8 flex-1 text-xs" asChild>
            <a href={`/designer.html?draft=${draft.id}`}><ExternalLink className="h-3.5 w-3.5" />Open in designer</a>
          </Button>
          {frozen && draft.order_id ? (
            <ReorderButton orderId={draft.order_id} orderRef="your previous order" getToken={getToken} label="Order again" className="h-8 text-xs" />
          ) : (
            <Button size="sm" variant="outline" className="h-8 text-xs" asChild title="Choose size and quantity in the designer, then add to cart">
              <a href={`/designer.html?draft=${draft.id}`}><ShoppingCart className="h-3.5 w-3.5" />Order</a>
            </Button>
          )}
        </div>
        <div className="flex gap-1.5">
          <Button size="sm" variant="ghost" className="h-7 flex-1 text-xs" disabled={!!busy} onClick={duplicate}>
            {busy === "copy" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Copy className="h-3.5 w-3.5" />}Duplicate
          </Button>
          {confirmDelete ? (
            <>
              <Button size="sm" variant="destructive" className="h-7 text-xs" disabled={busy === "delete"} onClick={remove}>
                {busy === "delete" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Delete"}
              </Button>
              <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setConfirmDelete(false)}>Keep</Button>
            </>
          ) : (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 flex-1 text-xs text-red-600 hover:text-red-700 dark:text-red-400"
              disabled={!!busy || frozen}
              title={frozen ? "Designs on an order can't be deleted" : "Delete design"}
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 className="h-3.5 w-3.5" />Delete
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
