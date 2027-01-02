import { describe, expect, it } from "vitest";

import { beamRun, listWindow, longest, scrambleFrame, SCRAMBLE_GLYPHS } from "./sequence";

describe("listWindow", () => {
  it("is empty before anything has dropped in or with no items", () => {
    expect(listWindow(0, 5, 3)).toEqual([]);
    expect(listWindow(4, 0, 3)).toEqual([]);
    expect(listWindow(4, 5, 0)).toEqual([]);
  });

  it("shows the newest first", () => {
    expect(listWindow(2, 5, 3)).toEqual([
      { seq: 1, index: 1 },
      { seq: 0, index: 0 },
    ]);
  });

  it("keeps the visible slots plus one leaving", () => {
    expect(listWindow(6, 10, 3).map((s) => s.seq)).toEqual([5, 4, 3, 2]);
  });

  it("loops back to the first item", () => {
    expect(listWindow(7, 3, 2)).toEqual([
      { seq: 6, index: 0 },
      { seq: 5, index: 2 },
      { seq: 4, index: 1 },
    ]);
  });
});

describe("scrambleFrame", () => {
  const zero = () => 0;

  it("is the text once fully resolved", () => {
    expect(scrambleFrame("Chandler, AZ", 1)).toBe("Chandler, AZ");
  });

  it("keeps spaces and punctuation while scrambling the rest", () => {
    expect(scrambleFrame("ab, cd", 0, zero)).toBe(`${SCRAMBLE_GLYPHS[0]}${SCRAMBLE_GLYPHS[0]}, ${SCRAMBLE_GLYPHS[0]}${SCRAMBLE_GLYPHS[0]}`);
  });

  it("resolves from the left as progress grows", () => {
    expect(scrambleFrame("abcd", 0.5, zero)).toBe(`ab${SCRAMBLE_GLYPHS[0]}${SCRAMBLE_GLYPHS[0]}`);
  });

  it("clamps progress and keeps the length", () => {
    expect(scrambleFrame("abcd", -1, () => 0.999).length).toBe(4);
    expect(scrambleFrame("abcd", 2)).toBe("abcd");
  });
});

describe("longest", () => {
  it("returns the longest word", () => {
    expect(longest(["you", "every business", "brands"])).toBe("every business");
    expect(longest([])).toBe("");
  });
});

describe("beamRun", () => {
  it("is null until the beam first fires", () => {
    expect(beamRun(0, 0, 4)).toBeNull();
    expect(beamRun(2, 2, 4)).toBeNull();
  });

  it("counts each time the loop comes back round", () => {
    expect(beamRun(1, 0, 4)).toBe(0);
    expect(beamRun(4, 0, 4)).toBe(0);
    expect(beamRun(5, 0, 4)).toBe(1);
    expect(beamRun(4, 3, 4)).toBe(0); // the beam from the last step back to the first
    expect(beamRun(8, 3, 4)).toBe(1);
  });

  it("is null for an empty loop", () => {
    expect(beamRun(3, 0, 0)).toBeNull();
  });
});
