import { describe, expect, it } from "vitest";

import { listRecentPhotos, planPrune } from "@/lib/wall-studio/recent-photos";

const photo = (id: string, createdAt: number, bytes = 1000) => ({ id, createdAt, bytes });

describe("planPrune", () => {
  it("keeps the newest within the count", () => {
    const list = [photo("a", 1), photo("b", 2), photo("c", 3), photo("d", 4)];
    expect(planPrune(list, { maxItems: 2, maxBytes: 1e9 })).toEqual(["a", "b"]);
  });

  it("keeps the total size under the cap", () => {
    const list = [photo("a", 1, 400), photo("b", 2, 400), photo("c", 3, 400)];
    expect(planPrune(list, { maxItems: 10, maxBytes: 900 })).toEqual(["a"]);
  });

  it("never deletes the photo just added, even when it's the oldest", () => {
    const list = [photo("new", 0, 500), photo("b", 2, 500), photo("c", 3, 500)];
    expect(planPrune(list, { maxItems: 2, maxBytes: 1e9 }, "new")).toEqual(["b"]);
  });

  it("does nothing when everything fits", () => {
    expect(planPrune([photo("a", 1)], { maxItems: 8, maxBytes: 1e9 })).toEqual([]);
  });

  it("returns nothing where IndexedDB isn't available", async () => {
    expect(await listRecentPhotos()).toEqual([]);
  });
});
