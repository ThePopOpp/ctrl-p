// Documents: business files (contracts, proposals, W-9s, vendor price
// sheets, policies, brand files) in the private "admin-documents" bucket,
// optionally linked to a customer or order. Ported from Redial's Documents.
// Table: admin_documents (20261231000004_admin_tools.sql).

export const DOCUMENTS_BUCKET = "admin-documents";
export const MAX_DOCUMENT_BYTES = 100 * 1024 * 1024;
export const SHARE_LINK_SECONDS = 7 * 24 * 3600;
export const OPEN_LINK_SECONDS = 10 * 60;

export const DOCUMENT_CATEGORIES = [
  { id: "contract", label: "Contract" },
  { id: "proposal", label: "Proposal / quote" },
  { id: "invoice", label: "Invoice / receipt" },
  { id: "tax", label: "Tax (W-9, resale cert.)" },
  { id: "vendor", label: "Vendor" },
  { id: "brand", label: "Brand / artwork" },
  { id: "policy", label: "Policy" },
  { id: "other", label: "Other" },
] as const;
export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number]["id"];
export const isDocumentCategory = (value: unknown): value is DocumentCategory => DOCUMENT_CATEGORIES.some((category) => category.id === value);
export const categoryLabel = (value: string) => DOCUMENT_CATEGORIES.find((category) => category.id === value)?.label ?? "Other";

export type AdminDocument = {
  id: string;
  name: string;
  folder: string;
  category: DocumentCategory;
  description: string | null;
  storage_path: string;
  mime_type: string | null;
  size_bytes: number | null;
  customer_user_id: string | null;
  order_id: string | null;
  tags: string[];
  uploaded_by: string | null;
  created_at: string;
  updated_at: string;
};

/** A storage-safe file name: keeps letters, digits, dot, dash and underscore. */
export function safeFilename(name: string) {
  const trimmed = name.trim().replace(/\\/g, "/").split("/").pop() ?? "";
  const dot = trimmed.lastIndexOf(".");
  const base = (dot > 0 ? trimmed.slice(0, dot) : trimmed).replace(/[^A-Za-z0-9._-]+/g, "-").replace(/-+/g, "-").replace(/^[-.]+|[-.]+$/g, "").slice(0, 80);
  const ext = dot > 0 ? trimmed.slice(dot + 1).replace(/[^A-Za-z0-9]+/g, "").slice(0, 10).toLowerCase() : "";
  return `${base || "file"}${ext ? `.${ext}` : ""}`;
}

/** Where a new upload goes: year/month/random-name, never a user-chosen path. */
export function documentPath(filename: string, now = new Date(), random = Math.random().toString(36).slice(2, 10)) {
  const month = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  return `${month}/${random}-${safeFilename(filename)}`;
}

/** A path our upload step could have made (no traversal, no leading slash). */
export function isDocumentPath(path: string) {
  return /^\d{4}\/\d{2}\/[a-z0-9]+-[A-Za-z0-9._-]+$/.test(path) && !path.includes("..");
}

export function formatBytes(bytes: number | null | undefined) {
  if (!bytes && bytes !== 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value >= 10 ? Math.round(value) : Math.round(value * 10) / 10} ${units[unit]}`;
}

/** A short kind for the icon/badge from MIME type or extension. */
export function fileKind(name: string, mime?: string | null): "pdf" | "image" | "sheet" | "doc" | "archive" | "design" | "file" {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  if (mime === "application/pdf" || ext === "pdf") return "pdf";
  if (mime?.startsWith("image/") || ["png", "jpg", "jpeg", "gif", "webp", "svg", "tif", "tiff"].includes(ext)) return "image";
  if (["xls", "xlsx", "csv", "numbers", "ods"].includes(ext)) return "sheet";
  if (["doc", "docx", "rtf", "txt", "pages", "odt", "md"].includes(ext)) return "doc";
  if (["zip", "rar", "7z", "gz", "tar"].includes(ext)) return "archive";
  if (["ai", "eps", "psd", "indd", "afdesign", "sketch", "fig"].includes(ext)) return "design";
  return "file";
}
