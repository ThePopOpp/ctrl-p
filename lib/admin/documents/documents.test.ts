import { describe, expect, it } from "vitest";

import { categoryLabel, documentPath, fileKind, formatBytes, isDocumentCategory, isDocumentPath, safeFilename } from "@/lib/admin/documents/documents";

describe("documents", () => {
  it("makes safe file names", () => {
    expect(safeFilename("Signed Contract (final).PDF")).toBe("Signed-Contract-final.pdf");
    expect(safeFilename("../../etc/passwd")).toBe("passwd");
    expect(safeFilename(String.raw`C:\Users\me\W-9 2026.pdf`)).toBe("W-9-2026.pdf");
    expect(safeFilename("   ")).toBe("file");
    expect(safeFilename(".env")).toBe("env");
  });

  it("builds and validates storage paths", () => {
    const path = documentPath("Price sheet.xlsx", new Date("2026-03-05T12:00:00Z"), "abc123");
    expect(path).toBe("2026/03/abc123-Price-sheet.xlsx");
    expect(isDocumentPath(path)).toBe(true);
    expect(isDocumentPath("../2026/03/abc-x.pdf")).toBe(false);
    expect(isDocumentPath("/2026/03/abc-x.pdf")).toBe(false);
    expect(isDocumentPath("2026/03/abc-x..pdf")).toBe(false);
  });

  it("formats sizes and kinds", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(25 * 1024 * 1024)).toBe("25 MB");
    expect(formatBytes(null)).toBe("—");
    expect(fileKind("a.pdf")).toBe("pdf");
    expect(fileKind("logo.AI")).toBe("design");
    expect(fileKind("x", "image/png")).toBe("image");
    expect(fileKind("prices.xlsx")).toBe("sheet");
    expect(categoryLabel("tax")).toBe("Tax (W-9, resale cert.)");
    expect(isDocumentCategory("nope")).toBe(false);
  });
});
