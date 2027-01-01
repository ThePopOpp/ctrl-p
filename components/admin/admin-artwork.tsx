"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, CircleDot, Download, ExternalLink, FileImage, FileText, Hourglass, Image as ImageIcon, Link2, Send, ShoppingBag, Sparkles, Upload } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";

import { getCurrentAdminProfile, loadAdminDashboardData, updateAdminArtworkReview, uploadAdminArtwork } from "@/lib/admin/admin-api";
import type { AdminDashboardData, ArtworkFile, DesignDraft, Proof } from "@/lib/admin/types";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import {
  CollectionView,
  type CollectionAction,
  type CollectionBoard,
  type CollectionColumn,
  type CollectionDate,
  type CollectionFilter,
  type CollectionMessage,
  type CollectionSort,
  type CollectionStat,
} from "@/components/admin/collection/collection-view";
import { DetailList } from "@/components/admin/collection/kit";
import { bulkMessage, exportCsv, forEachRow } from "@/components/admin/production/csv";
import { AdminShell } from "@/components/admin/shell/admin-shell";

const reviewStatuses = ["waiting_for_file_review", "needs_changes", "proof_sent", "approved", "rejected", "in_production"];
const draftStatuses = ["draft", "ready_for_review", "ordered", "in_production", "archived"];
const RECORD_NOUN: [string, string] = ["file", "files"];
const DRAFT_NOUN: [string, string] = ["design", "designs"];

type ArtworkRecord =
  | { kind: "artwork"; id: string; artwork: ArtworkFile; proof?: never }
  | { kind: "proof"; id: string; proof: Proof; artwork?: never };

function human(value: string | null | undefined) {
  return String(value || "unknown").replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatDate(value: string | null | undefined) {
  if (!value) return "Not set";
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(value)).replace(",", "");
}

function fileSize(value: number | string | null | undefined) {
  const bytes = Number(value || 0);
  if (!bytes) return "Unknown";
  if (bytes > 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function statusTone(status: string) {
  if (["approved", "in_production"].includes(status)) return "border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
  if (["proof_sent", "waiting_for_file_review"].includes(status)) return "border-primary/20 bg-primary/15 text-lime-800 dark:text-lime-200";
  if (["needs_changes", "rejected"].includes(status)) return "border-red-500/20 bg-red-500/10 text-red-700 dark:text-red-300";
  return "border-border bg-secondary text-secondary-foreground";
}

function draftStatusTone(status: string) {
  if (status === "ready_for_review") return "border-amber-500/20 bg-amber-500/10 text-amber-700 dark:text-amber-300";
  if (status === "ordered" || status === "in_production") return "border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
  if (status === "archived") return "border-border bg-muted text-muted-foreground";
  return "border-border bg-secondary text-secondary-foreground";
}

const recordTitle = (record: ArtworkRecord) => (record.kind === "artwork" ? record.artwork.filename : `Proof v${record.proof.revision_number || 1}`);
const recordStatus = (record: ArtworkRecord) => (record.kind === "artwork" ? record.artwork.review_status || "waiting_for_file_review" : record.proof.status || "proof_sent");
const recordCreated = (record: ArtworkRecord) => (record.kind === "artwork" ? record.artwork.created_at : record.proof.created_at);
const IMAGE_EXT = /\.(png|jpe?g|gif|webp|avif|svg)(\?|$)/i;

/** A picture of the file when one can be shown without signing a URL. */
function recordImage(record: ArtworkRecord): string | null {
  if (record.kind === "proof") return IMAGE_EXT.test(record.proof.proof_url || "") ? record.proof.proof_url : null;
  const file = record.artwork;
  if (file.thumbnail_url) return file.thumbnail_url;
  // Only the public "artwork" bucket can be shown directly; customer uploads are private.
  if (file.bucket === "artwork" && file.storage_path && (file.mime_type?.startsWith("image/") || IMAGE_EXT.test(file.filename))) {
    return getSupabaseBrowserClient()?.storage.from("artwork").getPublicUrl(file.storage_path).data.publicUrl ?? null;
  }
  return null;
}

/** Where "Open file" goes: the proof link, or the public artwork URL. */
function recordUrl(record: ArtworkRecord): string | null {
  if (record.kind === "proof") return record.proof.proof_url || null;
  if (record.artwork.bucket === "artwork" && record.artwork.storage_path) {
    return getSupabaseBrowserClient()?.storage.from("artwork").getPublicUrl(record.artwork.storage_path).data.publicUrl ?? null;
  }
  return null;
}

function Thumb({ src, kind, large = false }: { src: string | null; kind: "artwork" | "proof"; large?: boolean }) {
  const Icon = kind === "proof" ? FileText : FileImage;
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" loading="lazy" className={large ? "h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" : "h-9 w-9 shrink-0 rounded-lg border object-cover"} />;
  }
  return large ? (
    <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-muted-foreground">
      <Icon className="h-8 w-8 opacity-60" />
      <span className="text-[11px]">{kind === "proof" ? "Proof" : "No preview"}</span>
    </div>
  ) : (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"><Icon className="h-4 w-4" /></span>
  );
}

export function AdminArtwork() {
  const [authState, setAuthState] = useState<"checking" | "allowed" | "denied">("checking");
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"artwork" | "designs">("artwork");
  const [uploadOpen, setUploadOpen] = useState(false);
  const [selectedRecord, setSelectedRecord] = useState<ArtworkRecord | null>(null);
  const [mockupsByDraft, setMockupsByDraft] = useState<Record<string, { id: string; image_url: string }[]>>({});
  const [message, setMessage] = useState<CollectionMessage | null>(null);

  // Photorealistic mockups customers made in the designer (ai_mockups; staff can read all).
  useEffect(() => {
    if (authState !== "allowed") return;
    const db = getSupabaseBrowserClient();
    if (!db) return;
    let cancelled = false;
    db.from("ai_mockups")
      .select("id, design_draft_id, image_url")
      .eq("kind", "customer_mockup")
      .eq("status", "succeeded")
      .not("design_draft_id", "is", null)
      .order("created_at", { ascending: false })
      .limit(500)
      .then((result: { data: unknown }) => {
        const rows = result.data as { id: string; design_draft_id: string | null; image_url: string | null }[] | null;
        if (cancelled || !rows) return;
        const grouped: Record<string, { id: string; image_url: string }[]> = {};
        for (const r of rows) {
          if (r.design_draft_id && r.image_url) (grouped[r.design_draft_id] ??= []).push({ id: r.id, image_url: r.image_url });
        }
        setMockupsByDraft(grouped);
      });
    return () => { cancelled = true; };
  }, [authState]);

  const load = useCallback(async () => {
    try {
      const next = await loadAdminDashboardData();
      setData(next);
      setLoadError(null);
      return next;
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not load artwork.");
      return null;
    }
  }, []);

  useEffect(() => {
    async function boot() {
      const profile = await getCurrentAdminProfile();
      if (!profile && process.env.NEXT_PUBLIC_SUPABASE_URL) {
        setAuthState("denied");
        return;
      }
      setAuthState("allowed");
      await load();
    }
    boot();
  }, [load]);

  async function refresh(openRecord?: { kind: "artwork" | "proof"; id: string }) {
    const next = await load();
    if (!next) return;
    if (openRecord?.kind === "artwork") {
      const artwork = next.artworkFiles.find((item) => item.id === openRecord.id);
      setSelectedRecord(artwork ? { kind: "artwork", id: artwork.id, artwork } : null);
    }
    if (openRecord?.kind === "proof") {
      const proof = next.proofs.find((item) => item.id === openRecord.id);
      setSelectedRecord(proof ? { kind: "proof", id: proof.id, proof } : null);
    }
  }

  const orders = useMemo(() => data?.orders ?? [], [data]);
  const users = useMemo(() => data?.users ?? [], [data]);
  const payments = data?.payments ?? [];
  const messages = data?.messages ?? [];
  const jobs = data?.productionJobs ?? [];
  const artworkFiles = useMemo(() => data?.artworkFiles ?? [], [data]);
  const proofs = useMemo(() => data?.proofs ?? [], [data]);
  const drafts = useMemo(() => data?.designDrafts ?? [], [data]);
  const products = useMemo(() => data?.products ?? [], [data]);
  const readyDrafts = drafts.filter((d) => d.status === "ready_for_review").length;

  const records: ArtworkRecord[] = useMemo(() => [
    ...artworkFiles.map((artwork) => ({ kind: "artwork" as const, id: artwork.id, artwork })),
    ...proofs.map((proof) => ({ kind: "proof" as const, id: proof.id, proof })),
  ].sort((a, b) => new Date(recordCreated(b) || 0).getTime() - new Date(recordCreated(a) || 0).getTime()), [artworkFiles, proofs]);

  // Saves a new review status on each record, keeping its comments.
  const setStatus = useCallback(
    async (rows: ArtworkRecord[], status: string, verb: string) => {
      const result = await forEachRow(rows, (record) =>
        updateAdminArtworkReview({
          type: record.kind,
          id: record.id,
          status,
          adminComments: (record.kind === "artwork" ? record.artwork.admin_comments : record.proof.admin_comments) || "",
          customerComments: (record.kind === "artwork" ? record.artwork.customer_comments : record.proof.customer_comments) || "",
        }),
      );
      await load();
      return bulkMessage(result, verb, RECORD_NOUN);
    },
    [load],
  );

  return (
    <AdminShell crumb={["Artwork"]}>
      {() => (
        <>
          {authState === "checking" && <Card><CardContent className="p-5 text-sm text-muted-foreground">Checking admin access...</CardContent></Card>}
          {authState === "denied" && <Card className="border-red-500/30"><CardContent className="p-5"><div className="font-semibold text-red-600 dark:text-red-300">Admin access required</div><Button className="mt-4" asChild><a href="/login?redirect=/admin/artwork">Go to login</a></Button></CardContent></Card>}
          {authState === "allowed" && (
            <>
              <div className="mb-5 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
                <div>
                  <h1 className="text-[25px] font-semibold tracking-tight">Artwork and proof command center</h1>
                  <p className="mt-1 max-w-3xl text-sm leading-5 text-muted-foreground">Review customer uploads, send proofs, monitor design drafts, and connect files to customers, orders, products, payments, production, messages, and shipping handoff.</p>
                </div>
                <Button onClick={() => setUploadOpen(true)}><Upload className="h-4 w-4" /> Upload proof</Button>
              </div>


              {/* Tab switcher */}
              <div className="mb-4 flex w-fit gap-1 rounded-lg border bg-muted/40 p-1">
                <button
                  onClick={() => setActiveTab("artwork")}
                  className={cn("rounded-md px-4 py-1.5 text-xs font-medium transition-colors", activeTab === "artwork" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
                >
                  Artwork & proofs
                </button>
                <button
                  onClick={() => setActiveTab("designs")}
                  className={cn("flex items-center gap-1.5 rounded-md px-4 py-1.5 text-xs font-medium transition-colors", activeTab === "designs" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
                >
                  Designer drafts
                  {readyDrafts > 0 && (
                    <span className="rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                      {readyDrafts} to review
                    </span>
                  )}
                </button>
              </div>

              {activeTab === "artwork" && (
                <ArtworkCollection
                  records={records}
                  data={data}
                  loading={!data && !loadError}
                  error={loadError}
                  onRetry={() => void load()}
                  onOpen={setSelectedRecord}
                  onSetStatus={setStatus}
                  message={message}
                  footer={
                    <div className="mt-4 grid gap-2 sm:grid-cols-3">
                      <MiniRow title="Production jobs" detail="Artwork statuses update matching jobs" value={String(jobs.length)} />
                      <MiniRow title="Messages" detail="Proof uploads create dashboard notices" value={String(messages.length)} />
                      <MiniRow title="Payments" detail="Connected through order records" value={String(payments.length)} />
                    </div>
                  }
                />
              )}

              {activeTab === "designs" && (
                <DraftsCollection
                  drafts={drafts}
                  users={users}
                  products={products}
                  orders={orders}
                  mockupsByDraft={mockupsByDraft}
                  loading={!data && !loadError}
                  error={loadError}
                  onRetry={() => void load()}
                />
              )}
            </>
          )}

        <UploadArtworkSheet open={uploadOpen} onOpenChange={setUploadOpen} data={data} onUploaded={async (record) => { await refresh(record); setMessage({ text: "Upload saved." }); }} />
        <ArtworkReviewSheet record={selectedRecord} data={data} open={Boolean(selectedRecord)} onOpenChange={(open) => !open && setSelectedRecord(null)} onSaved={refresh} />
        </>
      )}
    </AdminShell>
  );
}

// ─── Artwork & proofs collection ──────────────────────────────────────────────

function ArtworkCollection({
  records,
  data,
  loading,
  error,
  onRetry,
  onOpen,
  onSetStatus,
  message,
  footer,
}: {
  records: ArtworkRecord[];
  data: AdminDashboardData | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onOpen: (record: ArtworkRecord) => void;
  onSetStatus: (rows: ArtworkRecord[], status: string, verb: string) => Promise<CollectionMessage>;
  message: CollectionMessage | null;
  footer: React.ReactNode;
}) {
  const links = useMemo(() => {
    const out = new Map<string, ReturnType<typeof getRecordLinks>>();
    if (!data) return out;
    for (const record of records) out.set(`${record.kind}-${record.id}`, getRecordLinks(record, data));
    return out;
  }, [data, records]);
  const linkOf = useCallback((record: ArtworkRecord) => links.get(`${record.kind}-${record.id}`) ?? { item: null, order: null, user: null }, [links]);
  const customerOf = useCallback((record: ArtworkRecord) => {
    const link = linkOf(record);
    return link.user?.full_name || link.order?.customer_email || "Customer not linked";
  }, [linkOf]);
  const images = useMemo(() => new Map(records.map((record) => [`${record.kind}-${record.id}`, recordImage(record)])), [records]);
  const imageOf = useCallback((record: ArtworkRecord) => images.get(`${record.kind}-${record.id}`) ?? null, [images]);

  const columns: CollectionColumn<ArtworkRecord>[] = useMemo(
    () => [
      { id: "thumb", label: "Preview", hideLabel: true, className: "w-14", cell: (r) => <Thumb src={imageOf(r)} kind={r.kind} /> },
      {
        id: "file",
        label: "File / proof",
        sort: (r) => recordTitle(r).toLowerCase(),
        className: "min-w-[14rem]",
        cell: (r) => (
          <div className="min-w-0">
            <div className="truncate font-medium">{recordTitle(r)}</div>
            <div className="text-xs text-muted-foreground">{human(r.kind)}</div>
          </div>
        ),
      },
      {
        id: "order",
        label: "Order / customer",
        sort: (r) => linkOf(r).order?.order_number ?? null,
        cell: (r) => (
          <div className="min-w-0">
            <div className="font-mono text-xs">#{linkOf(r).order?.order_number || "No order"}</div>
            <div className="truncate text-xs text-muted-foreground">{customerOf(r)}</div>
          </div>
        ),
      },
      {
        id: "product",
        label: "Product",
        sort: (r) => linkOf(r).item?.products?.name?.toLowerCase() ?? null,
        cell: (r) => (
          <div className="min-w-0">
            <div className="truncate font-medium">{linkOf(r).item?.products?.name || "No product"}</div>
            <div className="truncate text-xs text-muted-foreground">{linkOf(r).item?.products?.category || "No category"}</div>
          </div>
        ),
      },
      { id: "status", label: "Status", sort: (r) => reviewStatuses.indexOf(recordStatus(r)), cell: (r) => <Badge className={cn("border", statusTone(recordStatus(r)))}>{human(recordStatus(r))}</Badge> },
      {
        id: "size",
        label: "Size",
        sort: (r) => (r.kind === "artwork" ? Number(r.artwork.file_size_bytes || 0) : null),
        className: "whitespace-nowrap",
        cell: (r) => (r.kind === "artwork" ? fileSize(r.artwork.file_size_bytes) : `Revision ${r.proof.revision_number || 1}`),
      },
      { id: "created", label: "Uploaded", sort: (r) => recordCreated(r), className: "whitespace-nowrap", cell: (r) => formatDate(recordCreated(r)) },
    ],
    [customerOf, imageOf, linkOf],
  );

  const sorts: CollectionSort<ArtworkRecord>[] = useMemo(() => [{ id: "customer", label: "Customer", get: (r) => customerOf(r).toLowerCase() }], [customerOf]);

  const filters: CollectionFilter<ArtworkRecord>[] = useMemo(
    () => [
      { id: "kind-artwork", label: "Artwork files", group: "Type", test: (r) => r.kind === "artwork" },
      { id: "kind-proof", label: "Proofs", group: "Type", test: (r) => r.kind === "proof" },
      ...reviewStatuses.filter((status) => records.some((r) => recordStatus(r) === status)).map((status) => ({ id: `status-${status}`, label: human(status), group: "Status", test: (r: ArtworkRecord) => recordStatus(r) === status })),
      { id: "has-preview", label: "Has a preview", icon: ImageIcon, test: (r) => Boolean(imageOf(r)) },
      { id: "has-order", label: "Linked to an order", icon: Link2, test: (r) => Boolean(linkOf(r).order) },
      { id: "no-order", label: "No order", test: (r) => !linkOf(r).order },
      { id: "low-dpi", label: "Under 300 DPI", test: (r) => r.kind === "artwork" && Boolean(r.artwork.dpi) && Number(r.artwork.dpi) < 300 },
    ],
    [imageOf, linkOf, records],
  );

  const dates: CollectionDate<ArtworkRecord>[] = useMemo(
    () => [
      { id: "created", label: "Uploaded", get: (r) => recordCreated(r) },
      { id: "sent", label: "Proof sent", get: (r) => (r.kind === "proof" ? r.proof.sent_at : null) },
      { id: "approved", label: "Customer approved", get: (r) => (r.kind === "proof" ? r.proof.customer_approved_at : null) },
    ],
    [],
  );

  const boards: CollectionBoard<ArtworkRecord>[] = useMemo(
    () => [
      {
        id: "status",
        label: "Review status",
        lanes: reviewStatuses.map((status) => ({ id: status, label: <Badge className={cn("border", statusTone(status))}>{human(status)}</Badge> })),
        lane: (r) => recordStatus(r),
        onMove: (rows, lane) => onSetStatus(rows.filter((r) => recordStatus(r) !== lane), lane, `Moved to ${human(lane)}:`),
      },
      {
        // A file can't become a proof (or back): view-only.
        id: "kind",
        label: "Type",
        lanes: [
          { id: "artwork", label: "Artwork files", droppable: false },
          { id: "proof", label: "Proofs", droppable: false },
        ],
        lane: (r) => r.kind,
      },
    ],
    [onSetStatus],
  );

  const stats: CollectionStat<ArtworkRecord>[] = useMemo(
    () => [
      { id: "files", label: "Artwork files", icon: FileImage, filter: "kind-artwork", value: (shown) => shown.filter((r) => r.kind === "artwork").length, hint: () => "Customer and admin uploads" },
      { id: "proofs", label: "Proofs", icon: FileText, filter: "kind-proof", value: (shown) => shown.filter((r) => r.kind === "proof").length, hint: () => "Approval documents" },
      { id: "review", label: "Needs review", icon: Hourglass, tone: "warn", filter: "status-waiting_for_file_review", value: (shown) => shown.filter((r) => recordStatus(r) === "waiting_for_file_review").length, hint: () => "Prepress queue" },
      { id: "changes", label: "Needs changes", icon: AlertTriangle, tone: "bad", filter: "status-needs_changes", value: (shown) => shown.filter((r) => recordStatus(r) === "needs_changes").length },
      { id: "approved", label: "Approved", icon: CheckCircle2, tone: "good", filter: "status-approved", value: (shown) => shown.filter((r) => recordStatus(r) === "approved").length, hint: () => "Ready for production" },
      { id: "low-dpi", label: "Under 300 DPI", icon: ImageIcon, filter: "low-dpi", value: (shown) => shown.filter((r) => r.kind === "artwork" && Boolean(r.artwork.dpi) && Number(r.artwork.dpi) < 300).length },
    ],
    [],
  );

  const actions: CollectionAction<ArtworkRecord>[] = [
    {
      label: "Status",
      icon: CircleDot,
      options: reviewStatuses.map((status) => ({ value: status, label: human(status) })),
      pick: (rows, value) => onSetStatus(rows, value, `Set ${human(value).toLowerCase()} on`),
    },
    {
      label: "Approve",
      icon: CheckCircle2,
      show: (rows) => rows.some((r) => recordStatus(r) !== "approved" && recordStatus(r) !== "in_production"),
      run: (rows) => onSetStatus(rows.filter((r) => recordStatus(r) !== "approved" && recordStatus(r) !== "in_production"), "approved", "Approved"),
    },
    {
      label: "Needs changes",
      icon: AlertTriangle,
      more: true,
      show: (rows) => rows.some((r) => recordStatus(r) !== "needs_changes"),
      run: (rows) => onSetStatus(rows.filter((r) => recordStatus(r) !== "needs_changes"), "needs_changes", "Asked for changes on"),
    },
    {
      label: "Open file",
      icon: ExternalLink,
      single: true,
      disabled: (rows) => (rows[0] && !recordUrl(rows[0]) ? "Private customer upload: open it from the review sheet" : null),
      run: (rows) => {
        const url = recordUrl(rows[0]);
        if (url) window.open(url, "_blank", "noopener,noreferrer");
      },
    },
    {
      label: "Export CSV",
      icon: Download,
      run: (rows) =>
        exportCsv(
          "artwork",
          rows,
          [
            ["id", (r) => r.id],
            ["type", (r) => r.kind],
            ["name", (r) => recordTitle(r)],
            ["status", (r) => recordStatus(r)],
            ["order_number", (r) => linkOf(r).order?.order_number],
            ["customer", (r) => customerOf(r)],
            ["product", (r) => linkOf(r).item?.products?.name],
            ["mime_type", (r) => (r.kind === "artwork" ? r.artwork.mime_type : "")],
            ["size_bytes", (r) => (r.kind === "artwork" ? r.artwork.file_size_bytes : "")],
            ["dpi", (r) => (r.kind === "artwork" ? r.artwork.dpi : "")],
            ["revision", (r) => (r.kind === "proof" ? r.proof.revision_number : r.artwork.proof_version)],
            ["url", (r) => recordUrl(r)],
            ["storage_path", (r) => (r.kind === "artwork" ? r.artwork.storage_path : r.proof.storage_path)],
            ["admin_comments", (r) => (r.kind === "artwork" ? r.artwork.admin_comments : r.proof.admin_comments)],
            ["customer_comments", (r) => (r.kind === "artwork" ? r.artwork.customer_comments : r.proof.customer_comments)],
            ["uploaded_at", (r) => recordCreated(r)],
          ],
          RECORD_NOUN,
        ),
    },
  ];

  return (
    <>
      <CollectionView<ArtworkRecord>
        items={records}
        loading={loading}
        error={error}
        onRetry={onRetry}
        getId={(r) => `${r.kind}-${r.id}`}
        title={recordTitle}
        subtitle={(r) => `#${linkOf(r).order?.order_number || "No order"} · ${customerOf(r)}`}
        media={(r) => <Thumb src={imageOf(r)} kind={r.kind} />}
        cardMedia={(r) => (
          <>
            <Thumb src={imageOf(r)} kind={r.kind} large />
            <span className="pointer-events-none absolute right-2 top-2 rounded-full bg-background/90 px-2 py-0.5 text-[11px] font-medium shadow-sm">{r.kind === "proof" ? `Proof v${r.proof.revision_number || 1}` : "Artwork"}</span>
          </>
        )}
        badge={(r) => <Badge className={cn("border", statusTone(recordStatus(r)))}>{human(recordStatus(r))}</Badge>}
        meta={(r) => (
          <span className="flex flex-wrap items-center gap-x-2">
            <span>{linkOf(r).item?.products?.name || "No product"}</span>
            <span className="text-muted-foreground/70">· {r.kind === "artwork" ? fileSize(r.artwork.file_size_bytes) : `Revision ${r.proof.revision_number || 1}`}</span>
            <span className="text-muted-foreground/70">· {formatDate(recordCreated(r))}</span>
          </span>
        )}
        columns={columns}
        sorts={sorts}
        defaultSort={{ id: "created", dir: "desc" }}
        searchText={(r) => {
          const link = linkOf(r);
          return [r.kind, recordTitle(r), human(recordStatus(r)), link.order?.order_number, link.user?.full_name, link.user?.email, link.order?.customer_email, link.item?.products?.name, link.item?.products?.category]
            .filter(Boolean)
            .join(" ");
        }}
        filters={filters}
        stats={stats}
        boards={boards}
        dates={dates}
        actions={actions}
        onOpen={onOpen}
        storageKey="admin-artwork-files"
        defaultView="cards"
        noun={RECORD_NOUN}
        empty="No artwork or proofs yet."
        message={message}
      />
      {footer}
    </>
  );
}

// ─── Designer drafts collection ───────────────────────────────────────────────

function DraftsCollection({
  drafts,
  users,
  products,
  orders,
  mockupsByDraft,
  loading,
  error,
  onRetry,
}: {
  drafts: DesignDraft[];
  users: AdminDashboardData["users"];
  products: AdminDashboardData["products"];
  orders: AdminDashboardData["orders"];
  mockupsByDraft: Record<string, { id: string; image_url: string }[]>;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}) {
  const userById = useMemo(() => new Map(users.map((user) => [user.id, user])), [users]);
  const productById = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);
  const orderById = useMemo(() => new Map(orders.map((order) => [order.id, order])), [orders]);
  const customerOf = useCallback((d: DesignDraft) => (d.user_id ? userById.get(d.user_id) : undefined), [userById]);
  const productName = useCallback((d: DesignDraft) => (d.product_id ? productById.get(d.product_id)?.name : null) || d.product_label || d.product_key || "—", [productById]);
  const orderOf = useCallback((d: DesignDraft) => (d.order_id ? orderById.get(d.order_id) : undefined), [orderById]);
  const statusOf = (d: DesignDraft) => d.status || "draft";
  const imageOf = useCallback((d: DesignDraft) => d.preview_image_url || mockupsByDraft[d.id]?.[0]?.image_url || null, [mockupsByDraft]);
  const productKeys = useMemo(() => [...new Set(drafts.map((d) => productName(d)).filter((name) => name !== "—"))].sort(), [drafts, productName]);
  const knownStatuses = useMemo(() => [...new Set([...draftStatuses, ...drafts.map(statusOf)])], [drafts]);

  const columns: CollectionColumn<DesignDraft>[] = useMemo(
    () => [
      {
        id: "thumb",
        label: "Preview",
        hideLabel: true,
        className: "w-16",
        cell: (d) =>
          imageOf(d) ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={imageOf(d) as string} alt="" className="h-10 w-14 rounded border object-cover" />
          ) : (
            <span className="flex h-10 w-14 items-center justify-center rounded border bg-muted text-muted-foreground"><Sparkles className="h-4 w-4" /></span>
          ),
      },
      {
        id: "design",
        label: "Design",
        sort: (d) => (d.title || "").toLowerCase(),
        className: "min-w-[12rem]",
        cell: (d) => (
          <div className="min-w-0">
            <div className="truncate font-medium">{d.title || "Untitled design"}</div>
            {d.notes && <div className="line-clamp-1 text-xs text-muted-foreground">{d.notes}</div>}
          </div>
        ),
      },
      {
        id: "customer",
        label: "Customer",
        sort: (d) => customerOf(d)?.full_name?.toLowerCase() ?? null,
        cell: (d) => (
          <div className="min-w-0">
            <div className="truncate font-medium">{customerOf(d)?.full_name || "Guest"}</div>
            <div className="truncate text-xs text-muted-foreground">{customerOf(d)?.email || "—"}</div>
          </div>
        ),
      },
      { id: "product", label: "Product", sort: (d) => productName(d).toLowerCase(), cell: (d) => productName(d) },
      { id: "status", label: "Status", sort: (d) => knownStatuses.indexOf(statusOf(d)), cell: (d) => <Badge className={cn("border", draftStatusTone(statusOf(d)))}>{human(statusOf(d))}</Badge> },
      { id: "mockups", label: "Mockups", sort: (d) => mockupsByDraft[d.id]?.length ?? 0, className: "text-right tabular-nums", cell: (d) => mockupsByDraft[d.id]?.length ?? 0 },
      { id: "order", label: "Order", sort: (d) => orderOf(d)?.order_number ?? null, cell: (d) => (orderOf(d) ? <span className="font-mono text-xs">#{orderOf(d)?.order_number}</span> : <span className="text-xs text-muted-foreground">No order</span>) },
      { id: "saved", label: "Last saved", sort: (d) => d.last_saved_at, className: "whitespace-nowrap", cell: (d) => formatDate(d.last_saved_at) },
    ],
    [customerOf, imageOf, knownStatuses, mockupsByDraft, orderOf, productName],
  );

  const filters: CollectionFilter<DesignDraft>[] = useMemo(
    () => [
      ...knownStatuses.filter((status) => drafts.some((d) => statusOf(d) === status)).map((status) => ({ id: `status-${status}`, label: human(status), group: "Status", test: (d: DesignDraft) => statusOf(d) === status })),
      ...productKeys.map((name) => ({ id: `product-${name}`, label: name, group: "Product", test: (d: DesignDraft) => productName(d) === name })),
      { id: "has-order", label: "Ordered", icon: Link2, test: (d) => Boolean(d.order_id) },
      { id: "has-mockups", label: "Has mockups", icon: ImageIcon, test: (d) => (mockupsByDraft[d.id]?.length ?? 0) > 0 },
      { id: "guest", label: "Guest (no account)", test: (d) => !d.user_id },
    ],
    [drafts, knownStatuses, mockupsByDraft, productKeys, productName],
  );

  const dates: CollectionDate<DesignDraft>[] = useMemo(
    () => [
      { id: "saved", label: "Last saved", get: (d) => d.last_saved_at },
      { id: "created", label: "Started", get: (d) => d.created_at },
    ],
    [],
  );

  // There's no admin API to change a draft's status, so the board is view-only.
  const boards: CollectionBoard<DesignDraft>[] = useMemo(
    () => [{ id: "status", label: "Status", lanes: knownStatuses.map((status) => ({ id: status, label: <Badge className={cn("border", draftStatusTone(status))}>{human(status)}</Badge>, droppable: false })), lane: statusOf }],
    [knownStatuses],
  );

  const stats: CollectionStat<DesignDraft>[] = useMemo(
    () => [
      { id: "drafts", label: "Design drafts", icon: Sparkles, value: (shown, all) => (shown.length === all.length ? all.length : `${shown.length} / ${all.length}`), hint: () => "Online designer saves" },
      { id: "ready", label: "Ready for review", icon: Hourglass, tone: "warn", filter: "status-ready_for_review", value: (shown) => shown.filter((d) => (d.status || "draft") === "ready_for_review").length },
      { id: "ordered", label: "Ordered", icon: ShoppingBag, tone: "good", filter: "has-order", value: (shown) => shown.filter((d) => Boolean(d.order_id)).length },
      { id: "mockups", label: "With mockups", icon: ImageIcon, filter: "has-mockups", value: (shown) => shown.filter((d) => (mockupsByDraft[d.id]?.length ?? 0) > 0).length },
      { id: "guest", label: "Guests", icon: Link2, filter: "guest", value: (shown) => shown.filter((d) => !d.user_id).length, hint: () => "No account yet" },
    ],
    [mockupsByDraft],
  );

  const actions: CollectionAction<DesignDraft>[] = [
    {
      label: "Export CSV",
      icon: Download,
      run: (rows) =>
        exportCsv(
          "design-drafts",
          rows,
          [
            ["id", (d) => d.id],
            ["title", (d) => d.title],
            ["status", (d) => statusOf(d)],
            ["customer", (d) => customerOf(d)?.full_name],
            ["email", (d) => customerOf(d)?.email],
            ["product", (d) => productName(d)],
            ["order_number", (d) => orderOf(d)?.order_number],
            ["preview_image_url", (d) => d.preview_image_url],
            ["mockups", (d) => (mockupsByDraft[d.id] ?? []).map((m) => m.image_url)],
            ["notes", (d) => d.notes],
            ["last_saved_at", (d) => d.last_saved_at],
            ["created_at", (d) => d.created_at],
          ],
          DRAFT_NOUN,
        ),
    },
  ];

  return (
    <CollectionView<DesignDraft>
      items={drafts}
      loading={loading}
      error={error}
      onRetry={onRetry}
      getId={(d) => d.id}
      title={(d) => d.title || "Untitled design"}
      subtitle={(d) => `${customerOf(d)?.full_name || "Guest"} · ${productName(d)}`}
      media={(d) =>
        imageOf(d) ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={imageOf(d) as string} alt="" className="h-9 w-9 shrink-0 rounded-lg border object-cover" />
        ) : (
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"><Sparkles className="h-4 w-4" /></span>
        )
      }
      cardMedia={(d) =>
        imageOf(d) ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={imageOf(d) as string} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-muted-foreground">
            <Sparkles className="h-8 w-8 opacity-60" />
            <span className="text-[11px]">No preview</span>
          </div>
        )
      }
      badge={(d) => (
        <>
          <Badge className={cn("border", draftStatusTone(statusOf(d)))}>{human(statusOf(d))}</Badge>
          {(mockupsByDraft[d.id]?.length ?? 0) > 0 && <Badge variant="outline">{mockupsByDraft[d.id].length} mockup{mockupsByDraft[d.id].length === 1 ? "" : "s"}</Badge>}
        </>
      )}
      meta={(d) => (
        <span>
          {orderOf(d) ? <span className="font-mono">#{orderOf(d)?.order_number}</span> : "No order"}
          <span className="text-muted-foreground/70"> · Saved {formatDate(d.last_saved_at)}</span>
        </span>
      )}
      columns={columns}
      defaultSort={{ id: "saved", dir: "desc" }}
      searchText={(d) => [d.title, d.notes, statusOf(d), customerOf(d)?.full_name, customerOf(d)?.email, productName(d), d.product_key, orderOf(d)?.order_number].filter(Boolean).join(" ")}
      filters={filters}
      stats={stats}
      boards={boards}
      dates={dates}
      actions={actions}
      preview={(d) => (
        <div className="space-y-4">
          <div className="relative aspect-[4/3] overflow-hidden rounded-2xl border bg-muted">
            {imageOf(d) ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={imageOf(d) as string} alt={d.title || "Design preview"} className="h-full w-full object-contain" />
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-2 text-sm text-muted-foreground"><Sparkles className="h-8 w-8 opacity-60" /> No preview image</div>
            )}
          </div>
          {(mockupsByDraft[d.id]?.length ?? 0) > 0 && (
            <div>
              <p className="mb-2 text-xs font-medium text-muted-foreground">Photorealistic mockups</p>
              <div className="grid grid-cols-3 gap-2">
                {mockupsByDraft[d.id].map((m) => (
                  <a key={m.id} href={m.image_url} target="_blank" rel="noreferrer" title="Open mockup" className="overflow-hidden rounded-lg border">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={m.image_url} alt="Mockup" className="aspect-[4/3] h-full w-full object-cover" />
                  </a>
                ))}
              </div>
            </div>
          )}
          <DetailList
            rows={[
              ["Status", <Badge key="status" className={cn("border", draftStatusTone(statusOf(d)))}>{human(statusOf(d))}</Badge>],
              ["Customer", customerOf(d) ? `${customerOf(d)?.full_name || "Customer"}${customerOf(d)?.email ? ` · ${customerOf(d)?.email}` : ""}` : "Guest"],
              ["Product", productName(d)],
              ["Order", orderOf(d) ? `#${orderOf(d)?.order_number}` : null],
              ["Notes", d.notes || null],
              ["Last saved", formatDate(d.last_saved_at)],
              ["Started", formatDate(d.created_at)],
            ]}
          />
        </div>
      )}
      previewActions={(d) =>
        d.preview_image_url ? (
          <Button size="sm" variant="outline" asChild>
            <a href={d.preview_image_url} target="_blank" rel="noreferrer"><ExternalLink className="h-4 w-4" /> Open preview</a>
          </Button>
        ) : null
      }
      storageKey="admin-artwork-drafts"
      urlPrefix="d_"
      defaultView="cards"
      noun={DRAFT_NOUN}
      empty="No designer drafts yet."
    />
  );
}

function getRecordLinks(record: ArtworkRecord, data: { orders: AdminDashboardData["orders"]; orderItems: AdminDashboardData["orderItems"]; users: AdminDashboardData["users"] }) {
  const orderItemId = record.kind === "artwork" ? record.artwork.order_item_id : record.proof.order_item_id;
  const item = data.orderItems.find((line) => line.id === orderItemId) ?? null;
  const orderId = record.kind === "artwork" ? record.artwork.order_id || item?.order_id : item?.order_id;
  const order = data.orders.find((candidate) => candidate.id === orderId) ?? null;
  const userId = record.kind === "artwork" ? record.artwork.user_id || order?.user_id : order?.user_id;
  const user = data.users.find((candidate) => candidate.id === userId) ?? null;
  return { item, order, user };
}

function MiniRow({ title, detail, value }: { title: string; detail: string; value: string }) {
  return <div className="flex items-center justify-between gap-3 rounded-lg border bg-background/35 p-3"><div className="min-w-0"><div className="truncate text-sm font-medium">{title}</div><div className="truncate text-xs text-muted-foreground">{detail}</div></div><Badge variant="outline">{value}</Badge></div>;
}

function UploadArtworkSheet({ open, onOpenChange, data, onUploaded }: { open: boolean; onOpenChange: (open: boolean) => void; data: AdminDashboardData | null; onUploaded: (record?: { kind: "artwork" | "proof"; id: string }) => Promise<void> }) {
  const orders = data?.orders ?? [];
  const orderItems = data?.orderItems ?? [];
  const users = data?.users ?? [];
  const [mode, setMode] = useState<"artwork" | "proof">("proof");
  const [orderId, setOrderId] = useState("none");
  const [orderItemId, setOrderItemId] = useState("none");
  const [status, setStatus] = useState("proof_sent");
  const [file, setFile] = useState<File | null>(null);
  const [dpi, setDpi] = useState("");
  const [colorMode, setColorMode] = useState("CMYK");
  const [adminComments, setAdminComments] = useState("");
  const [customerComments, setCustomerComments] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!open) return;
    setOrderId(orders[0]?.id || "none");
    setOrderItemId("none");
    setStatus(mode === "proof" ? "proof_sent" : "waiting_for_file_review");
    setMessage("");
  }, [mode, open, orders]);

  const selectedOrder = orders.find((order) => order.id === orderId);
  const selectedItems = orderItems.filter((item) => item.order_id === orderId);
  const selectedUser = users.find((user) => user.id === selectedOrder?.user_id);

  async function upload() {
    if (!file || orderId === "none" || orderItemId === "none") {
      setMessage("Choose an order, line item, and file before uploading.");
      return;
    }
    setSaving(true);
    setMessage("Uploading file...");
    try {
      const result = await uploadAdminArtwork({
        mode,
        file,
        orderId,
        orderItemId,
        userId: selectedOrder?.user_id || "",
        status,
        adminComments,
        customerComments,
        dpi,
        colorMode,
      });
      const uploaded = result.proof ? { kind: "proof" as const, id: result.proof.id } : result.artwork ? { kind: "artwork" as const, id: result.artwork.id } : undefined;
      await onUploaded(uploaded);
      onOpenChange(false);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not upload file.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="overflow-y-auto sm:max-w-[60rem]">
        <SheetHeader><SheetTitle>Upload artwork or proof</SheetTitle><SheetDescription>Add customer artwork or a proof PDF/image and connect it to the order, customer, product, and production queue.</SheetDescription></SheetHeader>
        <div className="mt-6 space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <FieldSelect label="Type" value={mode} onChange={(value) => setMode(value as "artwork" | "proof")} items={[{ value: "proof", label: "Proof" }, { value: "artwork", label: "Artwork file" }]} />
            <FieldSelect label="Order" value={orderId} onChange={(value) => { setOrderId(value); setOrderItemId("none"); }} items={orders.map((order) => ({ value: order.id, label: `#${order.order_number || order.id.slice(0, 8)} - ${order.users?.full_name || order.customer_email || "Customer"}` }))} placeholder="Select order" />
            <FieldSelect label="Line item / product" value={orderItemId} onChange={setOrderItemId} items={selectedItems.map((item) => ({ value: item.id, label: `${item.products?.name || "Product"} - Qty ${item.quantity || 1}` }))} placeholder="Select line item" />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <FieldSelect label="Review status" value={status} onChange={setStatus} items={reviewStatuses.map((item) => ({ value: item, label: human(item) }))} />
            <div><div className="mb-1.5 text-xs font-medium text-muted-foreground">DPI</div><Input value={dpi} onChange={(event) => setDpi(event.target.value)} placeholder="300" /></div>
            <div><div className="mb-1.5 text-xs font-medium text-muted-foreground">Color mode</div><Input value={colorMode} onChange={(event) => setColorMode(event.target.value)} placeholder="CMYK" /></div>
          </div>
          <div><div className="mb-1.5 text-xs font-medium text-muted-foreground">File</div><Input type="file" onChange={(event) => setFile(event.target.files?.[0] ?? null)} /></div>
          <div className="grid gap-3 sm:grid-cols-2"><LinkedMeta label="Customer" value={selectedUser?.full_name || selectedOrder?.customer_email || "Not selected"} subvalue={selectedOrder?.customer_phone || selectedUser?.email || undefined} /><LinkedMeta label="Order status" value={selectedOrder ? `${human(selectedOrder.status)} / ${human(selectedOrder.production_status)}` : "Not selected"} subvalue="Artwork updates production status automatically" /></div>
          <div><div className="mb-1.5 text-xs font-medium text-muted-foreground">Admin notes</div><Textarea value={adminComments} onChange={(event) => setAdminComments(event.target.value)} placeholder="Proof notes, file issues, bleed, DPI, color, finishing details..." /></div>
          <div><div className="mb-1.5 text-xs font-medium text-muted-foreground">Customer-facing comments</div><Textarea value={customerComments} onChange={(event) => setCustomerComments(event.target.value)} placeholder="Optional note visible to customer." /></div>
          {message && <div className="rounded-lg border bg-background/35 p-3 text-sm text-muted-foreground">{message}</div>}
          <div className="flex gap-2"><Button className="flex-1" onClick={upload} disabled={saving}>{saving ? "Uploading..." : mode === "proof" ? "Upload and send proof" : "Upload artwork"}</Button><Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button></div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function ArtworkReviewSheet({ record, data, open, onOpenChange, onSaved }: { record: ArtworkRecord | null; data: AdminDashboardData | null; open: boolean; onOpenChange: (open: boolean) => void; onSaved: (record?: { kind: "artwork" | "proof"; id: string }) => Promise<void> }) {
  const [status, setStatus] = useState("waiting_for_file_review");
  const [adminComments, setAdminComments] = useState("");
  const [customerComments, setCustomerComments] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const links = record && data ? getRecordLinks(record, data) : null;

  useEffect(() => {
    if (!record) return;
    setStatus(record.kind === "artwork" ? record.artwork.review_status || "waiting_for_file_review" : record.proof.status || "proof_sent");
    setAdminComments(record.kind === "artwork" ? record.artwork.admin_comments || "" : record.proof.admin_comments || "");
    setCustomerComments(record.kind === "artwork" ? record.artwork.customer_comments || "" : record.proof.customer_comments || "");
    setMessage("");
  }, [record]);

  async function save() {
    if (!record) return;
    setSaving(true);
    setMessage("Saving review...");
    try {
      await updateAdminArtworkReview({ type: record.kind, id: record.id, status, adminComments, customerComments });
      await onSaved({ kind: record.kind, id: record.id });
      setMessage("Review saved.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save review.");
    } finally {
      setSaving(false);
    }
  }

  if (!record) return null;
  const title = record.kind === "artwork" ? record.artwork.filename : `Proof v${record.proof.revision_number || 1}`;
  const path = record.kind === "artwork" ? record.artwork.storage_path : record.proof.storage_path;
  const proofUrl = record.kind === "proof" ? record.proof.proof_url : "";

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="overflow-y-auto sm:max-w-[60rem]">
        <SheetHeader><SheetTitle>{title}</SheetTitle><SheetDescription>{human(record.kind)} connected to {links?.order?.order_number ? `order #${links.order.order_number}` : "an order line item"}</SheetDescription></SheetHeader>
        <div className="mt-6 space-y-4">
          <div className="grid gap-3 sm:grid-cols-3"><LinkedMeta label="Customer" value={links?.user?.full_name || links?.order?.customer_email || "Not linked"} subvalue={links?.user?.company || links?.order?.customer_phone || undefined} /><LinkedMeta label="Product" value={links?.item?.products?.name || "No product"} subvalue={links?.item?.products?.category || undefined} /><LinkedMeta label="Storage" value={path} subvalue={record.kind === "artwork" ? fileSize(record.artwork.file_size_bytes) : proofUrl} /></div>
          <FieldSelect label="Review status" value={status} onChange={setStatus} items={reviewStatuses.map((item) => ({ value: item, label: human(item) }))} />
          <div><div className="mb-1.5 text-xs font-medium text-muted-foreground">Admin notes</div><Textarea value={adminComments} onChange={(event) => setAdminComments(event.target.value)} /></div>
          <div><div className="mb-1.5 text-xs font-medium text-muted-foreground">Customer-facing comments</div><Textarea value={customerComments} onChange={(event) => setCustomerComments(event.target.value)} /></div>
          {proofUrl && <Button variant="outline" asChild><a href={proofUrl} target="_blank" rel="noreferrer">Open proof</a></Button>}
          {message && <div className="rounded-lg border bg-background/35 p-3 text-sm text-muted-foreground">{message}</div>}
          <div className="flex gap-2"><Button onClick={save} disabled={saving}><Send className="h-4 w-4" /> {saving ? "Saving..." : "Save review"}</Button><Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button></div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function FieldSelect({ label, value, onChange, items, placeholder }: { label: string; value: string; onChange: (value: string) => void; items: { value: string; label: string }[]; placeholder?: string }) {
  return <div><div className="mb-1.5 text-xs font-medium text-muted-foreground">{label}</div><Select value={value} onValueChange={onChange}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{placeholder && <SelectItem value="none">{placeholder}</SelectItem>}{items.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectContent></Select></div>;
}

function LinkedMeta({ label, value, subvalue }: { label: string; value: string; subvalue?: string }) {
  return <div className="rounded-lg border bg-secondary/25 px-3 py-2"><div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</div><div className="mt-1 break-words text-sm font-medium">{value}</div>{subvalue && <div className="mt-1 break-words text-xs text-muted-foreground">{subvalue}</div>}</div>;
}
