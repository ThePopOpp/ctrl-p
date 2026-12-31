import { describe, expect, it } from "vitest";

import { PLAN_TEMPLATES, completedAtFor, isPriority, isTaskStatus, planTemplate, summarizeTasks, templateTaskRows } from "@/lib/admin/plans/plans";

describe("plans", () => {
  it("builds template tasks with due dates counted from the start", () => {
    const rows = templateTaskRows(planTemplate("large_job")!, "plan-1", "2026-12-30", "user-1");
    expect(rows[0]).toMatchObject({ plan_id: "plan-1", due_date: "2026-12-31", status: "not_started", priority: "high", position: 1000, created_by: "user-1" });
    expect(rows[2].due_date).toBe("2027-01-02");
    expect(rows.some((row) => row.is_milestone)).toBe(true);
    expect(templateTaskRows(planTemplate("blank")!, "p", "2026-01-01", null)).toEqual([]);
  });

  it("templates only use known priorities and unique ids", () => {
    const ids = PLAN_TEMPLATES.map((template) => template.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const template of PLAN_TEMPLATES) for (const task of template.tasks) if (task.priority) expect(isPriority(task.priority)).toBe(true);
  });

  it("summarizes done and overdue tasks", () => {
    expect(summarizeTasks([
      { status: "complete", due_date: "2026-01-01" },
      { status: "in_progress", due_date: "2026-12-01" },
      { status: "not_started", due_date: "2027-01-05" },
      { status: "waiting", due_date: null },
    ], "2026-12-31")).toEqual({ tasks: 4, done: 1, overdue: 1 });
  });

  it("stamps completion only for complete tasks", () => {
    expect(completedAtFor("complete", null, "2026-12-31T00:00:00Z")).toBe("2026-12-31T00:00:00Z");
    expect(completedAtFor("complete", "2026-12-01T00:00:00Z")).toBe("2026-12-01T00:00:00Z");
    expect(completedAtFor("in_progress", "2026-12-01T00:00:00Z")).toBeNull();
    expect(isTaskStatus("blocked")).toBe(true);
    expect(isTaskStatus("done")).toBe(false);
  });
});
