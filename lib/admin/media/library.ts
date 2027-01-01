import { FOLDER_PLACEHOLDER, joinPath, mediaKind } from "@/lib/admin/media/media";

// The Media library as one flat list: every file in a bucket (walked folder
// by folder), so the page can filter, group and sort across folders. The
// folder is part of each file's path; empty folders are kept in `folders`.

export type MediaFile = {
  name: string;
  path: string;
  /** "" for the top level of the bucket. */
  folder: string;
  size: number | null;
  mime: string | null;
  created_at: string | null;
  updated_at: string | null;
  /** Public URL (public buckets) or a 1-hour signed URL (private buckets, first files only). */
  url: string | null;
};

export type MediaType = "image" | "video" | "audio" | "doc" | "other";

export const MEDIA_TYPES: { id: MediaType; label: string }[] = [
  { id: "image", label: "Images" },
  { id: "video", label: "Videos" },
  { id: "audio", label: "Audio" },
  { id: "doc", label: "Documents" },
  { id: "other", label: "Other" },
];

const DOC_EXTENSIONS = ["pdf", "doc", "docx", "rtf", "txt", "md", "csv", "xls", "xlsx", "ppt", "pptx", "odt", "ods", "pages", "numbers", "key", "ai", "eps", "psd", "indd"];

/** Image, video, audio, document (PDFs, office and design files) or other. */
export function mediaType(name: string, mime?: string | null): MediaType {
  const kind = mediaKind(name, mime);
  if (kind === "image" || kind === "video" || kind === "audio") return kind;
  if (kind === "pdf") return "doc";
  const ext = name.toLowerCase().split(".").pop() ?? "";
  if (DOC_EXTENSIONS.includes(ext) || mime?.startsWith("text/") || mime?.includes("officedocument") || mime === "application/msword") return "doc";
  return "other";
}

export const folderOf = (path: string) => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");
export const baseName = (path: string) => path.slice(path.lastIndexOf("/") + 1);
export const folderLabel = (folder: string) => folder || "Top level";

/** Where a file lands when moved into `folder` ("" = top level). */
export const movedPath = (path: string, folder: string) => joinPath(folder, baseName(path));

export type ListedItem = { name: string; id: string | null; metadata?: Record<string, unknown> | null; created_at?: string | null; updated_at?: string | null };

/**
 * Walks a bucket breadth-first, a few folders at a time. `list(prefix,
 * offset)` returns one page (up to 1,000 items) of that folder; folders come
 * back without an id. Stops at `limits` and says so with `truncated`.
 */
export async function walkBucket(
  list: (prefix: string, offset: number) => Promise<ListedItem[]>,
  limits: { folders?: number; files?: number } = {},
): Promise<{ files: Omit<MediaFile, "url">[]; folders: string[]; truncated: boolean }> {
  const maxFolders = limits.folders ?? 300;
  const maxFiles = limits.files ?? 5000;
  const files: Omit<MediaFile, "url">[] = [];
  const folders = new Set<string>();
  const queue = [""];
  let visited = 0;
  let truncated = false;

  // A page of the folder at a time; a few folders at once.
  const listFolder = async (prefix: string) => {
    const items: ListedItem[] = [];
    for (let page = 0; page < 20; page += 1) {
      const batch = await list(prefix, page * 1000);
      items.push(...batch);
      if (batch.length < 1000) break;
    }
    return items;
  };

  while (queue.length) {
    if (visited >= maxFolders) {
      truncated = true;
      break;
    }
    const prefixes = queue.splice(0, Math.min(8, maxFolders - visited));
    visited += prefixes.length;
    const listed = await Promise.all(prefixes.map(listFolder));
    for (const [index, items] of listed.entries()) {
      const prefix = prefixes[index];
      for (const item of items) {
        if (item.name === FOLDER_PLACEHOLDER) continue;
        const path = joinPath(prefix, item.name);
        if (!item.id) {
          if (!folders.has(path)) {
            folders.add(path);
            queue.push(path);
          }
          continue;
        }
        if (files.length >= maxFiles) {
          truncated = true;
          continue;
        }
        const meta = (item.metadata ?? {}) as { size?: unknown; mimetype?: unknown };
        files.push({
          name: item.name,
          path,
          folder: prefix,
          size: typeof meta.size === "number" ? meta.size : null,
          mime: typeof meta.mimetype === "string" ? meta.mimetype : null,
          created_at: item.created_at ?? item.updated_at ?? null,
          updated_at: item.updated_at ?? item.created_at ?? null,
        });
      }
    }
  }
  return { files, folders: [...folders].sort(), truncated };
}
