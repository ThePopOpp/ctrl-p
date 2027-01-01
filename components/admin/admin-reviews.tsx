"use client";

// Communications -> Reviews (/admin/communications?tab=reviews; /admin/reviews
// redirects there): reviews from the website, Google (Business Profile) and
// the App Store. Synced ones arrive awaiting approval; approved (published)
// reviews appear on the home page and product pages, and a review linked to a
// product shows on that product's page. Sync and replies go through
// /api/admin/reviews/sync and /api/admin/reviews/reply (lib/reviews/sync.ts).

import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  ClipboardPaste,
  Clock,
  Download,
  Eye,
  EyeOff,
  Globe,
  Link2,
  MapPin,
  MessageSquareQuote,
  Pencil,
  Plus,
  RefreshCw,
  Reply,
  Smartphone,
  Star,
  ThumbsUp,
  Trash2,
  type LucideIcon,
} from "lucide-react";

import { getCurrentAdminProfile } from "@/lib/admin/admin-api";
import { parseGoogleReview } from "@/lib/reviews/parse-google";
import { safeUrl, summarizeRatings, toPublicReview, type ReviewRow } from "@/lib/reviews/review-input";
import {
  MANUAL_SOURCES,
  REVIEW_SOURCES,
  REVIEW_STATUS_LABELS,
  reviewSourceGroup,
  reviewSourceLabel,
  reviewStatusOf,
  type ReviewSourceId,
  type ReviewStatus,
} from "@/lib/reviews/sources";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import {
  CollectionView,
  useCollectionData,
  type CollectionAction,
  type CollectionBoard,
  type CollectionColumn,
  type CollectionDate,
  type CollectionFilter,
  type CollectionMessage,
  type CollectionStat,
} from "@/components/admin/collection/collection-view";
import { DetailList } from "@/components/admin/collection/kit";
import { exportCsv, runEach } from "@/components/admin/orders/collection-helpers";
import { AdminShell } from "@/components/admin/shell/admin-shell";
import { ReviewCard, ReviewerAvatar, StarRow, formatReviewDate } from "@/components/reviews/review-list";

type AdminReview = ReviewRow & { status: string; published: boolean };
type ProductOption = { id: string; name: string; slug: string; active: boolean | null };


async function apiFetch(path: string, options?: RequestInit) {
  const session = await getSupabaseBrowserClient()?.auth.getSession();
  const token = session?.data.session?.access_token || "";
  const res = await fetch(path, {
    ...options,
    headers: { "content-type": "application/json", authorization: `Bearer ${token}`, ...(options?.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Request failed");
  return data;
}

const excerpt = (text: string | null, max = 110) => {
  const t = (text || "").replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
};

// ─── Form ───────────────────────────────────────────────────────────────────

type FormState = {
  customer_name: string;
  rating: number;
  review_text: string;
  review_date: string;
  review_date_approximate: boolean;
  owner_response: string;
  owner_response_date: string;
  is_local_guide: boolean;
  reviewer_review_count: string;
  reviewer_photo_url: string;
  reviewer_url: string;
  review_url: string;
  source: string;
  published: boolean;
  featured: boolean;
  product_id: string;
};

function initialForm(review?: AdminReview | null): FormState {
  return {
    customer_name: review?.customer_name ?? "",
    rating: review?.rating ?? 0,
    review_text: review?.review_text ?? "",
    review_date: review?.review_date ?? "",
    review_date_approximate: Boolean(review?.review_date_approximate),
    owner_response: review?.owner_response ?? "",
    owner_response_date: review?.owner_response_date ?? "",
    is_local_guide: Boolean(review?.is_local_guide),
    reviewer_review_count: review?.reviewer_review_count != null ? String(review.reviewer_review_count) : "",
    reviewer_photo_url: review?.reviewer_photo_url ?? "",
    reviewer_url: review?.reviewer_url ?? "",
    review_url: review?.review_url ?? "",
    source: review?.source || "google",
    published: review ? review.published : true,
    featured: Boolean(review?.featured),
    product_id: review?.product_id ?? "",
  };
}

function Label({ children }: { children: React.ReactNode }) {
  return <div className="mb-1.5 text-xs font-medium text-muted-foreground">{children}</div>;
}

function CheckField({ checked, onChange, children }: { checked: boolean; onChange: (value: boolean) => void; children: React.ReactNode }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-sm">
      <Checkbox checked={checked} onCheckedChange={(v) => onChange(v === true)} />
      {children}
    </label>
  );
}

function StarPicker({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  return (
    <div className="flex items-center gap-1" role="radiogroup" aria-label="Star rating">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} star${n === 1 ? "" : "s"}`}
          onClick={() => onChange(n)}
          className="rounded p-0.5 hover:bg-accent"
        >
          <Star className={cn("h-6 w-6", n <= value ? "fill-amber-400 text-amber-400" : "text-zinc-300 dark:text-zinc-600")} />
        </button>
      ))}
      <span className="ml-2 text-sm text-muted-foreground">{value ? `${value} of 5` : "Pick the stars"}</span>
    </div>
  );
}

function ReviewForm({
  initial,
  products,
  onSave,
  onCancel,
}: {
  initial: AdminReview | null;
  products: ProductOption[];
  onSave: (payload: Record<string, unknown>) => Promise<void>;
  onCancel: () => void;
}) {
  const [form, setForm] = useState<FormState>(() => initialForm(initial));
  const [paste, setPaste] = useState("");
  const [pasteOpen, setPasteOpen] = useState(!initial);
  const [notes, setNotes] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));

  function readPaste() {
    if (!paste.trim()) return;
    const p = parseGoogleReview(paste);
    const metaFound = p.isLocalGuide || p.reviewerReviewCount !== null;
    setForm((f) => ({
      ...f,
      customer_name: p.reviewerName ?? f.customer_name,
      rating: p.rating ?? f.rating,
      review_text: p.reviewText || f.review_text,
      review_date: p.reviewDate ?? f.review_date,
      review_date_approximate: p.reviewDate ? p.reviewDateApproximate : f.review_date_approximate,
      owner_response: p.ownerResponse ?? f.owner_response,
      owner_response_date: p.ownerResponseDate ?? f.owner_response_date,
      is_local_guide: metaFound ? p.isLocalGuide : f.is_local_guide,
      reviewer_review_count: p.reviewerReviewCount !== null ? String(p.reviewerReviewCount) : f.reviewer_review_count,
      reviewer_photo_url: p.reviewerPhotoUrl ?? f.reviewer_photo_url,
      reviewer_url: p.reviewerUrl ?? f.reviewer_url,
      review_url: p.reviewUrl ?? f.review_url,
      source: "google",
    }));
    setNotes(p.warnings);
  }

  async function submit() {
    if (!form.customer_name.trim()) return setError("Reviewer name is required.");
    if (form.rating < 1 || form.rating > 5) return setError("Pick the star rating.");
    for (const [key, label] of [["reviewer_photo_url", "Profile photo URL"], ["reviewer_url", "Reviewer profile URL"], ["review_url", "Review link"]] as const) {
      if (form[key].trim() && !safeUrl(form[key].trim())) return setError(`${label} must start with http:// or https://.`);
    }
    if (form.reviewer_review_count.trim() && !/^\d+$/.test(form.reviewer_review_count.trim())) return setError("Reviewer's review count must be a whole number.");
    setSaving(true);
    setError("");
    try {
      await onSave({
        customer_name: form.customer_name.trim(),
        rating: form.rating,
        review_text: form.review_text.trim(),
        review_date: form.review_date || null,
        review_date_approximate: Boolean(form.review_date) && form.review_date_approximate,
        owner_response: form.owner_response.trim() || null,
        owner_response_date: form.owner_response.trim() ? form.owner_response_date || null : null,
        is_local_guide: form.is_local_guide,
        reviewer_review_count: form.reviewer_review_count.trim() ? Number(form.reviewer_review_count.trim()) : null,
        reviewer_photo_url: form.reviewer_photo_url.trim() || null,
        reviewer_url: form.reviewer_url.trim() || null,
        review_url: form.review_url.trim() || null,
        source: form.source,
        published: form.published,
        featured: form.featured,
        product_id: form.product_id || null,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the review.");
    } finally {
      setSaving(false);
    }
  }

  const photo = safeUrl(form.reviewer_photo_url.trim());

  return (
    <div className="space-y-5">
      <div className="rounded-lg border bg-muted/30 p-3">
        <button type="button" className="flex w-full items-center justify-between text-sm font-medium" onClick={() => setPasteOpen((v) => !v)}>
          <span className="flex items-center gap-2"><ClipboardPaste className="h-4 w-4" /> Paste from Google</span>
          <span className="text-xs text-muted-foreground">{pasteOpen ? "Hide" : "Show"}</span>
        </button>
        {pasteOpen && (
          <div className="mt-3 space-y-2">
            <Textarea
              value={paste}
              onChange={(e) => setPaste(e.target.value)}
              placeholder={"Copy one review on Google (name down to the owner's response) and paste it here.\n\nJane Doe\nLocal Guide · 45 reviews\n2 months ago\nGreat banners, ready the same day.\nResponse from the owner 2 months ago\nThanks Jane!"}
              className="min-h-[140px] font-mono text-xs"
            />
            <div className="flex items-center gap-2">
              <Button type="button" size="sm" variant="secondary" onClick={readPaste} disabled={!paste.trim()}>Fill in the form</Button>
              <span className="text-xs text-muted-foreground">Check every field before saving.</span>
            </div>
            {notes.length > 0 && (
              <ul className="space-y-1 rounded-md border border-amber-500/30 bg-amber-500/10 p-2 text-xs text-amber-800 dark:text-amber-200">
                {notes.map((note) => <li key={note}>{note}</li>)}
              </ul>
            )}
          </div>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Label>Reviewer name *</Label>
          <Input value={form.customer_name} onChange={(e) => set("customer_name", e.target.value)} maxLength={120} />
        </div>
        <div className="sm:col-span-2">
          <Label>Rating *</Label>
          <StarPicker value={form.rating} onChange={(v) => set("rating", v)} />
        </div>
        <div>
          <Label>Review date</Label>
          <DatePicker value={form.review_date} onChange={(v) => set("review_date", v)} />
        </div>
        <div className="flex items-end pb-2">
          <CheckField checked={form.review_date_approximate} onChange={(v) => set("review_date_approximate", v)}>Approximate (show month only)</CheckField>
        </div>
        <div className="sm:col-span-2">
          <Label>Review text</Label>
          <Textarea value={form.review_text} onChange={(e) => set("review_text", e.target.value)} maxLength={5000} className="min-h-[110px]" placeholder="Leave empty for a stars-only review" />
        </div>
        <div className="sm:col-span-2">
          <Label>Response from the owner</Label>
          <Textarea value={form.owner_response} onChange={(e) => set("owner_response", e.target.value)} maxLength={5000} placeholder="Optional" />
        </div>
        <div>
          <Label>Response date</Label>
          <DatePicker value={form.owner_response_date} onChange={(v) => set("owner_response_date", v)} disabled={!form.owner_response.trim()} />
        </div>
        <div />
        <div className="flex items-center pb-1">
          <CheckField checked={form.is_local_guide} onChange={(v) => set("is_local_guide", v)}>Local Guide</CheckField>
        </div>
        <div>
          <Label>Reviewer&apos;s review count</Label>
          <Input value={form.reviewer_review_count} onChange={(e) => set("reviewer_review_count", e.target.value)} inputMode="numeric" placeholder="Optional" />
        </div>
        <div className="sm:col-span-2">
          <Label>Profile photo URL</Label>
          <div className="flex items-center gap-2">
            {photo ? <img src={photo} alt="" referrerPolicy="no-referrer" className="h-9 w-9 shrink-0 rounded-full object-cover" /> : null}
            <Input value={form.reviewer_photo_url} onChange={(e) => set("reviewer_photo_url", e.target.value)} placeholder="https://lh3.googleusercontent.com/…" />
          </div>
        </div>
        <div className="sm:col-span-2">
          <Label>Reviewer profile URL</Label>
          <Input value={form.reviewer_url} onChange={(e) => set("reviewer_url", e.target.value)} placeholder="https://www.google.com/maps/contrib/…" />
        </div>
        <div className="sm:col-span-2">
          <Label>Review link</Label>
          <Input value={form.review_url} onChange={(e) => set("review_url", e.target.value)} placeholder="Link to the review on Google (Share → Copy link)" />
        </div>
        <div>
          <Label>Source</Label>
          <Select value={form.source} onValueChange={(v) => set("source", v)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {[...new Set<string>([...MANUAL_SOURCES, form.source])].map((s) => <SelectItem key={s} value={s}>{reviewSourceLabel(s)}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label>Show on product</Label>
          <Select value={form.product_id || "none"} onValueChange={(v) => set("product_id", v === "none" ? "" : v)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Whole shop (no product)</SelectItem>
              {products.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}{p.active === false ? " (inactive)" : ""}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-wrap gap-5 sm:col-span-2">
          <CheckField checked={form.published} onChange={(v) => set("published", v)}>Published</CheckField>
          <CheckField checked={form.featured} onChange={(v) => set("featured", v)}>Featured (shown first)</CheckField>
        </div>
      </div>

      {error && <div className="rounded-lg border bg-background/35 p-3 text-sm text-destructive">{error}</div>}
      <div className="flex gap-2">
        <Button className="flex-1" onClick={submit} disabled={saving}>{saving ? "Saving..." : initial ? "Update review" : "Add review"}</Button>
        <Button variant="outline" onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}

// ─── Page ───────────────────────────────────────────────────────────────────

const STATUS_TONES: Record<ReviewStatus, string> = {
  pending: "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-200",
  approved: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  unapproved: "border-border bg-secondary text-muted-foreground",
  archived: "border-border bg-secondary text-muted-foreground",
};

function StatusBadge({ status }: { status: string | null | undefined }) {
  const s = reviewStatusOf(status);
  return <Badge className={cn("border text-[11px]", STATUS_TONES[s])}>{REVIEW_STATUS_LABELS[s]}</Badge>;
}

function SourceBadge({ source }: { source: string | null }) {
  return <Badge variant="outline" className="text-[11px] font-normal">{reviewSourceLabel(source)}</Badge>;
}

type SourcesStatus = {
  site: { ready: boolean; note: string };
  google: { ready: boolean; note: string; connected: boolean; reviewsAccess: boolean; account: string | null };
  apple: { ready: boolean; note: string; missing: string[] };
  syncReady: boolean;
};
type SyncResult = { source: "google" | "apple"; fetched: number; added: number; updated: number; error?: string };

const INTEGRATIONS_HREF = "/admin/settings?tab=integrations&group=reviews";

function syncSummary(results: SyncResult[]): CollectionMessage {
  if (!results.length) return { text: "No review sources are connected yet." };
  const parts = results.map((r) =>
    r.error ? `${reviewSourceLabel(r.source)}: ${r.error}` : `${reviewSourceLabel(r.source)}: ${r.added} new, ${r.updated} updated`,
  );
  return { text: parts.join(" · "), error: results.some((r) => r.error) };
}

/** Website, Google and App Store: how many reviews each has, and whether it's connected. */
function SourcesStrip({
  reviews,
  status,
  canManage,
}: {
  reviews: AdminReview[];
  status: SourcesStatus | null;
  canManage: boolean;
}) {
  const count = (id: string) => reviews.filter((r) => reviewSourceGroup(r.source) === id).length;
  const cards: { id: ReviewSourceId; icon: LucideIcon; ready: boolean | null; note: string; connect?: string }[] = [
    { id: "site", icon: Globe, ready: true, note: "Customers' reviews from the website, and ones you add here." },
    { id: "google", icon: MapPin, ready: status ? status.google.ready : null, note: status?.google.note ?? "Checking…", connect: "Connect Google reviews" },
    { id: "apple", icon: Smartphone, ready: status ? status.apple.ready : null, note: status?.apple.note ?? "Checking…", connect: "Connect Apple App Store reviews" },
  ];
  return (
    <div className="mb-4 grid gap-2 md:grid-cols-3" aria-label="Review sources">
      {cards.map(({ id, icon: Icon, ready, note, connect }) => {
        const label = REVIEW_SOURCES.find((s) => s.id === id)?.label ?? id;
        return (
          <div key={id} className="flex items-start gap-3 rounded-xl border bg-card p-3">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"><Icon className="h-4 w-4" /></span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-sm font-medium">
                {label}
                <span className="text-xs font-normal text-muted-foreground">{count(id)} {count(id) === 1 ? "review" : "reviews"}</span>
                {ready !== null && (
                  <span className={cn("ml-auto inline-flex items-center gap-1 text-[11px]", ready ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground")}>
                    {ready ? <CheckCircle2 className="h-3 w-3" /> : <Link2 className="h-3 w-3" />}
                    {ready ? (id === "site" ? "On" : "Connected") : "Not connected"}
                  </span>
                )}
              </div>
              {ready === false && connect ? (
                canManage ? (
                  <a href={INTEGRATIONS_HREF} className="mt-1 inline-block text-xs font-medium text-primary underline-offset-2 hover:underline">{connect}</a>
                ) : (
                  <p className="mt-1 text-xs text-muted-foreground">Ask an admin to connect it in Settings → Integrations.</p>
                )
              ) : (
                <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{note}</p>
              )}
            </div>
          </div>
        );
      })}
      {status && !status.syncReady && (status.google.ready || status.apple.ready) && (
        <p className="text-xs text-amber-700 dark:text-amber-300 md:col-span-3">Syncing needs a database update first (the review_sources migration). Ask an admin to apply it.</p>
      )}
    </div>
  );
}

function ReplySheet({
  review,
  onClose,
  onSend,
}: {
  review: AdminReview | null;
  onClose: () => void;
  onSend: (review: AdminReview, text: string) => Promise<CollectionMessage>;
}) {
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    setText(review?.owner_response ?? "");
    setError("");
  }, [review]);
  const postsToSource = review && (review.source === "google" || review.source === "apple");
  return (
    <Sheet open={Boolean(review)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <SheetContent className="overflow-y-auto sm:max-w-[520px]">
        <SheetHeader>
          <SheetTitle>{review ? `Reply to ${review.customer_name}` : "Reply"}</SheetTitle>
          <SheetDescription>
            {postsToSource
              ? `Posted on ${reviewSourceLabel(review?.source ?? null)} when it's connected, and shown under the review on the site.`
              : "Shown under the review on the site as the response from the owner."}
          </SheetDescription>
        </SheetHeader>
        {review && (
          <div className="mt-6 space-y-4">
            <div className="rounded-xl border p-4"><ReviewCard review={{ ...toPublicReview(review), ownerResponse: null }} /></div>
            <Textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={5000} className="min-h-[140px]" placeholder="Thanks for the kind words…" aria-label="Reply" />
            {error && <div className="rounded-lg border p-3 text-sm text-destructive">{error}</div>}
            <div className="flex gap-2">
              <Button
                className="flex-1"
                disabled={saving || (!text.trim() && !review.owner_response)}
                onClick={async () => {
                  setSaving(true);
                  setError("");
                  const result = await onSend(review, text);
                  setSaving(false);
                  if (result.error) setError(result.text);
                  else onClose();
                }}
              >
                <Reply className="h-4 w-4" />
                {saving ? "Saving..." : text.trim() ? "Save reply" : "Remove reply"}
              </Button>
              <Button variant="outline" onClick={onClose}>Cancel</Button>
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

/** The Reviews page as its own page (kept for direct use; /admin/reviews now redirects to the Communications tab). */
export function AdminReviews() {
  return <AdminShell crumb={["Reviews"]}>{() => <ReviewsPanel />}</AdminShell>;
}

/** Reviews from the website, Google and the App Store: the Reviews tab in Communications. */
export function ReviewsPanel({ embedded = false }: { embedded?: boolean } = {}) {
  const [authState, setAuthState] = useState<"checking" | "allowed" | "denied">("checking");
  const [canManage, setCanManage] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<AdminReview | null>(null);
  const [replying, setReplying] = useState<AdminReview | null>(null);
  const [message, setMessage] = useState<CollectionMessage | null>(null);
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [sources, setSources] = useState<SourcesStatus | null>(null);
  const [syncing, setSyncing] = useState(false);

  const data = useCollectionData<AdminReview>(async () => {
    if (authState !== "allowed") return [];
    const response = await apiFetch("/api/admin/reviews");
    setProducts(response.products ?? []);
    return (response.reviews ?? []) as AdminReview[];
  }, [authState]);
  const reviews = data.items;

  useEffect(() => {
    async function boot() {
      const profile = await getCurrentAdminProfile();
      if (!profile && process.env.NEXT_PUBLIC_SUPABASE_URL) {
        setAuthState("denied");
        return;
      }
      setCanManage(Boolean(profile && (profile.role === "super_admin" || profile.role === "admin")));
      setAuthState("allowed");
    }
    void boot();
  }, []);

  useEffect(() => {
    if (authState !== "allowed") return;
    apiFetch("/api/admin/reviews/sync")
      .then((r) => setSources(r.sources ?? null))
      .catch(() => setSources(null));
  }, [authState]);

  const productName = useMemo(() => new Map(products.map((p) => [p.id, p.name])), [products]);
  const anySourceReady = Boolean(sources && (sources.google.ready || sources.apple.ready));

  function openEditor(review: AdminReview | null) {
    setEditing(review);
    setSheetOpen(true);
  }

  async function handleSave(payload: Record<string, unknown>) {
    if (editing) {
      await apiFetch("/api/admin/reviews", { method: "PATCH", body: JSON.stringify({ id: editing.id, ...payload }) });
      setMessage({ text: "Review updated." });
    } else {
      await apiFetch("/api/admin/reviews", { method: "POST", body: JSON.stringify(payload) });
      setMessage({ text: payload.published ? "Review added and published." : "Review added (hidden)." });
    }
    setSheetOpen(false);
    setEditing(null);
    await data.reload();
  }

  async function syncNow() {
    setSyncing(true);
    try {
      const result = await apiFetch("/api/admin/reviews/sync", { method: "POST" });
      if (result.sources) setSources(result.sources);
      setMessage(result.message ? { text: result.message } : syncSummary(result.results ?? []));
      await data.reload();
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : "Couldn't sync reviews.", error: true });
    } finally {
      setSyncing(false);
    }
  }

  const update = async (targets: AdminReview[], patch: Record<string, unknown>, verb: string) => {
    try {
      return await runEach(
        targets,
        (review) => apiFetch("/api/admin/reviews", { method: "PATCH", body: JSON.stringify({ id: review.id, ...patch }) }),
        { verb, noun: ["review", "reviews"], label: (review) => review.customer_name },
      );
    } finally {
      await data.reload();
    }
  };
  const setPublished = (targets: AdminReview[], value: boolean) => update(targets, { published: value }, value ? "Approved" : "Hid");
  const setFeatured = (targets: AdminReview[], value: boolean) => update(targets, { featured: value }, value ? "Featured" : "Unfeatured");

  const sendReplies = async (targets: AdminReview[], text: string): Promise<CollectionMessage> => {
    const posted: string[] = [];
    const notes = new Set<string>();
    try {
      const result = await runEach(
        targets,
        async (review) => {
          const r = await apiFetch("/api/admin/reviews/reply", { method: "POST", body: JSON.stringify({ id: review.id, response: text }) });
          if (r.postedTo) posted.push(r.postedTo);
          if (r.note) notes.add(r.note);
        },
        { verb: text.trim() ? "Replied to" : "Removed the reply on", noun: ["review", "reviews"], label: (review) => review.customer_name },
      );
      const where = [...new Set(posted)].map((s) => reviewSourceLabel(s));
      const extra = [where.length ? `Posted on ${where.join(" and ")}.` : "", ...notes].filter(Boolean).join(" ");
      return extra ? { ...result, text: `${result.text} ${extra}` } : result;
    } finally {
      await data.reload();
    }
  };

  const deleteReviews = async (targets: AdminReview[]) => {
    try {
      return await runEach(targets, (review) => apiFetch(`/api/admin/reviews?id=${review.id}`, { method: "DELETE" }), {
        verb: "Deleted",
        noun: ["review", "reviews"],
        label: (review) => review.customer_name,
      });
    } finally {
      await data.reload();
    }
  };

  async function handleDelete(review: AdminReview) {
    if (!confirm(`Delete the review from ${review.customer_name}? This cannot be undone.`)) return;
    setMessage(await deleteReviews([review]));
  }

  const columns: CollectionColumn<AdminReview>[] = [
    {
      id: "reviewer",
      label: "Reviewer",
      sort: (r) => r.customer_name.toLowerCase(),
      cell: (r) => (
        <div className="flex items-center gap-2.5">
          <ReviewerAvatar review={toPublicReview(r)} className="h-8 w-8" />
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold">{r.customer_name}</div>
            <div className="text-xs text-muted-foreground">{[r.is_local_guide ? "Local Guide" : null, reviewSourceLabel(r.source)].filter(Boolean).join(" · ")}</div>
          </div>
        </div>
      ),
    },
    { id: "rating", label: "Rating", sort: (r) => r.rating, cell: (r) => <StarRow rating={r.rating} /> },
    { id: "text", label: "Review", className: "max-w-[360px] text-sm text-muted-foreground", cell: (r) => excerpt(r.review_text) || <span className="italic">Stars only</span> },
    { id: "source", label: "Source", sort: (r) => reviewSourceLabel(r.source), cell: (r) => <SourceBadge source={r.source} /> },
    { id: "date", label: "Date", sort: (r) => r.review_date ?? r.created_at.slice(0, 10), className: "whitespace-nowrap text-sm", cell: (r) => formatReviewDate(r.review_date, Boolean(r.review_date_approximate)) ?? "—" },
    { id: "product", label: "Shows on", sort: (r) => (r.product_id ? productName.get(r.product_id) ?? "" : ""), className: "text-sm", cell: (r) => (r.product_id ? productName.get(r.product_id) ?? "Product" : <span className="text-muted-foreground">Whole shop</span>) },
    {
      id: "status",
      label: "Status",
      sort: (r) => ["pending", "approved", "unapproved", "archived"].indexOf(reviewStatusOf(r.status)),
      cell: (r) => (
        <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
          <button type="button" title={r.published ? "Click to hide" : "Click to approve and publish"} onClick={() => void setPublished([r], !r.published).then(setMessage)}>
            <StatusBadge status={r.status} />
          </button>
          <button
            type="button"
            aria-label={r.featured ? "Unfeature" : "Feature"}
            title={r.featured ? "Featured: click to unfeature" : "Click to feature"}
            onClick={() => void setFeatured([r], !r.featured).then(setMessage)}
            className="grid h-6 w-6 place-items-center rounded hover:bg-accent"
          >
            <Star className={cn("h-3.5 w-3.5", r.featured ? "fill-amber-400 text-amber-400" : "text-muted-foreground")} />
          </button>
        </div>
      ),
    },
    { id: "replied", label: "Reply", sort: (r) => Number(Boolean(r.owner_response)), className: "text-sm", cell: (r) => (r.owner_response ? "Replied" : <span className="text-muted-foreground">—</span>) },
    { id: "created", label: "Added", sort: (r) => r.created_at, className: "whitespace-nowrap text-muted-foreground", cell: (r) => new Date(r.created_at).toLocaleDateString() },
    {
      id: "actions",
      label: "Actions",
      hideLabel: true,
      className: "text-right",
      cell: (r) => (
        <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          <button aria-label={`Reply to ${r.customer_name}`} onClick={() => setReplying(r)} className="grid h-7 w-7 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"><Reply className="h-3.5 w-3.5" /></button>
          <button aria-label={`Edit review from ${r.customer_name}`} onClick={() => openEditor(r)} className="grid h-7 w-7 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"><Pencil className="h-3.5 w-3.5" /></button>
          <button aria-label={`Delete review from ${r.customer_name}`} onClick={() => void handleDelete(r)} className="grid h-7 w-7 place-items-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive"><Trash2 className="h-3.5 w-3.5" /></button>
        </div>
      ),
    },
  ];

  const filters: CollectionFilter<AdminReview>[] = [
    { id: "pending", label: "Awaiting approval", group: "Status", test: (r) => reviewStatusOf(r.status) === "pending" },
    { id: "published", label: "Published", group: "Status", test: (r) => r.published },
    { id: "hidden", label: "Hidden", group: "Status", test: (r) => reviewStatusOf(r.status) === "unapproved" || reviewStatusOf(r.status) === "archived" },
    { id: "src-site", label: "Website", group: "Source", icon: Globe, test: (r) => reviewSourceGroup(r.source) === "site" },
    { id: "src-google", label: "Google", group: "Source", icon: MapPin, test: (r) => reviewSourceGroup(r.source) === "google" },
    { id: "src-apple", label: "App Store", group: "Source", icon: Smartphone, test: (r) => reviewSourceGroup(r.source) === "apple" },
    { id: "src-other", label: "Other", group: "Source", test: (r) => reviewSourceGroup(r.source) === "other" },
    ...[5, 4, 3, 2, 1].map((n) => ({ id: `stars-${n}`, label: `${n} star${n === 1 ? "" : "s"}`, group: "Rating", test: (r: AdminReview) => r.rating === n })),
    { id: "featured", label: "Featured", test: (r) => Boolean(r.featured) },
    { id: "response", label: "Has owner response", test: (r) => Boolean(r.owner_response) },
    { id: "no-response", label: "No owner response", test: (r) => !r.owner_response },
    { id: "product", label: "Linked to a product", test: (r) => Boolean(r.product_id) },
    { id: "local-guide", label: "Local Guide", test: (r) => Boolean(r.is_local_guide) },
  ];

  const boards: CollectionBoard<AdminReview>[] = [
    {
      id: "status",
      label: "Status",
      lanes: [
        { id: "pending", label: <StatusBadge status="pending" />, droppable: false },
        { id: "approved", label: <StatusBadge status="approved" /> },
        { id: "unapproved", label: <StatusBadge status="unapproved" /> },
      ],
      lane: (r) => (reviewStatusOf(r.status) === "archived" ? "unapproved" : reviewStatusOf(r.status)),
      onMove: (targets, lane) => setPublished(targets, lane === "approved"),
    },
    {
      id: "source",
      label: "Source",
      lanes: [
        ...REVIEW_SOURCES.map((s) => ({ id: s.id, label: s.label, droppable: false })),
        { id: "other", label: "Other", droppable: false },
      ],
      lane: (r) => reviewSourceGroup(r.source),
    },
    {
      id: "rating",
      label: "Rating",
      lanes: [5, 4, 3, 2, 1].map((n) => ({ id: String(n), label: <StarRow rating={n} />, droppable: false })),
      lane: (r) => String(r.rating),
    },
  ];

  const dates: CollectionDate<AdminReview>[] = [
    { id: "review", label: "Review date", get: (r) => r.review_date ?? r.created_at },
    { id: "created", label: "Added", get: (r) => r.created_at },
  ];

  const stats: CollectionStat<AdminReview>[] = [
    {
      id: "average",
      label: "Average rating",
      icon: Star,
      value: (shown) => summarizeRatings(shown.map((r) => r.rating))?.average.toFixed(1) ?? "—",
      hint: (shown) => `${shown.length} ${shown.length === 1 ? "rating" : "ratings"}`,
    },
    {
      id: "sources",
      label: "By source",
      icon: MessageSquareQuote,
      value: (shown) => shown.length,
      hint: (shown) => {
        const parts = [...REVIEW_SOURCES.map((s) => s.id), "other"]
          .map((id) => [id, shown.filter((r) => reviewSourceGroup(r.source) === id).length] as const)
          .filter(([, n]) => n > 0)
          .map(([id, n]) => `${n} ${id === "other" ? "other" : reviewSourceLabel(id)}`);
        return parts.length ? parts.join(" · ") : "No reviews yet";
      },
    },
    {
      id: "pending",
      label: "Awaiting approval",
      icon: Clock,
      filter: "pending",
      value: (shown) => shown.filter((r) => reviewStatusOf(r.status) === "pending").length,
      tone: reviews.some((r) => reviewStatusOf(r.status) === "pending") ? "warn" : "default",
      hint: () => "Not on the site until approved",
    },
    {
      id: "five",
      label: "5-star share",
      icon: ThumbsUp,
      filter: "stars-5",
      value: (shown) => (shown.length ? `${Math.round((shown.filter((r) => r.rating === 5).length / shown.length) * 100)}%` : "—"),
      hint: (shown) => `${shown.filter((r) => r.rating === 5).length} five-star`,
      tone: "good",
    },
  ];

  const actions: CollectionAction<AdminReview>[] = [
    { label: "Approve", icon: CheckCircle2, run: (targets) => setPublished(targets, true), disabled: (targets) => (targets.every((r) => r.published) ? "Already published" : false) },
    { label: "Hide", icon: EyeOff, run: (targets) => setPublished(targets, false), disabled: (targets) => (targets.every((r) => reviewStatusOf(r.status) === "unapproved") ? "Already hidden" : false) },
    {
      label: "Featured",
      icon: Star,
      options: [
        { value: "on", label: "Feature" },
        { value: "off", label: "Unfeature" },
      ],
      pick: (targets, value) => setFeatured(targets, value === "on"),
    },
    {
      label: "Reply",
      icon: Reply,
      input: {
        placeholder: "Reply from the owner…",
        submit: "Reply",
        validate: (value) => (value.trim() ? null : "Write a reply first."),
        onSubmit: (targets, value) => sendReplies(targets, value),
      },
    },
    { label: "Edit", icon: Pencil, single: true, more: true, run: (targets) => openEditor(targets[0]) },
    {
      label: "Export CSV",
      icon: Download,
      more: true,
      run: (targets) =>
        exportCsv(
          "reviews",
          targets,
          [
            ["reviewer", (r) => r.customer_name],
            ["rating", (r) => r.rating],
            ["review_date", (r) => r.review_date],
            ["review_text", (r) => r.review_text],
            ["owner_response", (r) => r.owner_response],
            ["owner_response_date", (r) => r.owner_response_date],
            ["local_guide", (r) => r.is_local_guide],
            ["reviewer_review_count", (r) => r.reviewer_review_count],
            ["source", (r) => r.source],
            ["status", (r) => reviewStatusOf(r.status)],
            ["review_url", (r) => r.review_url],
            ["product", (r) => (r.product_id ? productName.get(r.product_id) ?? r.product_id : "")],
            ["featured", (r) => r.featured],
          ],
          ["review", "reviews"],
        ),
    },
    {
      label: "Delete",
      icon: Trash2,
      destructive: true,
      confirm: {
        title: (targets) => `Delete ${targets.length === 1 ? `the review from ${targets[0].customer_name}` : `${targets.length} reviews`}?`,
        description: "This cannot be undone. It comes off the site right away. Synced reviews come back on the next sync (hide them instead to keep them off the site).",
        confirmLabel: "Delete",
      },
      run: (targets) => deleteReviews(targets),
    },
  ];

  const headerButtons = (
    <div className="flex gap-2">
      {anySourceReady && (
        <Button variant="outline" onClick={() => void syncNow()} disabled={syncing}>
          <RefreshCw className={cn("h-4 w-4", syncing && "animate-spin")} /> {syncing ? "Syncing..." : "Sync reviews"}
        </Button>
      )}
      <Button variant="outline" size="icon" aria-label="Refresh reviews" title="Refresh" onClick={() => void data.reload()} disabled={data.loading}>
        <RefreshCw className={cn("h-4 w-4", data.loading && "animate-spin")} />
      </Button>
      <Button onClick={() => openEditor(null)}>
        <Plus className="h-4 w-4" />Add review
      </Button>
    </div>
  );

  return (
    <>
      {authState === "checking" && <Card><CardContent className="p-5 text-sm text-muted-foreground">Checking admin access...</CardContent></Card>}
      {authState === "denied" && <Card className="border-red-500/30"><CardContent className="p-5"><div className="font-semibold text-red-600 dark:text-red-300">Admin access required</div><Button className="mt-4" asChild><a href="/login?redirect=/admin/communications%3Ftab%3Dreviews">Go to login</a></Button></CardContent></Card>}

      {authState === "allowed" && (
        <>
          <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
            <div>
              {!embedded && <h1 className="text-[25px] font-semibold tracking-tight">Reviews</h1>}
              <p className={cn("text-sm text-muted-foreground", !embedded && "mt-1")}>
                Reviews from the website, Google and the App Store. Approve one to show it on the home page and product pages.
              </p>
            </div>
            {headerButtons}
          </div>

          <SourcesStrip reviews={reviews} status={sources} canManage={canManage} />

          <CollectionView<AdminReview>
            {...data.collection}
            items={reviews}
            getId={(r) => r.id}
            title={(r) => r.customer_name}
            subtitle={(r) => excerpt(r.review_text, 80) || "Stars only"}
            media={(r) => <ReviewerAvatar review={toPublicReview(r)} />}
            badge={(r) => <StatusBadge status={r.status} />}
            meta={(r) => [`${r.rating}★`, reviewSourceLabel(r.source), formatReviewDate(r.review_date, Boolean(r.review_date_approximate)), r.featured ? "Featured" : null, r.product_id ? productName.get(r.product_id) : null].filter(Boolean).join(" · ")}
            columns={columns}
            defaultSort={{ id: "created", dir: "desc" }}
            searchText={(r) => [r.customer_name, r.review_text, r.owner_response, r.source, reviewSourceLabel(r.source), r.product_id ? productName.get(r.product_id) : ""].filter(Boolean).join(" ")}
            filters={filters}
            boards={boards}
            dates={dates}
            stats={stats}
            actions={actions}
            preview={(r) => (
              <div className="space-y-4">
                <div className="rounded-xl border p-4">
                  <ReviewCard review={toPublicReview(r)} />
                </div>
                <DetailList
                  rows={[
                    ["Status", <StatusBadge key="status" status={r.status} />],
                    ["Featured", r.featured ? "Yes" : "No"],
                    ["Shows on", r.product_id ? productName.get(r.product_id) ?? "Product" : "Whole shop"],
                    ["Source", reviewSourceLabel(r.source)],
                    ["Review link", r.review_url ? <a key="link" href={r.review_url} target="_blank" rel="noopener noreferrer" className="underline">Open</a> : null],
                    ["Added", new Date(r.created_at).toLocaleDateString()],
                  ]}
                />
              </div>
            )}
            previewActions={(r, close) => (
              <>
                <Button variant="outline" size="sm" onClick={() => void setPublished([r], !r.published).then(setMessage)}>
                  {r.published ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />} {r.published ? "Hide" : "Approve"}
                </Button>
                <Button variant="outline" size="sm" className="text-destructive hover:text-destructive" onClick={() => { close(); void handleDelete(r); }}>
                  <Trash2 className="h-4 w-4" /> Delete
                </Button>
                <Button variant="outline" size="sm" onClick={() => { close(); setReplying(r); }}>
                  <Reply className="h-4 w-4" /> Reply
                </Button>
                <Button size="sm" onClick={() => { close(); openEditor(r); }}>
                  <Pencil className="h-4 w-4" /> Edit
                </Button>
              </>
            )}
            storageKey="admin-reviews"
            urlPrefix="rev_"
            defaultView="table"
            noun={["review", "reviews"]}
            empty={
              <div className="flex flex-col items-center gap-2 py-6 text-center">
                <MessageSquareQuote className="h-6 w-6 text-muted-foreground" />
                <div className="text-sm text-muted-foreground">No reviews yet. Add one by hand, paste one from Google, or connect a source.</div>
                {canManage && (
                  <div className="flex flex-wrap justify-center gap-2">
                    {!sources?.google.ready && <Button variant="outline" size="sm" asChild><a href={INTEGRATIONS_HREF}><MapPin className="h-4 w-4" /> Connect Google reviews</a></Button>}
                    {!sources?.apple.ready && <Button variant="outline" size="sm" asChild><a href={INTEGRATIONS_HREF}><Smartphone className="h-4 w-4" /> Connect Apple App Store reviews</a></Button>}
                  </div>
                )}
              </div>
            }
            message={message}
          />
        </>
      )}

      <ReplySheet
        review={replying}
        onClose={() => setReplying(null)}
        onSend={async (review, text) => {
          const result = await sendReplies([review], text);
          setMessage(result);
          return result;
        }}
      />

      <Sheet open={sheetOpen} onOpenChange={(open) => { setSheetOpen(open); if (!open) setEditing(null); }}>
        <SheetContent className="overflow-y-auto sm:max-w-[600px]">
          <SheetHeader>
            <SheetTitle>{editing ? `Edit review: ${editing.customer_name}` : "Add review"}</SheetTitle>
            <SheetDescription>{editing ? "Change the review or how it shows on the site." : "Paste a review from Google, check the fields, and save."}</SheetDescription>
          </SheetHeader>
          <div className="mt-6">
            <ReviewForm
              key={editing?.id ?? "new"}
              initial={editing}
              products={products}
              onSave={handleSave}
              onCancel={() => { setSheetOpen(false); setEditing(null); }}
            />
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
