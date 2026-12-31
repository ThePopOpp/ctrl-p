import { describe, expect, it } from "vitest";

import { crumbs, folderName, isReadOnlyBucket, isSafePath, joinPath, mediaFilename, mediaKind, normalizePrefix, parentPrefix } from "@/lib/admin/media/media";

describe("media", () => {
  it("accepts only safe relative paths", () => {
    expect(isSafePath("blog/2026/hero.png")).toBe(true);
    expect(isSafePath("../secret")).toBe(false);
    expect(isSafePath("a/../b")).toBe(false);
    expect(isSafePath("/abs")).toBe(false);
    expect(isSafePath("a//b")).toBe(false);
    expect(isSafePath("a/")).toBe(false);
    expect(isSafePath("")).toBe(false);
    expect(isSafePath("a\b")).toBe(false);
  });

  it("normalizes prefixes", () => {
    expect(normalizePrefix("/blog/2026/")).toBe("blog/2026");
    expect(normalizePrefix("")).toBe("");
    expect(normalizePrefix(null)).toBe("");
    expect(normalizePrefix("blog/../x")).toBeNull();
    expect(joinPath("", "a.png")).toBe("a.png");
    expect(joinPath("blog", "a.png")).toBe("blog/a.png");
    expect(parentPrefix("a/b/c")).toBe("a/b");
    expect(parentPrefix("a")).toBe("");
    expect(crumbs("a/b")).toEqual([{ name: "a", prefix: "a" }, { name: "b", prefix: "a/b" }]);
  });

  it("cleans names", () => {
    expect(mediaFilename("Summer Sale (1).PNG")).toBe("Summer-Sale-1.png");
    expect(mediaFilename("../../x.svg")).toBe("x.svg");
    expect(folderName("Blog images!")).toBe("Blog-images");
  });

  it("knows kinds and read-only buckets", () => {
    expect(mediaKind("a.webp")).toBe("image");
    expect(mediaKind("clip", "video/mp4")).toBe("video");
    expect(mediaKind("x.pdf")).toBe("pdf");
    expect(mediaKind("x.zip")).toBe("file");
    expect(isReadOnlyBucket("customer-artwork")).toBe(true);
    expect(isReadOnlyBucket("media")).toBe(false);
  });
});
