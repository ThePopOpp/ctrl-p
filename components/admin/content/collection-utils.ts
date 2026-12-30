import type { CollectionMessage } from "@/components/admin/collection/collection-view";

// Small helpers shared by the CollectionView pages for content, blog, email,
// messages, marketing and communications.

export { downloadCsv } from "@/components/admin/products/product-ui";

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const csvCell = (value: unknown) => {
  if (value === null || value === undefined) return "";
  const text = Array.isArray(value) ? value.join("; ") : String(value);
  // Neutralise spreadsheet formulas; quote anything with separators.
  const safe = /^[=+\-@\t\r]/.test(text) && !/^-?\d/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/** Rows to CSV text: `columns` are [header, getter] pairs. */
export function rowsToCsv<T>(rows: T[], columns: [string, (row: T) => unknown][]) {
  const lines = [columns.map(([name]) => csvCell(name)).join(",")];
  for (const row of rows) lines.push(columns.map(([, get]) => csvCell(get(row))).join(","));
  return `${lines.join("\r\n")}\r\n`;
}

export const today = () => new Date().toISOString().slice(0, 10);

/**
 * Runs `fn` on each row one after another and sums up the outcome for the
 * quick-action bar: "Archived 3 posts." / "Archived 2 posts. 1 failed: …".
 */
export async function runEach<T>(
  rows: T[],
  fn: (row: T) => Promise<unknown>,
  verb: string,
  noun: [string, string],
  name?: (row: T) => string,
): Promise<CollectionMessage> {
  let ok = 0;
  const failures: string[] = [];
  for (const row of rows) {
    try {
      await fn(row);
      ok += 1;
    } catch (error) {
      const why = error instanceof Error ? error.message : "failed";
      failures.push(name ? `${name(row)}: ${why}` : why);
    }
  }
  const parts: string[] = [];
  if (ok) parts.push(`${verb} ${plural(ok, noun[0], noun[1])}.`);
  if (failures.length) parts.push(`${failures.length} failed: ${failures[0]}`);
  return { text: parts.join(" ") || "Nothing changed.", error: ok === 0 && failures.length > 0 };
}

/** Copies text; resolves to a message for the action bar. */
export async function copyText(text: string, what: string): Promise<CollectionMessage> {
  try {
    await navigator.clipboard.writeText(text);
    return { text: `Copied ${what}.` };
  } catch {
    return { text: "Couldn't copy to the clipboard.", error: true };
  }
}
