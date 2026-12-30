// A small CSV export shared by the production, bookings, artwork, designers
// and Wall Studio collections' "Export CSV" quick action.

export type CsvColumn<T> = [header: string, get: (row: T) => unknown];

const cell = (value: unknown) => {
  if (value === null || value === undefined) return "";
  const text = Array.isArray(value) ? value.join("; ") : String(value);
  // Neutralise spreadsheet formulas; quote anything with separators.
  const safe = /^[=+\-@\t\r]/.test(text) && !/^-?\d/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export function rowsToCsv<T>(rows: T[], columns: CsvColumn<T>[]) {
  const lines = [columns.map(([header]) => cell(header)).join(",")];
  for (const row of rows) lines.push(columns.map(([, get]) => cell(get(row))).join(","));
  return `${lines.join("\r\n")}\r\n`;
}

/** Builds the CSV and downloads it as `<name>-YYYY-MM-DD.csv`; returns a message for the action bar. */
export function exportCsv<T>(name: string, rows: T[], columns: CsvColumn<T>[], noun: [string, string] = ["row", "rows"]) {
  const csv = rowsToCsv(rows, columns);
  const blob = new Blob(["﻿", csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${name}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return `Exported ${rows.length} ${rows.length === 1 ? noun[0] : noun[1]} to CSV.`;
}

/** Runs `fn` for each row (a few at a time) and sums up what worked. */
export async function forEachRow<T>(rows: T[], fn: (row: T) => Promise<unknown>, concurrency = 4) {
  const failures: { row: T; error: string }[] = [];
  let ok = 0;
  let next = 0;
  const worker = async () => {
    while (next < rows.length) {
      const row = rows[next++];
      try {
        await fn(row);
        ok += 1;
      } catch (error) {
        failures.push({ row, error: error instanceof Error ? error.message : "Request failed." });
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, rows.length) }, worker));
  return { ok, failures };
}

/** "Updated 3 jobs." / "Updated 2 jobs. 1 failed: …" as an action-bar message. */
export function bulkMessage(result: { ok: number; failures: { error: string }[] }, verb: string, noun: [string, string]) {
  const parts: string[] = [];
  if (result.ok) parts.push(`${verb} ${result.ok} ${result.ok === 1 ? noun[0] : noun[1]}.`);
  if (result.failures.length) parts.push(`${result.failures.length} failed: ${result.failures[0].error}`);
  return { text: parts.join(" ") || "Nothing changed.", error: result.ok === 0 && result.failures.length > 0 };
}

/** The local calendar day (YYYY-MM-DD) of an ISO time, e.g. from a "date" quick action. */
export function localDay(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso.slice(0, 10);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
