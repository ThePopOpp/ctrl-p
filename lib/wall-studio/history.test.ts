import { describe, expect, it } from "vitest";

import { checkpoint, commit, createHistory, HISTORY_LIMIT, redo, replace, reset, settle, undo } from "@/lib/wall-studio/history";

describe("history", () => {
  it("undoes and redoes committed steps", () => {
    let h = createHistory(1);
    h = commit(h, 2);
    h = commit(h, 3);
    h = undo(h);
    expect(h.present).toBe(2);
    h = undo(h);
    expect(h.present).toBe(1);
    expect(undo(h)).toBe(h);
    h = redo(h);
    expect(h.present).toBe(2);
    h = commit(h, 9);
    expect(h.future).toEqual([]);
    expect(redo(h)).toBe(h);
  });

  it("records a whole drag as one step", () => {
    let h = createHistory("a");
    h = checkpoint(h);
    h = replace(h, "b");
    h = replace(h, "c");
    h = settle(h);
    expect(h.past).toEqual(["a"]);
    expect(undo(h).present).toBe("a");
  });

  it("drops a gesture that changed nothing", () => {
    let h = createHistory({ v: 1 });
    h = checkpoint(h);
    h = replace(h, { v: 1 });
    h = settle(h, (a, b) => JSON.stringify(a) === JSON.stringify(b));
    expect(h.past).toEqual([]);
  });

  it("ignores a commit of the same value", () => {
    const h = createHistory(5);
    expect(commit(h, 5)).toBe(h);
  });

  it("keeps at most HISTORY_LIMIT steps", () => {
    let h = createHistory(0);
    for (let i = 1; i <= HISTORY_LIMIT + 10; i++) h = commit(h, i);
    expect(h.past.length).toBe(HISTORY_LIMIT);
    expect(h.past[0]).toBe(10);
  });

  it("resets", () => {
    expect(reset(7)).toEqual({ past: [], present: 7, future: [] });
  });
});
