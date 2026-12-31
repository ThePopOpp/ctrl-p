import type { ReportColumn, ReportDef, ReportRow } from "@/lib/admin/reports/definitions";

// Report display and CSV export. CSV keeps plain numbers (no $ or commas) so
// spreadsheets can add them up, and neutralizes cells that a spreadsheet would
// run as a formula.

const NUMERIC = new Set(["count", "money", "percent"]);
export const isNumericColumn = (column: ReportColumn) => NUMERIC.has(column.format);

const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function formatCell(value: unknown, column: ReportColumn): string {
  if (value === null || value === undefined || value === "") return "—";
  const n = Number(value);
  switch (column.format) {
    case "money": return currency.format(n);
    case "percent": return `${n}%`;
    case "count": return n.toLocaleString("en-US");
    default: return String(value);
  }
}

/** Sum of each count/money column (null for the others, and for averages). */
export function reportTotals(def: ReportDef, rows: ReportRow[]): (number | null)[] {
  return def.columns.map((column) =>
    (column.format === "count" || column.format === "money") && !column.key.startsWith("avg_")
      ? Math.round(rows.reduce((sum, row) => sum + (Number(row[column.key]) || 0), 0) * 100) / 100
      : null,
  );
}

export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let text = typeof value === "number" ? String(value) : String(value);
  // A leading = + - @ (or tab / CR) makes Excel and Sheets evaluate the cell.
  if (typeof value !== "number" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function csvValue(value: unknown, column: ReportColumn) {
  if (value === null || value === undefined || value === "") return "";
  if (column.format === "money") return (Math.round(Number(value) * 100) / 100).toFixed(2);
  if (column.format === "count" || column.format === "percent") return String(Number(value));
  return csvCell(value);
}

/** The whole report as CSV text (header, rows and, with `withTotals`, a Total row). */
export function reportToCsv(def: ReportDef, rows: ReportRow[], withTotals = true): string {
  const lines = [def.columns.map((column) => csvCell(column.label)).join(",")];
  for (const row of rows) lines.push(def.columns.map((column) => csvValue(row[column.key], column)).join(","));
  if (withTotals && rows.length > 1) {
    const totals = reportTotals(def, rows);
    if (totals.some((total) => total !== null)) {
      lines.push(def.columns.map((column, index) => (index === 0 ? "Total" : totals[index] === null ? "" : csvValue(totals[index], column))).join(","));
    }
  }
  return lines.join("\r\n") + "\r\n";
}

export function reportFilename(def: ReportDef, since: string, until: string) {
  return `ctrlp_${def.kind}_${since}_${until}.csv`;
}
