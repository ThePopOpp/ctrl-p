// Media library: a browser over the project's Supabase Storage buckets
// (ported from Redial's Media library, which keeps its own media table; here
// the buckets are the library). Upload, organize into folders, copy links
// and delete. Buckets that belong to another feature are read-only here, so
// their database records never point at missing files.

export const MEDIA_DEFAULT_BUCKET = "media";
export const MAX_MEDIA_BYTES = 50 * 1024 * 1024;
export const FOLDER_PLACEHOLDER = ".emptyFolderPlaceholder";

/** Buckets other features manage (their tables reference the files). Browse and link only. */
export const READ_ONLY_BUCKETS: Record<string, string> = {
  "customer-artwork": "Customer print files: managed from Artwork and Orders.",
  "admin-documents": "Business documents: managed from Documents.",
  "pipeline-voice-notes": "Voice notes on pipeline opportunities.",
};
export const isReadOnlyBucket = (bucket: string) => bucket in READ_ONLY_BUCKETS;

/** A safe relative path: no traversal, no leading slash, no empty segments, no control characters. */
export function isSafePath(path: string) {
  if (!path || path.length > 900) return false;
  if (path.startsWith("/") || path.endsWith("/") || path.includes("//") || path.includes("\\")) return false;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f]/.test(path)) return false;
  return path.split("/").every((segment) => segment !== "" && segment !== "." && segment !== "..");
}

/** "a/b/" or "/a/b" -> "a/b"; "" stays "". Null when unsafe. */
export function normalizePrefix(prefix: string | null | undefined): string | null {
  const trimmed = (prefix ?? "").trim().replace(/^\/+|\/+$/g, "");
  if (!trimmed) return "";
  return isSafePath(trimmed) ? trimmed : null;
}

export const joinPath = (prefix: string, name: string) => (prefix ? `${prefix}/${name}` : name);

/** A storage-safe object name that keeps the extension. */
export function mediaFilename(name: string) {
  const base = name.trim().replace(/\\/g, "/").split("/").pop() ?? "";
  const dot = base.lastIndexOf(".");
  const stem = (dot > 0 ? base.slice(0, dot) : base).replace(/[^A-Za-z0-9._-]+/g, "-").replace(/-+/g, "-").replace(/^[-.]+|[-.]+$/g, "").slice(0, 100) || "file";
  const ext = dot > 0 ? base.slice(dot + 1).replace(/[^A-Za-z0-9]+/g, "").toLowerCase().slice(0, 10) : "";
  return ext ? `${stem}.${ext}` : stem;
}

/** A folder name: letters, digits, dash and underscore. */
export function folderName(name: string) {
  return name.trim().replace(/[^A-Za-z0-9 _-]+/g, "").replace(/\s+/g, "-").slice(0, 60);
}

/** The folder above `prefix` ("a/b" -> "a", "a" -> ""). */
export const parentPrefix = (prefix: string) => (prefix.includes("/") ? prefix.slice(0, prefix.lastIndexOf("/")) : "");

/** Breadcrumb parts for a prefix: [{ name, prefix }]. */
export function crumbs(prefix: string) {
  if (!prefix) return [];
  const parts = prefix.split("/");
  return parts.map((name, index) => ({ name, prefix: parts.slice(0, index + 1).join("/") }));
}

export type MediaKind = "image" | "video" | "audio" | "pdf" | "file";
export function mediaKind(name: string, mime?: string | null): MediaKind {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  if (mime?.startsWith("image/") || ["png", "jpg", "jpeg", "gif", "webp", "svg", "avif"].includes(ext)) return "image";
  if (mime?.startsWith("video/") || ["mp4", "mov", "webm", "m4v"].includes(ext)) return "video";
  if (mime?.startsWith("audio/") || ["mp3", "wav", "m4a", "ogg", "webm"].includes(ext)) return "audio";
  if (mime === "application/pdf" || ext === "pdf") return "pdf";
  return "file";
}

export type MediaEntry = {
  kind: "folder" | "file";
  name: string;
  path: string;
  size: number | null;
  mime: string | null;
  updated_at: string | null;
  url: string | null;
};
