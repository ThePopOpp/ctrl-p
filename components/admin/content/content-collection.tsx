"use client";

import { useMemo, type ReactNode } from "react";
import { Archive, BookOpen, CalendarClock, CircleDot, Download, Facebook, FileText, ImageOff, ImagePlus, Instagram, Layers, Linkedin, Mail, Pencil, Pin, Send, Trash2, Video, type LucideIcon } from "lucide-react";

import {
  CollectionView,
  type CollectionAction,
  type CollectionBoard,
  type CollectionColumn,
  type CollectionDate,
  type CollectionFilter,
  type CollectionMessage,
  type CollectionStat,
  type CollectionViewId,
} from "@/components/admin/collection/collection-view";
import { DetailList, muted } from "@/components/admin/collection/kit";
import { fmtDate, fmtDateTime } from "@/components/admin/pipeline/pipeline-ui";
import { downloadCsv, plural, rowsToCsv, today } from "@/components/admin/content/collection-utils";
import type { ContentItem, ContentStatus, ContentType } from "@/lib/admin/types";
import { cn } from "@/lib/utils";

// One CollectionView for rows of the `content_items` table (blog posts, email
// templates, social cards). Blog, Content and the Email templates tab each pass
// their own save / delete calls; this file owns the columns, filters, board,
// calendar and preview.

export const CONTENT_STATUSES: ContentStatus[] = ["draft", "scheduled", "published", "archived"];

export const CONTENT_STATUS_META: Record<ContentStatus, { label: string; tone: string }> = {
  draft: { label: "Draft", tone: "bg-muted text-muted-foreground" },
  scheduled: { label: "Scheduled", tone: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
  published: { label: "Published", tone: "bg-green-500/15 text-green-700 dark:text-green-300" },
  archived: { label: "Archived", tone: "bg-muted/60 text-muted-foreground" },
};

export const CONTENT_TYPE_META: Record<ContentType, { label: string; color: string; icon: LucideIcon }> = {
  blog_post: { label: "Blog Post", color: "bg-blue-500/15 text-blue-700 dark:text-blue-300", icon: BookOpen },
  email_template: { label: "Email", color: "bg-purple-500/15 text-purple-700 dark:text-purple-300", icon: Mail },
  social_facebook: { label: "Facebook", color: "bg-sky-500/15 text-sky-700 dark:text-sky-300", icon: Facebook },
  social_linkedin: { label: "LinkedIn", color: "bg-blue-600/15 text-blue-800 dark:text-blue-200", icon: Linkedin },
  social_instagram: { label: "Instagram", color: "bg-pink-500/15 text-pink-700 dark:text-pink-300", icon: Instagram },
  social_pinterest: { label: "Pinterest", color: "bg-red-500/15 text-red-700 dark:text-red-300", icon: Pin },
};

const STATUS_ORDER: Record<string, number> = { draft: 0, scheduled: 1, published: 2, archived: 3 };
const statusMeta = (status: string) => CONTENT_STATUS_META[status as ContentStatus] ?? { label: status || "Unknown", tone: "bg-muted text-muted-foreground" };
const typeMeta = (type: string) => CONTENT_TYPE_META[type as ContentType] ?? { label: type, color: "bg-muted text-muted-foreground", icon: BookOpen };

export function ContentStatusBadge({ status, className }: { status: string; className?: string }) {
  const meta = statusMeta(status);
  return <span className={cn("inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium", meta.tone, className)}>{meta.label}</span>;
}

export function ContentTypeBadge({ type, className }: { type: string; className?: string }) {
  const { label, color, icon: Icon } = typeMeta(type);
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium", color, className)}>
      <Icon className="h-3 w-3" />
      {label}
    </span>
  );
}

const imageOf = (item: ContentItem) => item.featured_image_url || item.image_url || null;
/** The date a post goes (or went) live, else when it was created. */
export const contentDate = (item: ContentItem) => item.published_at ?? item.created_at ?? null;

function Thumb({ item }: { item: ContentItem }) {
  const src = imageOf(item);
  const Icon = typeMeta(item.content_type).icon;
  return (
    <span className="flex h-9 w-12 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" loading="lazy" className="h-full w-full object-cover" />
      ) : (
        <Icon className="h-4 w-4 text-muted-foreground/50" />
      )}
    </span>
  );
}

function CardImage({ item, showType }: { item: ContentItem; showType?: boolean }) {
  const src = imageOf(item);
  const Icon = typeMeta(item.content_type).icon;
  return (
    <>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
      ) : (
        <div className="flex h-full w-full items-center justify-center">
          <Icon className="h-12 w-12 text-muted-foreground/20" />
        </div>
      )}
      <div className="pointer-events-none absolute left-2 top-2 flex flex-wrap gap-1">
        {showType && <ContentTypeBadge type={item.content_type} className="bg-background/90 shadow-sm" />}
        <ContentStatusBadge status={item.status} className="shadow-sm" />
      </div>
    </>
  );
}

export const CONTENT_CSV: [string, (item: ContentItem) => unknown][] = [
  ["id", (i) => i.id],
  ["type", (i) => i.content_type],
  ["title", (i) => i.title],
  ["slug", (i) => i.slug],
  ["subject", (i) => i.subject],
  ["status", (i) => i.status],
  ["published_at", (i) => i.published_at],
  ["author", (i) => i.author_id],
  ["categories", (i) => i.categories],
  ["tags", (i) => i.tags],
  ["hashtags", (i) => i.hashtags],
  ["excerpt", (i) => i.excerpt],
  ["featured_image_url", (i) => i.featured_image_url],
  ["video_url", (i) => i.video_url],
  ["meta_title", (i) => i.meta_title],
  ["meta_description", (i) => i.meta_description],
  ["created_at", (i) => i.created_at],
  ["updated_at", (i) => i.updated_at],
];

export type ContentCollectionProps = {
  items: ContentItem[];
  loading: boolean;
  error?: string | null;
  onRetry: () => void;
  storageKey: string;
  urlPrefix?: string;
  noun: [string, string];
  /** Content page: type column, type filters and a board by type. */
  showType?: boolean;
  /** Email templates: subject column. */
  showSubject?: boolean;
  defaultView?: CollectionViewId;
  onEdit: (item: ContentItem) => void;
  /** Saves a new status on every row; resolves to the action-bar message. */
  setStatus: (rows: ContentItem[], status: ContentStatus) => Promise<CollectionMessage>;
  remove: (rows: ContentItem[]) => Promise<CollectionMessage>;
  /** Extra quick actions after Edit / Status (Email Blog, Convert…). */
  extraActions?: CollectionAction<ContentItem>[];
  /** Label for "Set published" (the blog calls it Deploy). */
  publishLabel?: string;
  previewActions?: (item: ContentItem, close: () => void) => ReactNode;
  lead?: ReactNode;
  toolbar?: ReactNode;
  empty?: ReactNode;
  message?: CollectionMessage | null;
  /** Replaces the default stat tiles (status counts, or type counts with `showType`). */
  stats?: CollectionStat<ContentItem>[];
};

export function ContentCollection(p: ContentCollectionProps) {
  const { items, showType, showSubject, setStatus, remove, onEdit } = p;
  const [one, many] = p.noun;
  const publishLabel = p.publishLabel ?? "Publish";

  const categories = useMemo(() => [...new Set(items.flatMap((i) => i.categories ?? []).map((c) => c.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [items]);
  const tags = useMemo(() => [...new Set(items.flatMap((i) => i.tags ?? []).map((c) => c.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [items]);
  // Every known type (so the type stat tiles always have a filter to toggle), then any unknown ones.
  const types = useMemo(() => [...new Set([...(Object.keys(CONTENT_TYPE_META) as string[]), ...items.map((i) => i.content_type)])], [items]);

  const columns: CollectionColumn<ContentItem>[] = useMemo(
    () => [
      { id: "image", label: "Image", hideLabel: true, className: "w-16", cell: (i) => <Thumb item={i} /> },
      {
        id: "title",
        label: "Title",
        sort: (i) => i.title.toLowerCase(),
        className: "min-w-[14rem]",
        cell: (i) => (
          <div className="min-w-0">
            <p className="truncate font-medium">{i.title || "Untitled"}</p>
            {i.slug && <p className="truncate font-mono text-[11px] text-muted-foreground">{i.slug}</p>}
          </div>
        ),
      },
      ...(showType ? [{ id: "type", label: "Type", sort: (i: ContentItem) => typeMeta(i.content_type).label, cell: (i: ContentItem) => <ContentTypeBadge type={i.content_type} /> }] : []),
      ...(showSubject ? [{ id: "subject", label: "Subject", sort: (i: ContentItem) => i.subject?.toLowerCase() ?? null, className: "max-w-[16rem] truncate", cell: (i: ContentItem) => i.subject || muted("—") }] : []),
      { id: "status", label: "Status", sort: (i) => STATUS_ORDER[i.status] ?? 9, cell: (i) => <ContentStatusBadge status={i.status} /> },
      { id: "categories", label: "Category", sort: (i) => i.categories?.[0]?.toLowerCase() ?? null, className: "max-w-[12rem] truncate text-muted-foreground", cell: (i) => (i.categories ?? []).join(", ") || "—" },
      { id: "tags", label: "Tags", className: "max-w-[12rem] truncate text-muted-foreground", cell: (i) => (i.tags ?? []).join(", ") || "—" },
      { id: "author", label: "Author", sort: (i) => i.author_id?.toLowerCase() ?? null, className: "whitespace-nowrap text-muted-foreground", cell: (i) => i.author_id || "—" },
      { id: "date", label: "Publish date", sort: (i) => i.published_at, className: "whitespace-nowrap text-muted-foreground", cell: (i) => fmtDate(i.published_at) },
      { id: "updated", label: "Updated", sort: (i) => i.updated_at, className: "whitespace-nowrap text-muted-foreground", cell: (i) => fmtDate(i.updated_at) },
    ],
    [showType, showSubject],
  );

  const filters: CollectionFilter<ContentItem>[] = useMemo(() => {
    const now = new Date().toISOString();
    return [
      ...CONTENT_STATUSES.map((s) => ({ id: `status-${s}`, label: CONTENT_STATUS_META[s].label, group: "Status", test: (i: ContentItem) => i.status === s })),
      ...(showType ? types.map((t) => ({ id: `type-${t}`, label: typeMeta(t).label, group: "Type", test: (i: ContentItem) => i.content_type === t })) : []),
      ...categories.map((c) => ({ id: `cat-${c}`, label: c, group: "Category", test: (i: ContentItem) => (i.categories ?? []).some((x) => x.trim() === c) })),
      ...tags.map((t) => ({ id: `tag-${t}`, label: t, group: "Tag", test: (i: ContentItem) => (i.tags ?? []).some((x) => x.trim() === t) })),
      { id: "upcoming", label: "Publishes in the future", icon: CircleDot, test: (i) => Boolean(i.published_at && i.published_at > now) },
      { id: "has-image", label: "Has image", icon: ImagePlus, test: (i) => Boolean(imageOf(i)) },
      { id: "no-image", label: "Missing image", icon: ImageOff, test: (i) => !imageOf(i) },
      { id: "has-video", label: "Has video", icon: Video, test: (i) => Boolean(i.video_url) },
      { id: "no-excerpt", label: "Missing excerpt", test: (i) => !i.excerpt?.trim() },
      { id: "no-seo", label: "Missing SEO description", test: (i) => !i.meta_description?.trim() },
    ];
  }, [types, categories, tags, showType]);

  const dates: CollectionDate<ContentItem>[] = useMemo(
    () => [
      { id: "publish", label: "Publish date", get: (i) => i.published_at },
      { id: "created", label: "Created", get: (i) => i.created_at },
      { id: "updated", label: "Updated", get: (i) => i.updated_at },
    ],
    [],
  );

  const boards: CollectionBoard<ContentItem>[] = useMemo(
    () => [
      {
        id: "status",
        label: "Status",
        lanes: CONTENT_STATUSES.map((s) => ({ id: s, label: <ContentStatusBadge status={s} /> })),
        lane: (i) => (CONTENT_STATUSES.includes(i.status) ? i.status : "draft"),
        onMove: (rows, lane) => setStatus(rows.filter((r) => r.status !== lane), lane as ContentStatus),
      },
      ...(showType
        ? [
            {
              id: "type",
              label: "Type",
              lanes: (Object.keys(CONTENT_TYPE_META) as ContentType[]).map((t) => ({ id: t, label: <ContentTypeBadge type={t} /> })),
              lane: (i: ContentItem) => i.content_type,
            },
          ]
        : []),
    ],
    [setStatus, showType],
  );

  const stats: CollectionStat<ContentItem>[] = useMemo(() => {
    const count = (rows: ContentItem[], test: (i: ContentItem) => boolean) => rows.filter(test).length;
    const total: CollectionStat<ContentItem> = {
      id: "total",
      label: showType ? "All content" : `All ${many}`,
      icon: showType ? Layers : FileText,
      value: (shown) => shown.length,
      hint: (shown, all) => (shown.length === all.length ? "Everything" : `Matching, of ${all.length}`),
    };
    if (showType) {
      return [
        total,
        ...(Object.keys(CONTENT_TYPE_META) as ContentType[]).map((t) => ({
          id: `type-${t}`,
          label: CONTENT_TYPE_META[t].label,
          icon: CONTENT_TYPE_META[t].icon,
          filter: `type-${t}`,
          value: (_shown: ContentItem[], all: ContentItem[]) => count(all, (i) => i.content_type === t),
          hint: (_shown: ContentItem[], all: ContentItem[]) => `${count(all, (i) => i.content_type === t && i.status === "published")} published`,
        })),
      ];
    }
    const now = new Date().toISOString();
    return [
      total,
      { id: "published", label: "Published", icon: Send, tone: "good", filter: "status-published", value: (_s, all) => count(all, (i) => i.status === "published"), hint: () => "Live now" },
      { id: "draft", label: "Drafts", icon: BookOpen, filter: "status-draft", value: (_s, all) => count(all, (i) => i.status === "draft"), hint: () => "Not live yet" },
      {
        id: "scheduled",
        label: "Scheduled",
        icon: CalendarClock,
        filter: "status-scheduled",
        value: (_s, all) => count(all, (i) => i.status === "scheduled"),
        hint: (_s, all) => {
          const next = all.filter((i) => i.status === "scheduled" && i.published_at && i.published_at > now).map((i) => i.published_at as string).sort()[0];
          return next ? `Next ${fmtDate(next)}` : "Nothing queued";
        },
      },
      { id: "archived", label: "Archived", icon: Archive, filter: "status-archived", value: (_s, all) => count(all, (i) => i.status === "archived"), hint: () => "Hidden from public" },
      { id: "no-image", label: "Missing image", icon: ImageOff, tone: "warn", filter: "no-image", value: (_s, all) => count(all, (i) => !imageOf(i)), hint: () => "Add a picture" },
    ];
  }, [showType, many]);

  const actions: CollectionAction<ContentItem>[] = [
    { label: "Edit", icon: Pencil, single: true, run: (rows) => onEdit(rows[0]) },
    {
      label: publishLabel,
      icon: Send,
      show: (rows) => rows.some((r) => r.status !== "published"),
      run: (rows) => setStatus(rows.filter((r) => r.status !== "published"), "published"),
    },
    {
      label: "Status",
      icon: CircleDot,
      options: CONTENT_STATUSES.map((s) => ({ value: s, label: `Set ${CONTENT_STATUS_META[s].label.toLowerCase()}` })),
      pick: (rows, value) => setStatus(rows, value as ContentStatus),
    },
    ...(p.extraActions ?? []),
    {
      label: "Archive",
      icon: Archive,
      more: true,
      show: (rows) => rows.some((r) => r.status !== "archived"),
      run: (rows) => setStatus(rows.filter((r) => r.status !== "archived"), "archived"),
    },
    {
      label: "Export CSV",
      icon: Download,
      more: true,
      run: (rows) => {
        downloadCsv(`${many.replace(/\s+/g, "-")}-${today()}.csv`, rowsToCsv(rows, CONTENT_CSV));
        return `Exported ${plural(rows.length, one, many)} to CSV.`;
      },
    },
    {
      label: "Delete",
      icon: Trash2,
      destructive: true,
      confirm: {
        title: (rows) => `Delete ${rows.length === 1 ? `“${rows[0].title}”` : plural(rows.length, one, many)}?`,
        description: (rows) => (
          <div className="space-y-2">
            <p>This removes {rows.length === 1 ? "it" : "them"} for good. Archive instead to keep a copy but hide it.</p>
            {rows.length > 1 && (
              <ul className="max-h-32 list-disc overflow-y-auto pl-5 text-xs">
                {rows.slice(0, 12).map((r) => <li key={r.id}>{r.title}</li>)}
                {rows.length > 12 && <li>and {rows.length - 12} more</li>}
              </ul>
            )}
          </div>
        ),
        confirmLabel: "Delete",
      },
      run: (rows) => remove(rows),
    },
  ];

  return (
    <CollectionView<ContentItem>
      items={items}
      loading={p.loading}
      error={p.error ?? null}
      onRetry={p.onRetry}
      getId={(i) => i.id}
      title={(i) => i.title || "Untitled"}
      subtitle={(i) => (
        <span>
          {showSubject && i.subject ? i.subject : i.slug ? <span className="font-mono">{i.slug}</span> : null}
          {i.author_id ? ` · ${i.author_id}` : ""}
          {(i.categories ?? []).length ? ` · ${(i.categories ?? []).join(", ")}` : ""}
        </span>
      )}
      media={(i) => <Thumb item={i} />}
      cardMedia={(i) => <CardImage item={i} showType={showType} />}
      badge={(i) => (
        <>
          {showType && <ContentTypeBadge type={i.content_type} />}
          <ContentStatusBadge status={i.status} />
        </>
      )}
      meta={(i) => <span className="whitespace-nowrap">{fmtDate(contentDate(i))}</span>}
      columns={columns}
      sorts={[{ id: "created", label: "Created", get: (i) => i.created_at }]}
      defaultSort={{ id: "updated", dir: "desc" }}
      searchText={(i) => [i.title, i.slug, i.subject, i.excerpt, i.author_id, ...(i.categories ?? []), ...(i.tags ?? []), ...(i.hashtags ?? [])].filter(Boolean).join(" ")}
      filters={filters}
      stats={p.stats ?? stats}
      boards={boards}
      dates={dates}
      actions={actions}
      preview={(i) => <ContentPreview item={i} showType={showType} />}
      previewActions={p.previewActions}
      storageKey={p.storageKey}
      urlPrefix={p.urlPrefix}
      defaultView={p.defaultView ?? "cards"}
      views={["cards", "list", "table", "board", "calendar"]}
      noun={p.noun}
      lead={p.lead}
      toolbar={p.toolbar}
      empty={p.empty}
      message={p.message}
    />
  );
}

function ContentPreview({ item: i, showType }: { item: ContentItem; showType?: boolean }) {
  const src = imageOf(i);
  return (
    <div className="space-y-4">
      {src && (
        <div className="overflow-hidden rounded-2xl border bg-muted">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt={i.title} className="max-h-64 w-full object-cover" />
        </div>
      )}
      {i.excerpt && <p className="text-sm text-muted-foreground">{i.excerpt}</p>}
      <DetailList
        rows={[
          ...(showType ? ([["Type", <ContentTypeBadge key="type" type={i.content_type} />]] as [string, ReactNode][]) : []),
          ["Status", <ContentStatusBadge key="status" status={i.status} />],
          ["Subject", i.subject],
          ["Slug", i.slug ? <span key="slug" className="font-mono text-xs">{i.slug}</span> : null],
          ["Author", i.author_id],
          ["Publish date", i.published_at ? fmtDateTime(i.published_at) : null],
          ["Categories", (i.categories ?? []).join(", ") || null],
          ["Tags", (i.tags ?? []).join(", ") || null],
          ["Hashtags", (i.hashtags ?? []).join(" ") || null],
          ["Video", i.video_url ? <a key="video" href={i.video_url} target="_blank" rel="noreferrer" className="break-all text-primary hover:underline">{i.video_url}</a> : null],
          ["SEO title", i.meta_title],
          ["SEO description", i.meta_description],
          ["Created", fmtDateTime(i.created_at)],
          ["Updated", fmtDateTime(i.updated_at)],
        ]}
      />
      {i.content && (
        <div>
          <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Content preview</p>
          <div className="max-h-72 overflow-y-auto rounded-xl border bg-background/50 p-3 text-sm leading-6 text-muted-foreground">
            {i.content.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 1200) || "Empty"}
          </div>
        </div>
      )}
    </div>
  );
}
