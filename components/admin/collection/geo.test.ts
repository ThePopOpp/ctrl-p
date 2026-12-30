import { describe, expect, it } from "vitest";

import {
  chunk,
  cleanAddress,
  clusterPoints,
  createRateLimiter,
  isSameSpot,
  isValidPoint,
  joinAddress,
  normalizeAddressKey,
  parseNominatim,
  projectPoint,
  pruneGeoCache,
  resolveLocation,
  uniqueAddresses,
} from "./geo";

describe("normalizeAddressKey", () => {
  it("ignores case, punctuation, accents and spacing", () => {
    expect(normalizeAddressKey("123 Main St., Phoenix, AZ 85004")).toBe("123 main st phoenix az 85004");
    expect(normalizeAddressKey("  123  main st phoenix az 85004 ")).toBe("123 main st phoenix az 85004");
    expect(normalizeAddressKey("Café #4, Montréal")).toBe("cafe 4 montreal");
  });
  it("returns an empty key for nothing to look up", () => {
    expect(normalizeAddressKey(null)).toBe("");
    expect(normalizeAddressKey("")).toBe("");
    expect(normalizeAddressKey(" , - ")).toBe("");
  });
  it("caps the length", () => {
    expect(normalizeAddressKey("a".repeat(1000))).toHaveLength(300);
  });
});

describe("addresses", () => {
  it("cleans and joins parts", () => {
    expect(cleanAddress(" 1 Main St ,, Phoenix ,AZ ")).toBe("1 Main St, Phoenix, AZ");
    expect(joinAddress("1 Main St", null, "", "Phoenix", undefined, "AZ 85004")).toBe("1 Main St, Phoenix, AZ 85004");
  });
  it("dedupes by key, first spelling wins", () => {
    expect(uniqueAddresses(["1 Main St, Phoenix", "1 main st phoenix", null, "", "2 Elm"])).toEqual([
      { key: "1 main st phoenix", address: "1 Main St, Phoenix" },
      { key: "2 elm", address: "2 Elm" },
    ]);
  });
});

describe("points", () => {
  it("validates coordinates", () => {
    expect(isValidPoint(33.45, -112.07)).toBe(true);
    expect(isValidPoint(0, 0)).toBe(false);
    expect(isValidPoint(91, 0)).toBe(false);
    expect(isValidPoint(NaN, 1)).toBe(false);
    expect(isValidPoint("33", "-112")).toBe(false);
  });
  it("resolves a location to a point, an address or nothing", () => {
    expect(resolveLocation({ lat: 33.4, lng: -112 })).toEqual({ kind: "point", lat: 33.4, lng: -112, label: undefined });
    expect(resolveLocation({ lat: "33.4", lng: "-112", label: "Shop" })).toEqual({ kind: "point", lat: 33.4, lng: -112, label: "Shop" });
    expect(resolveLocation({ lat: null, lng: null, address: "1 Main St., Phoenix" })).toEqual({
      kind: "address",
      address: "1 Main St., Phoenix",
      key: "1 main st phoenix",
      label: undefined,
    });
    expect(resolveLocation({ lat: "", lng: "", address: "  " })).toBeNull();
    expect(resolveLocation(null)).toBeNull();
  });
  it("reads Nominatim answers", () => {
    expect(parseNominatim([{ lat: "33.44", lon: "-112.07" }])).toEqual({ lat: 33.44, lng: -112.07 });
    expect(parseNominatim([])).toBeNull();
    expect(parseNominatim({ error: "x" })).toBeNull();
    expect(parseNominatim([{ lat: "abc", lon: "1" }])).toBeNull();
  });
});

describe("chunk", () => {
  it("splits into batches", () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(chunk([], 25)).toEqual([]);
    expect(chunk([1, 2], 0)).toEqual([[1], [2]]);
  });
});

describe("pruneGeoCache", () => {
  const now = 1_000_000_000_000;
  it("drops malformed entries and expired misses", () => {
    const out = pruneGeoCache(
      {
        good: [33, -112, now - 10],
        miss: [null, null, now - 1000],
        oldMiss: [null, null, now - 8 * 24 * 3600 * 1000],
        bad: "x",
        badPoint: [500, 1, now],
      },
      now,
    );
    expect(Object.keys(out).sort()).toEqual(["good", "miss"]);
  });
  it("keeps the newest entries", () => {
    const out = pruneGeoCache({ a: [1, 1, 1], b: [2, 2, 3], c: [3, 3, 2] }, now, 2);
    expect(Object.keys(out)).toEqual(["b", "c"]);
  });
});

describe("createRateLimiter", () => {
  it("spaces calls at least the interval apart, in order", async () => {
    let clock = 0;
    const sleeps: number[] = [];
    const starts: number[] = [];
    const limit = createRateLimiter(
      1000,
      () => clock,
      async (ms) => {
        sleeps.push(ms);
        clock += ms;
      },
    );
    const results = await Promise.all([1, 2, 3].map((n) => limit(async () => (starts.push(clock), n))));
    expect(results).toEqual([1, 2, 3]);
    expect(starts).toEqual([0, 1000, 2000]);
    expect(sleeps).toEqual([1000, 1000]);
  });
  it("keeps going after a failure", async () => {
    let clock = 0;
    const limit = createRateLimiter(10, () => clock, async (ms) => void (clock += ms));
    await expect(limit(async () => Promise.reject(new Error("boom")))).rejects.toThrow("boom");
    await expect(limit(async () => "ok")).resolves.toBe("ok");
  });
});

describe("clusterPoints", () => {
  it("projects the map origin to the world centre", () => {
    const { x, y } = projectPoint(0, 0, 0);
    expect(x).toBeCloseTo(128);
    expect(y).toBeCloseTo(128);
  });
  const pts = [
    { id: "a", lat: 33.45, lng: -112.07 },
    { id: "b", lat: 33.4501, lng: -112.0701 },
    { id: "c", lat: 40.71, lng: -74.0 },
  ];
  it("merges nearby points when zoomed out and splits them when zoomed in", () => {
    const far = clusterPoints(pts, 4);
    expect(far).toHaveLength(2);
    expect(far.find((c) => c.ids.length === 2)?.ids).toEqual(["a", "b"]);
    const near = clusterPoints(pts, 20);
    expect(near).toHaveLength(3);
  });
  it("gives each cluster its bounds and centre", () => {
    const [pair] = clusterPoints(pts.slice(0, 2), 4);
    expect(pair.lat).toBeCloseTo(33.45005);
    expect(pair.bounds).toEqual([
      [33.45, -112.0701],
      [33.4501, -112.07],
    ]);
    expect(isSameSpot(pair.bounds)).toBe(false);
    expect(isSameSpot([[1, 1], [1, 1]])).toBe(true);
  });
});
