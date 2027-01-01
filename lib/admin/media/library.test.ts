import { describe, expect, it } from "vitest";

import { baseName, folderLabel, folderOf, mediaType, movedPath, walkBucket, type ListedItem } from "@/lib/admin/media/library";

describe("media library", () => {
  it("sorts files into types", () => {
    expect(mediaType("hero.JPG")).toBe("image");
    expect(mediaType("clip.mp4")).toBe("video");
    expect(mediaType("price-list.pdf")).toBe("doc");
    expect(mediaType("terms.docx")).toBe("doc");
    expect(mediaType("notes", "text/plain")).toBe("doc");
    expect(mediaType("bundle.zip")).toBe("other");
  });

  it("splits and moves paths", () => {
    expect(folderOf("blog/2027/hero.png")).toBe("blog/2027");
    expect(folderOf("hero.png")).toBe("");
    expect(baseName("blog/2027/hero.png")).toBe("hero.png");
    expect(movedPath("blog/2027/hero.png", "products")).toBe("products/hero.png");
    expect(movedPath("blog/hero.png", "")).toBe("hero.png");
    expect(folderLabel("")).toBe("Top level");
  });

  it("walks every folder, keeps empty ones and skips placeholders", async () => {
    const tree: Record<string, ListedItem[]> = {
      "": [
        { name: "blog", id: null },
        { name: "empty", id: null },
        { name: "logo.png", id: "1", metadata: { size: 100, mimetype: "image/png" }, created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-02T00:00:00Z" },
      ],
      blog: [{ name: "2027", id: null }, { name: "a.jpg", id: "2", metadata: { size: 5 } }],
      "blog/2027": [{ name: "b.pdf", id: "3", metadata: { mimetype: "application/pdf" } }],
      empty: [{ name: ".emptyFolderPlaceholder", id: "4" }],
    };
    const result = await walkBucket(async (prefix) => tree[prefix] ?? []);
    expect(result.folders).toEqual(["blog", "blog/2027", "empty"]);
    expect(result.files.map((file) => [file.path, file.folder])).toEqual([["logo.png", ""], ["blog/a.jpg", "blog"], ["blog/2027/b.pdf", "blog/2027"]]);
    expect(result.files[0]).toMatchObject({ size: 100, mime: "image/png", created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-02T00:00:00Z" });
    expect(result.truncated).toBe(false);
  });

  it("pages through big folders and stops at the limits", async () => {
    const big = Array.from({ length: 1500 }, (_, i) => ({ name: `f${i}.png`, id: String(i) }));
    const paged = await walkBucket(async (_prefix, offset) => big.slice(offset, offset + 1000));
    expect(paged.files).toHaveLength(1500);

    const capped = await walkBucket(async (_prefix, offset) => big.slice(offset, offset + 1000), { files: 10 });
    expect(capped.files).toHaveLength(10);
    expect(capped.truncated).toBe(true);
  });
});
