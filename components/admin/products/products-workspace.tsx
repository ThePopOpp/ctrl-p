"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Archive,
  CircleDot,
  Copy,
  Download,
  ExternalLink,
  EyeOff,
  GitCompareArrows,
  FileUp,
  FolderInput,
  ImageOff,
  ImagePlus,
  Package,
  Palette,
  Pencil,
  Percent,
  Plus,
  RefreshCw,
  Rocket,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Trash2,
  TrendingUp,
  XCircle,
  CheckCircle2,
} from "lucide-react";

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
import { fmtDate, fmtDateTime, usd } from "@/components/admin/pipeline/pipeline-ui";
import { ImportProductsSheet } from "@/components/admin/import-products-sheet";
import { AiImportDialog } from "@/components/admin/products/ai-import-dialog";
import { CostAgeCell, costAgeDays, useCostAges } from "@/components/admin/products/cost-age";
import { PricingTiersSheet } from "@/components/admin/products/pricing-tiers-sheet";
import {
  PriceCell,
  ProductThumb,
  STATUS_META,
  StatusBadge,
  downloadCsv,
  effectivePrice,
  hasDescription,
  methodLabel,
  productsToCsv,
  saleState,
  vendorLabel,
} from "@/components/admin/products/product-ui";
import { SaleDialog, type SaleInput } from "@/components/admin/products/sale-dialog";
import { ShareProductDialog, productUrl } from "@/components/admin/products/share-product-dialog";
import { Button } from "@/components/ui/button";
import { getCurrentAdminProfile } from "@/lib/admin/admin-api";
import { apiRequest, errorMessage } from "@/lib/pipeline/client";
import { PRODUCT_STATUSES, type AdminProduct, type ProductStatus } from "@/lib/products/admin-types";
import { FINANCE_ROLES, roleIn } from "@/lib/rbac/roles";
import { cn } from "@/lib/utils";
import { hasPendingChanges, isVendorPendingReview, pendingChangesOf } from "@/lib/vendor/product-review";

/** Vendor-submitted products and vendor edits wait here for staff (lib/vendor/product-review.ts). */
function VendorReviewBadge({ product }: { product: AdminProduct }) {
  if (!isVendorPendingReview(product)) return null;
  const edits = hasPendingChanges(product);
  const fields = Object.keys(pendingChangesOf(product)).join(", ");
  return (
    <span
      className="inline-flex items-center whitespace-nowrap rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300"
      title={edits ? `The vendor changed: ${fields}. The store shows the approved version until you approve the edits (More → Approve vendor edits).` : "Submitted from the vendor dashboard. Publish to approve, or archive to reject."}
    >
      {edits ? "Vendor: edits pending" : "Vendor: pending review"}
    </span>
  );
}

/** "name: Old → New" lines for the approve / reject dialogs. */
function vendorEditSummary(rows: AdminProduct[]) {
  return rows
    .filter((r) => hasPendingChanges(r))
    .slice(0, 5)
    .map((r) => {
      const pending = pendingChangesOf(r);
      const current = r as unknown as Record<string, unknown>;
      const show = (v: unknown) => {
        const text = v === null || v === undefined || v === "" ? "(empty)" : typeof v === "string" ? v : JSON.stringify(v);
        return text.length > 60 ? `${text.slice(0, 57)}…` : text;
      };
      const lines = Object.keys(pending).map((field) => `${field}: ${show(current[field])} → ${show(pending[field])}`);
      return `${r.name} — ${lines.join("; ")}`;
    })
    .join("\n");
}

// /admin/products: the catalog as a CollectionView workspace. Every view,
// filter and quick action works on the list loaded from GET /api/admin/products;
// changes go through /api/admin/products/bulk and the list reloads after.

type BulkAction = "status" | "category" | "markup" | "sale" | "end_sale" | "designer" | "duplicate" | "archive" | "delete";
type BulkResult = { id: string; ok: boolean; error?: string; mode?: "hard" | "soft"; new_id?: string; name?: string };
type BulkResponse = { action: BulkAction; results: BulkResult[]; ok_count: number; failed_count: number };

const NO_CATEGORY = "__none__";
const plural = (n: number, one = "product", many = "products") => `${n} ${n === 1 ? one : many}`;
const STATUS_ORDER: Record<ProductStatus, number> = { active: 0, draft: 1, archived: 2 };

/** "Archived 3 products." / "Archived 2 products. 1 failed: …" */
function summarize(response: BulkResponse, verb: string): CollectionMessage {
  const failed = response.results.filter((r) => !r.ok);
  const warnings = response.results.filter((r) => r.ok && r.error);
  const parts: string[] = [];
  if (response.ok_count) parts.push(`${verb} ${plural(response.ok_count)}.`);
  if (failed.length) {
    const first = failed[0];
    parts.push(`${failed.length} failed${first.name ? ` (${first.name})` : ""}: ${first.error ?? "unknown error"}`);
  }
  if (warnings.length) parts.push(warnings[0].error ?? "");
  return { text: parts.join(" ") || "Nothing changed.", error: response.ok_count === 0 };
}

export function ProductsWorkspace() {
  const router = useRouter();
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [message, setMessage] = useState<CollectionMessage | null>(null);
  const [shareFor, setShareFor] = useState<AdminProduct[] | null>(null);
  const [saleFor, setSaleFor] = useState<AdminProduct[] | null>(null);
  const [aiOpen, setAiOpen] = useState(false);
  const [csvOpen, setCsvOpen] = useState(false);
  const [tiersOpen, setTiersOpen] = useState(false);
  // Markup and sales move prices: only FINANCE roles see those actions (the bulk API enforces the same).
  const [canPrice, setCanPrice] = useState(false);

  useEffect(() => {
    getCurrentAdminProfile()
      .then((profile) => setCanPrice(roleIn(profile?.role, FINANCE_ROLES)))
      .catch(() => setCanPrice(false));
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await apiRequest<{ products: AdminProduct[] }>("/api/admin/products");
      setProducts(response.products ?? []);
      setLoadError(null);
    } catch (error) {
      setLoadError(errorMessage(error, "Couldn't load products."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const bulk = useCallback(
    async (rows: AdminProduct[], action: BulkAction, value?: unknown) => {
      try {
        return await apiRequest<BulkResponse>("/api/admin/products/bulk", { method: "POST", body: { ids: rows.map((r) => r.id), action, value } });
      } finally {
        void load();
      }
    },
    [load],
  );

  const patchLocal = (ids: string[], patch: Partial<AdminProduct>) =>
    setProducts((list) => list.map((p) => (ids.includes(p.id) ? { ...p, ...patch } : p)));

  // ── Derived lists ──
  const categories = useMemo(
    () => [...new Set(products.map((p) => p.category?.trim()).filter((c): c is string => Boolean(c)))].sort((a, b) => a.localeCompare(b)),
    [products],
  );
  const vendors = useMemo(() => [...new Set(products.map((p) => p.vendor ?? "in_house"))].sort(), [products]);
  const methods = useMemo(() => [...new Set(products.map((p) => p.pricing_method ?? "flat"))].sort(), [products]);

  // Stat tiles for the rows that match the search and chips; most toggle their chip.
  const stats: CollectionStat<AdminProduct>[] = useMemo(
    () => [
      { id: "total", label: "Products", icon: Package, value: (shown) => shown.length.toLocaleString(), hint: (shown, all) => (shown.length === all.length ? "In the catalog" : `of ${all.length.toLocaleString()}`) },
      { id: "active", label: "Active", icon: Rocket, tone: "good", filter: "status-active", value: (shown) => shown.filter((p) => p.status === "active").length.toLocaleString() },
      { id: "draft", label: "Draft", icon: Pencil, tone: "warn", filter: "status-draft", value: (shown) => shown.filter((p) => p.status === "draft").length.toLocaleString() },
      { id: "archived", label: "Archived", icon: Archive, filter: "status-archived", value: (shown) => shown.filter((p) => p.status === "archived").length.toLocaleString() },
      { id: "on-sale", label: "On sale", icon: Percent, filter: "on-sale", value: (shown) => shown.filter((p) => saleState(p) === "live").length.toLocaleString() },
      { id: "designer", label: "Designer", icon: Palette, filter: "designer", value: (shown) => shown.filter((p) => p.customizer_enabled).length.toLocaleString() },
      { id: "no-image", label: "Missing image", icon: ImageOff, tone: "warn", filter: "no-image", value: (shown) => shown.filter((p) => !p.image_url).length.toLocaleString() },
      { id: "vendor-review", label: "Vendor edits to review", icon: CheckCircle2, tone: "bad", filter: "vendor-pending-review", value: (shown) => shown.filter((p) => isVendorPendingReview(p)).length.toLocaleString() },
    ],
    [],
  );

  // ── Columns, sorts, filters ──
  const productIds = useMemo(() => products.map((p) => p.id), [products]);
  const costAges = useCostAges(productIds);

  const columns: CollectionColumn<AdminProduct>[] = useMemo(
    () => [
      { id: "image", label: "Image", hideLabel: true, className: "w-14", cell: (p) => <ProductThumb product={p} /> },
      {
        id: "name",
        label: "Product",
        sort: (p) => p.name.toLowerCase(),
        className: "min-w-[14rem]",
        cell: (p) => (
          <div className="min-w-0">
            <p className="truncate font-medium">{p.name}</p>
            <p className="truncate font-mono text-[11px] text-muted-foreground">{p.sku}</p>
          </div>
        ),
      },
      { id: "category", label: "Category", sort: (p) => p.category?.toLowerCase() ?? null, cell: (p) => p.category || <span className="text-muted-foreground">—</span> },
      { id: "status", label: "Status", sort: (p) => STATUS_ORDER[p.status] ?? 9, cell: (p) => <span className="inline-flex items-center gap-1"><StatusBadge status={p.status} /><VendorReviewBadge product={p} /></span> },
      { id: "vendor", label: "Vendor", sort: (p) => vendorLabel(p.vendor), cell: (p) => <span className="whitespace-nowrap">{vendorLabel(p.vendor)}</span> },
      { id: "method", label: "Pricing", sort: (p) => methodLabel(p.pricing_method), cell: (p) => <span className="whitespace-nowrap text-muted-foreground">{methodLabel(p.pricing_method)}</span> },
      { id: "price", label: "Price", sort: (p) => effectivePrice(p), className: "whitespace-nowrap", cell: (p) => <PriceCell product={p} /> },
      { id: "markup", label: "Markup", sort: (p) => Number(p.markup_pct), className: "text-right tabular-nums", cell: (p) => `${Number(p.markup_pct ?? 0)}%` },
      {
        id: "cost_age",
        label: "Cost age",
        className: "whitespace-nowrap",
        sort: (p) => costAgeDays({ latest_cost_at: costAges.latest[p.id] }) ?? -1,
        cell: (p) => <CostAgeCell days={costAgeDays({ latest_cost_at: costAges.latest[p.id] })} />,
      },
      {
        id: "designer",
        label: "Designer",
        sort: (p) => (p.customizer_enabled ? 0 : 1),
        className: "text-center",
        cell: (p) =>
          p.customizer_enabled ? (
            <Palette className="mx-auto h-4 w-4 text-primary" aria-label="Designer enabled" />
          ) : (
            <span className="text-muted-foreground" aria-label="Designer off">·</span>
          ),
      },
      { id: "updated", label: "Updated", sort: (p) => p.updated_at, className: "whitespace-nowrap text-muted-foreground", cell: (p) => fmtDate(p.updated_at) },
    ],
    [costAges.latest],
  );

  const sorts: CollectionSort<AdminProduct>[] = useMemo(() => [{ id: "created", label: "Created", get: (p) => p.created_at }], []);

  const filters: CollectionFilter<AdminProduct>[] = useMemo(
    () => [
      ...PRODUCT_STATUSES.map((s) => ({ id: `status-${s}`, label: STATUS_META[s].label, group: "Status", test: (p: AdminProduct) => p.status === s })),
      { id: "vendor-pending-review", label: "Vendor: pending review", group: "Status", test: (p: AdminProduct) => isVendorPendingReview(p) },
      ...categories.map((c) => ({ id: `cat-${c}`, label: c, group: "Category", test: (p: AdminProduct) => p.category?.trim() === c })),
      ...vendors.map((v) => ({ id: `vendor-${v}`, label: vendorLabel(v), group: "Vendor", test: (p: AdminProduct) => (p.vendor ?? "in_house") === v })),
      ...methods.map((m) => ({ id: `method-${m}`, label: methodLabel(m), group: "Pricing", test: (p: AdminProduct) => (p.pricing_method ?? "flat") === m })),
      { id: "on-sale", label: "On sale now", icon: Percent, test: (p) => saleState(p) === "live" },
      { id: "designer", label: "Designer enabled", icon: Palette, test: (p) => p.customizer_enabled },
      { id: "has-image", label: "Has image", icon: ImagePlus, test: (p) => Boolean(p.image_url) },
      { id: "no-image", label: "Missing image", icon: ImageOff, test: (p) => !p.image_url },
      { id: "no-description", label: "Missing description", icon: XCircle, test: (p) => !hasDescription(p) },
    ],
    [categories, vendors, methods],
  );

  const dates: CollectionDate<AdminProduct>[] = useMemo(
    () => [
      { id: "created", label: "Created", get: (p) => p.created_at },
      { id: "updated", label: "Updated", get: (p) => p.updated_at },
      { id: "sale_start", label: "Sale starts", get: (p) => p.sale_starts_at },
      { id: "sale_end", label: "Sale ends", get: (p) => p.sale_ends_at },
    ],
    [],
  );

  // ── Board: by status (drag to change status) or by category ──
  const boards: CollectionBoard<AdminProduct>[] = useMemo(
    () => [
      {
        id: "status",
        label: "Status",
        lanes: PRODUCT_STATUSES.map((s) => ({ id: s, label: <StatusBadge status={s} /> })),
        lane: (p) => p.status,
        onMove: async (rows, lane) => {
          const status = lane as ProductStatus;
          patchLocal(rows.map((r) => r.id), { status, active: status === "active" });
          return summarize(await bulk(rows, "status", status), `Moved to ${STATUS_META[status].label}:`);
        },
      },
      {
        id: "category",
        label: "Category",
        lanes: [
          ...categories.map((c) => ({ id: c, label: c })),
          ...(products.some((p) => !p.category?.trim()) ? [{ id: NO_CATEGORY, label: <span className="text-muted-foreground">No category</span>, droppable: false }] : []),
        ],
        lane: (p) => p.category?.trim() || NO_CATEGORY,
        onMove: async (rows, lane) => {
          if (lane === NO_CATEGORY) return null;
          patchLocal(rows.map((r) => r.id), { category: lane });
          return summarize(await bulk(rows, "category", lane), `Moved to ${lane}:`);
        },
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- patchLocal is stable in effect (setState)
    [categories, products, bulk],
  );

  // ── Quick actions ──
  const vendorReview = async (rows: AdminProduct[], action: "approve" | "reject") => {
    const todo = rows.filter((r) => hasPendingChanges(r));
    const failures: string[] = [];
    for (const row of todo) {
      try {
        await apiRequest(`/api/admin/products/${row.id}/vendor-review`, { method: "POST", body: { action } });
      } catch (error) {
        failures.push(`${row.name}: ${errorMessage(error)}`);
      }
    }
    void load();
    const done = todo.length - failures.length;
    const verb = action === "approve" ? "Approved" : "Rejected";
    const text = [done ? `${verb} vendor edits on ${plural(done)}.` : "", failures.length ? `${failures.length} failed: ${failures[0]}` : ""].filter(Boolean).join(" ");
    return { text, error: done === 0 };
  };

  const actions: CollectionAction<AdminProduct>[] = [
    {
      label: "Publish",
      icon: Rocket,
      show: (rows) => rows.some((r) => r.status !== "active"),
      run: async (rows) => {
        const todo = rows.filter((r) => r.status !== "active");
        patchLocal(todo.map((r) => r.id), { status: "active", active: true });
        return summarize(await bulk(todo, "status", "active"), "Published");
      },
    },
    { label: "Share", icon: Share2, run: (rows) => setShareFor(rows), disabled: (rows) => (rows.length > 50 ? "Share at most 50 at a time" : null) },
    { label: "Edit", icon: Pencil, single: true, run: (rows) => router.push(`/admin/products/${rows[0].id}`) },
    {
      label: "Status",
      icon: CircleDot,
      options: PRODUCT_STATUSES.map((s) => ({ value: s, label: `Set ${STATUS_META[s].label.toLowerCase()}` })),
      pick: async (rows, value) => summarize(await bulk(rows, "status", value), `Set ${STATUS_META[value as ProductStatus].label.toLowerCase()}:`),
    },
    {
      label: "Category",
      icon: FolderInput,
      input: {
        placeholder: "e.g. Banners",
        submit: "Set category",
        suggestions: categories,
        initial: (rows) => {
          const set = new Set(rows.map((r) => r.category ?? ""));
          return set.size === 1 ? [...set][0] : "";
        },
        validate: (v) => (v.length > 80 ? "80 characters at most." : null),
        onSubmit: async (rows, value) => summarize(await bulk(rows, "category", value), `Moved to ${value}:`),
      },
    },
    {
      label: "Markup %",
      icon: TrendingUp,
      show: () => canPrice,
      input: {
        placeholder: "75",
        submit: "Set markup",
        type: "number",
        min: 0,
        max: 500,
        step: "any",
        initial: (rows) => {
          const set = new Set(rows.map((r) => String(Number(r.markup_pct ?? 0))));
          return set.size === 1 ? [...set][0] : "";
        },
        validate: (v) => {
          const n = Number(v);
          return !Number.isFinite(n) || n < 0 || n > 500 ? "Between 0 and 500." : null;
        },
        onSubmit: async (rows, value) => summarize(await bulk(rows, "markup", Number(value)), `Markup set to ${Number(value)}% on`),
      },
    },
    { label: "Start sale", icon: Percent, show: () => canPrice, run: (rows) => setSaleFor(rows) },
    {
      label: "End sale",
      icon: XCircle,
      show: (rows) => canPrice && rows.some((r) => saleState(r) !== null),
      run: async (rows) => summarize(await bulk(rows.filter((r) => saleState(r) !== null), "end_sale"), "Ended the sale on"),
    },
    {
      label: "Delete",
      icon: Trash2,
      destructive: true,
      confirm: {
        title: (rows) => `Delete ${rows.length === 1 ? `“${rows[0].name}”` : plural(rows.length)}?`,
        description: (rows) => (
          <div className="space-y-2">
            <p>Products that appear on past orders are archived and hidden instead, so order history stays intact. The rest are removed for good.</p>
            {rows.length > 1 && (
              <ul className="max-h-32 list-disc overflow-y-auto pl-5 text-xs">
                {rows.slice(0, 12).map((r) => <li key={r.id}>{r.name}</li>)}
                {rows.length > 12 && <li>and {rows.length - 12} more</li>}
              </ul>
            )}
          </div>
        ),
        confirmLabel: "Delete",
      },
      run: async (rows) => {
        const response = await bulk(rows, "delete");
        const soft = response.results.filter((r) => r.ok && r.mode === "soft").length;
        const message = summarize(response, "Deleted");
        return soft ? { ...message, text: `${message.text} ${plural(soft)} on past orders ${soft === 1 ? "was" : "were"} archived and hidden instead.` } : message;
      },
    },
    // "More" menu
    {
      label: "Duplicate",
      icon: Copy,
      more: true,
      disabled: (rows) => (rows.length > 25 ? "Duplicate at most 25 at a time" : null),
      run: async (rows) => summarize(await bulk(rows, "duplicate"), "Duplicated"),
    },
    {
      label: "Designer",
      icon: Palette,
      more: true,
      options: [
        { value: "on", label: "Enable designer" },
        { value: "off", label: "Disable designer" },
      ],
      pick: async (rows, value) => summarize(await bulk(rows, "designer", value === "on"), value === "on" ? "Designer enabled on" : "Designer disabled on"),
    },
    {
      label: "Generate photo",
      icon: Sparkles,
      more: true,
      disabled: (rows) => (rows.length > 10 ? "Generate at most 10 at a time" : null),
      confirm: {
        title: (rows) => `Generate a product photo for ${rows.length === 1 ? rows[0].name : plural(rows.length)}?`,
        description: "This uses the AI image service once per product and saves the result to each product. It can take a little while.",
        confirmLabel: "Generate",
      },
      run: async (rows, ctx) => {
        let done = 0;
        const failures: string[] = [];
        for (const [index, row] of rows.entries()) {
          ctx.setMessage(`Generating photo ${index + 1} of ${rows.length}: ${row.name}…`);
          try {
            await apiRequest(`/api/admin/products/${row.id}/generate-photo`, { method: "POST", body: {} });
            done += 1;
          } catch (error) {
            failures.push(`${row.name}: ${errorMessage(error)}`);
          }
        }
        void load();
        const text = [done ? `Generated ${done} photo${done === 1 ? "" : "s"}.` : "", failures.length ? `${failures.length} failed: ${failures[0]}` : ""].filter(Boolean).join(" ");
        return { text, error: done === 0 };
      },
    },
    {
      label: "Export CSV",
      icon: Download,
      more: true,
      run: (rows) => {
        downloadCsv(`products-${new Date().toISOString().slice(0, 10)}.csv`, productsToCsv(rows));
        return `Exported ${plural(rows.length)} to CSV.`;
      },
    },
    {
      label: "Unpublish",
      icon: EyeOff,
      more: true,
      show: (rows) => rows.some((r) => r.status === "active"),
      run: async (rows) => {
        const todo = rows.filter((r) => r.status === "active");
        patchLocal(todo.map((r) => r.id), { status: "draft", active: false });
        return summarize(await bulk(todo, "status", "draft"), "Moved to drafts:");
      },
    },
    {
      label: "Approve vendor edits",
      icon: CheckCircle2,
      more: true,
      show: (rows) => rows.some((r) => hasPendingChanges(r)),
      confirm: {
        title: "Approve the vendor's edits?",
        description: (rows) => <span className="whitespace-pre-line">{`The store will show these changes:\n${vendorEditSummary(rows)}`}</span>,
        confirmLabel: "Approve",
      },
      run: (rows) => vendorReview(rows, "approve"),
    },
    {
      label: "Reject vendor edits",
      icon: XCircle,
      more: true,
      show: (rows) => rows.some((r) => hasPendingChanges(r)),
      confirm: {
        title: "Reject the vendor's edits?",
        description: "The product keeps its current, approved version and the vendor's edits are discarded.",
        confirmLabel: "Reject",
      },
      run: (rows) => vendorReview(rows, "reject"),
    },
    {
      label: "Archive",
      icon: Archive,
      more: true,
      show: (rows) => rows.some((r) => r.status !== "archived"),
      run: async (rows) => summarize(await bulk(rows.filter((r) => r.status !== "archived"), "archive"), "Archived"),
    },
  ];

  const applySale = async (sale: SaleInput) => {
    if (!saleFor) return;
    const response = await bulk(saleFor, "sale", sale);
    if (response.ok_count === 0) throw new Error(summarize(response, "").text);
    const when = sale.starts_at ? ` from ${fmtDateTime(sale.starts_at)}` : "";
    const until = sale.ends_at ? ` until ${fmtDateTime(sale.ends_at)}` : "";
    const base = summarize(response, `${sale.pct}% off${when}${until} on`);
    setMessage({ ...base });
  };

  return (
    <div className="space-y-5 pb-32">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">Products</h1>
          <p className="mt-1 text-sm text-muted-foreground">Everything in the shop: pricing, sales, designer setup and photos.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="icon" aria-label="Refresh products" title="Refresh" onClick={() => void load()} disabled={loading} className="h-9 w-9">
            <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
          </Button>
          {/* Full navigation on purpose: the collection reads its filters from the URL when it mounts. */}
          <Button variant="outline" asChild>
            <a href="/admin/products?filter=vendor-b2sign">B2Sign products</a>
          </Button>
          <Button variant="outline" asChild>
            <Link href="/admin/products/compare">
              <GitCompareArrows className="h-4 w-4" /> 4over vs B2Sign
            </Link>
          </Button>
          <Button variant="outline" onClick={() => setCsvOpen(true)}>
            <FileUp className="h-4 w-4" /> Import CSV
          </Button>
          <Button variant="outline" onClick={() => setTiersOpen(true)}>
            <SlidersHorizontal className="h-4 w-4" /> Pricing tiers
          </Button>
          <Button variant="outline" onClick={() => setAiOpen(true)}>
            <Sparkles className="h-4 w-4" /> Add from URL
          </Button>
          <Button asChild>
            <Link href="/admin/products/new">
              <Plus className="h-4 w-4" /> Add product
            </Link>
          </Button>
        </div>
      </div>

      <CollectionView<AdminProduct>
        items={products}
        getId={(p) => p.id}
        title={(p) => p.name}
        subtitle={(p) => (
          <span>
            <span className="font-mono">{p.sku}</span>
            {p.category ? ` · ${p.category}` : ""}
          </span>
        )}
        media={(p) => <ProductThumb product={p} />}
        cardMedia={(p) => <CardImage product={p} />}
        badge={(p) => (
          <>
            <StatusBadge status={p.status} />
            <VendorReviewBadge product={p} />
            {p.customizer_enabled && (
              <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                <Palette className="h-3 w-3" /> Designer
              </span>
            )}
          </>
        )}
        meta={(p) => (
          <span className="flex items-center gap-2">
            <PriceCell product={p} />
            <span className="text-muted-foreground/70">· {vendorLabel(p.vendor)}</span>
          </span>
        )}
        columns={columns}
        sorts={sorts}
        defaultSort={{ id: "updated", dir: "desc" }}
        searchText={(p) => [p.name, p.sku, p.slug, p.category, p.vendor, p.vendor_sku, p.tagline, ...(p.tags ?? [])].filter(Boolean).join(" ")}
        filters={filters}
        stats={stats}
        boards={boards}
        dates={dates}
        actions={actions}
        preview={(p) => <ProductPreview product={p} />}
        previewActions={(p) => (
          <>
            <Button variant="outline" size="sm" onClick={() => setShareFor([p])}>
              <Share2 className="h-4 w-4" /> Share
            </Button>
            <Button variant="outline" size="sm" asChild>
              <a href={productUrl(p.slug)} target="_blank" rel="noreferrer" title={p.status !== "active" ? "Not live in the shop yet" : undefined}>
                <ExternalLink className="h-4 w-4" /> View on site
              </a>
            </Button>
            <Button size="sm" asChild>
              <Link href={`/admin/products/${p.id}`}>
                <Pencil className="h-4 w-4" /> Open editor
              </Link>
            </Button>
          </>
        )}
        storageKey="admin-products"
        defaultView="table"
        noun={["product", "products"]}
        empty={
          <span className="flex flex-col items-center gap-2">
            <Package className="h-6 w-6" />
            No products yet. Add one, import a CSV, or add one from a supplier&apos;s page.
          </span>
        }
        loading={loading}
        error={loadError}
        onRetry={() => void load()}
        message={message}
      />

      <ShareProductDialog
        open={Boolean(shareFor)}
        onOpenChange={(open) => !open && setShareFor(null)}
        products={(shareFor ?? []).map((p) => ({ id: p.id, name: p.name, slug: p.slug, image_url: p.image_url }))}
      />
      <SaleDialog open={Boolean(saleFor)} onOpenChange={(open) => !open && setSaleFor(null)} products={saleFor ?? []} onApply={applySale} />
      <AiImportDialog open={aiOpen} onOpenChange={setAiOpen} />
      <PricingTiersSheet open={tiersOpen} onOpenChange={setTiersOpen} />
      <ImportProductsSheet
        open={csvOpen}
        onClose={() => setCsvOpen(false)}
        onImported={() => {
          void load();
        }}
      />
    </div>
  );
}

function CardImage({ product }: { product: AdminProduct }) {
  const sale = saleState(product);
  return (
    <>
      {product.image_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={product.image_url} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-muted-foreground">
          <Package className="h-8 w-8 opacity-60" />
          <span className="text-[11px]">No image</span>
        </div>
      )}
      <div className="pointer-events-none absolute right-2 top-2 flex flex-col items-end gap-1">
        {product.status !== "active" && <StatusBadge status={product.status} className="bg-background/90 shadow-sm" />}
        {sale === "live" && <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] font-semibold text-white shadow-sm">Sale</span>}
        {sale === "scheduled" && <span className="rounded-full bg-sky-600 px-2 py-0.5 text-[11px] font-semibold text-white shadow-sm">Sale soon</span>}
      </div>
    </>
  );
}

function ProductPreview({ product: p }: { product: AdminProduct }) {
  const sale = saleState(p);
  const gallery = Array.isArray(p.photo_gallery) ? p.photo_gallery.length : 0;
  const saleText =
    sale === null
      ? null
      : `${Number(p.sale_price) > 0 ? `Sale price ${usd(Number(p.sale_price))}` : `${Number(p.sale_pct)}% off`}${
          p.sale_starts_at ? ` · from ${fmtDateTime(p.sale_starts_at)}` : ""
        }${p.sale_ends_at ? ` · until ${fmtDateTime(p.sale_ends_at)}` : ""}${sale === "scheduled" ? " (scheduled)" : sale === "ended" ? " (ended)" : ""}`;

  return (
    <div className="space-y-4">
      <div className="relative aspect-[4/3] overflow-hidden rounded-2xl border bg-muted">
        {p.image_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={p.image_url} alt={p.name} className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
            <ImageOff className="h-8 w-8 opacity-60" /> No product image yet
          </div>
        )}
        {gallery > 0 && <span className="absolute bottom-2 right-2 rounded-full bg-background/90 px-2 py-0.5 text-[11px] shadow-sm">+{gallery} in gallery</span>}
      </div>

      <div className="flex flex-wrap items-end justify-between gap-2 rounded-2xl border p-4">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{p.pricing_method === "flat" ? "Price" : "Starting at"}</p>
          <PriceCell product={p} className="mt-1 text-xl" />
        </div>
        <div className="text-right text-xs text-muted-foreground">
          <p>Cost {p.base_cost !== null && p.base_cost !== undefined ? usd(Number(p.base_cost)) : "—"}</p>
          <p>Markup {Number(p.markup_pct ?? 0)}%</p>
        </div>
      </div>

      {(p.tagline || p.short_description) && (
        <div className="space-y-1 text-sm">
          {p.tagline && <p className="font-medium">{p.tagline}</p>}
          {p.short_description && <p className="text-muted-foreground">{p.short_description}</p>}
        </div>
      )}

      <DetailList
        rows={[
          ["SKU", <span key="sku" className="font-mono text-xs">{p.sku}</span>],
          ["Category", p.category || null],
          ["Status", <StatusBadge key="status" status={p.status} />],
          ["Vendor", `${vendorLabel(p.vendor)}${p.vendor_sku ? ` · ${p.vendor_sku}` : ""}`],
          ["Pricing", `${methodLabel(p.pricing_method)} · ${p.rounding_rule?.replace(/_/g, " ") ?? "no rounding"}`],
          ["Sale", saleText],
          ["Designer", p.customizer_enabled ? `On${p.designer_key ? ` · ${p.designer_key}` : ""}` : "Off"],
          ["Tags", p.tags?.length ? p.tags.join(", ") : null],
          ["Shop link", <a key="url" href={productUrl(p.slug)} target="_blank" rel="noreferrer" className="break-all text-primary hover:underline">/shop/{p.slug}</a>],
          ["Created", fmtDateTime(p.created_at)],
          ["Updated", fmtDateTime(p.updated_at)],
        ]}
      />
      {!hasDescription(p) && (
        <p className="flex items-center gap-2 rounded-xl border border-dashed px-3 py-2 text-xs text-muted-foreground">
          <Tag className="h-3.5 w-3.5" /> No description yet. Open the editor to add one.
        </p>
      )}
    </div>
  );
}
