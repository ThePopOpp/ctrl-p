"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { BarChart3, Bookmark, Download, Loader2, Save, Trash2, Users } from "lucide-react";

import { AdminShell } from "@/components/admin/shell/admin-shell";
import { EmptyNotice, ErrorNotice, FieldLabel, NeedsMigrationNotice, ToolHeader, errorMessage, isNeedsMigration } from "@/components/admin/tools/tool-ui";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCell, isNumericColumn, reportFilename, reportToCsv, reportTotals } from "@/lib/admin/reports/csv";
import { REPORTS, reportDef, type ReportDef, type ReportRow, type SavedReport } from "@/lib/admin/reports/definitions";
import { RANGES, isRange, type RangeId } from "@/lib/admin/reports/ranges";
import { adminApi, downloadText } from "@/lib/admin/tools/client";
import { cn } from "@/lib/utils";

// Admin -> Reports (ported from Redial's Reports): pick a report and a date
// range, read the table, export CSV, and save the setup for later (privately
// or shared with staff).

type Selection = { kind: string; range: RangeId; since: string; until: string };
type RunResult = { report: ReportDef; rows: ReportRow[]; since: string; until: string; bucket: string; timeZone?: string };

function initialSelection(): Selection {
  const params = typeof window === "undefined" ? new URLSearchParams() : new URLSearchParams(window.location.search);
  const kind = reportDef(params.get("kind"))?.kind ?? REPORTS[0].kind;
  const range = params.get("range");
  return { kind, range: isRange(range) ? range : "90d", since: params.get("since") ?? "", until: params.get("until") ?? "" };
}

function query(selection: Selection) {
  const params = new URLSearchParams({ kind: selection.kind, range: selection.range });
  if (selection.range === "custom") {
    params.set("since", selection.since);
    params.set("until", selection.until);
  }
  return params.toString();
}

export function AdminReports() {
  return (
    <AdminShell crumb={["Reports"]}>
      {() => <ReportsBody />}
    </AdminShell>
  );
}

function ReportsBody() {
  const [selection, setSelection] = useState<Selection>(initialSelection);
  const [result, setResult] = useState<RunResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<SavedReport[]>([]);
  const [me, setMe] = useState<string | null>(null);
  const [savedMissing, setSavedMissing] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [customDraft, setCustomDraft] = useState({ since: selection.since, until: selection.until });

  const def = reportDef(selection.kind) ?? REPORTS[0];
  const groups = useMemo(() => Array.from(new Set(REPORTS.map((report) => report.group))), []);

  const run = useCallback(async (next: Selection) => {
    setLoading(true);
    setError(null);
    try {
      const data = await adminApi<RunResult>(`/api/admin/reports?${query(next)}`);
      setResult(data);
      if (next.range !== "custom") setCustomDraft({ since: data.since, until: data.until });
    } catch (err) {
      setError(errorMessage(err, "Couldn't run that report."));
    } finally {
      setLoading(false);
    }
  }, []);

  const loadSaved = useCallback(async () => {
    try {
      const data = await adminApi<{ saved: SavedReport[]; me: string }>("/api/admin/reports/saved");
      setSaved(data.saved);
      setMe(data.me);
      setSavedMissing(false);
    } catch (err) {
      if (isNeedsMigration(err)) setSavedMissing(true);
    }
  }, []);

  useEffect(() => {
    void run(selection);
    window.history.replaceState(null, "", `/admin/reports?${query(selection)}`);
  }, [selection, run]);

  useEffect(() => {
    void loadSaved();
  }, [loadSaved]);

  function exportCsv() {
    if (!result) return;
    downloadText(reportFilename(result.report, result.since, result.until), reportToCsv(result.report, result.rows));
  }

  async function removeSaved(report: SavedReport) {
    if (!window.confirm(`Delete the saved report "${report.name}"?`)) return;
    try {
      await adminApi(`/api/admin/reports/saved?id=${encodeURIComponent(report.id)}`, { method: "DELETE" });
      await loadSaved();
    } catch (err) {
      window.alert(errorMessage(err, "Couldn't delete that report."));
    }
  }

  const rows = result?.report.kind === def.kind ? result.rows : [];
  const totals = reportTotals(def, rows);

  return (
    <>
      <ToolHeader
        title="Reports"
        description="Sales, customers, money and pipeline reports over any date range. Export any report as CSV, or save it to come back to (privately or shared with staff)."
        actions={<>
          <Button variant="outline" size="sm" onClick={exportCsv} disabled={!rows.length || loading}><Download className="h-3.5 w-3.5" /> Export CSV</Button>
          <Button variant="outline" size="sm" onClick={() => setSaveOpen(true)} disabled={savedMissing}><Save className="h-3.5 w-3.5" /> Save report</Button>
        </>}
      />

      <div className="grid gap-6 lg:grid-cols-[15rem_1fr]">
        <nav aria-label="Reports" className="space-y-5 text-sm">
          {groups.map((group) => (
            <div key={group}>
              <p className="mb-1 px-2.5 text-xs font-medium text-muted-foreground">{group}</p>
              <ul className="space-y-0.5">
                {REPORTS.filter((report) => report.group === group).map((report) => (
                  <li key={report.kind}>
                    <button type="button" onClick={() => setSelection((current) => ({ ...current, kind: report.kind }))} aria-current={report.kind === def.kind ? "page" : undefined}
                      className={cn("block w-full rounded-md px-2.5 py-1.5 text-left", report.kind === def.kind ? "bg-accent font-medium" : "text-muted-foreground hover:bg-muted hover:text-foreground")}>{report.title}</button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <div>
            <p className="mb-1 px-2.5 text-xs font-medium text-muted-foreground">Saved</p>
            {savedMissing ? (
              <p className="px-2.5 text-xs text-muted-foreground">Saving reports needs the admin tools database update.</p>
            ) : saved.length === 0 ? (
              <p className="px-2.5 text-xs text-muted-foreground">None yet. Use Save report to keep a report and range here.</p>
            ) : (
              <ul className="space-y-0.5">
                {saved.map((report) => (
                  <li key={report.id} className="group flex items-center gap-1">
                    <button type="button" className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-left text-muted-foreground hover:bg-muted hover:text-foreground"
                      onClick={() => {
                        const range = isRange(report.range) ? report.range : "90d";
                        setCustomDraft({ since: report.since ?? "", until: report.until ?? "" });
                        setSelection({ kind: report.kind, range, since: report.since ?? "", until: report.until ?? "" });
                      }}>
                      {report.shared ? <Users className="h-3.5 w-3.5 shrink-0" /> : <Bookmark className="h-3.5 w-3.5 shrink-0" />}
                      <span className="truncate">{report.name}</span>
                    </button>
                    {report.created_by === me && (
                      <button type="button" aria-label={`Delete saved report ${report.name}`} onClick={() => void removeSaved(report)} className="rounded p-1 text-muted-foreground opacity-0 hover:text-red-600 focus:opacity-100 group-hover:opacity-100">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </nav>

        <div className="min-w-0 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label="Date range" className="flex flex-wrap gap-1 rounded-lg border bg-muted/40 p-1">
              {RANGES.map((range) => (
                <button key={range.id} type="button" onClick={() => setSelection((current) => ({ ...current, range: range.id }))} aria-pressed={selection.range === range.id}
                  className={cn("rounded-md px-2.5 py-1 text-xs font-medium", selection.range === range.id ? "bg-card shadow-sm" : "text-muted-foreground hover:text-foreground")}>{range.label}</button>
              ))}
            </div>
            <form className="flex flex-wrap items-center gap-1.5 text-xs" onSubmit={(event) => {
              event.preventDefault();
              if (!customDraft.since || !customDraft.until || customDraft.since > customDraft.until) return;
              setSelection((current) => ({ ...current, range: "custom", since: customDraft.since, until: customDraft.until }));
            }}>
              <label className="sr-only" htmlFor="report-since">From</label>
              <input id="report-since" type="date" value={customDraft.since} onChange={(event) => setCustomDraft((draft) => ({ ...draft, since: event.target.value }))} required className="h-8 rounded-lg border border-input bg-transparent px-2" />
              <span className="text-muted-foreground">to</span>
              <label className="sr-only" htmlFor="report-until">To</label>
              <input id="report-until" type="date" value={customDraft.until} onChange={(event) => setCustomDraft((draft) => ({ ...draft, until: event.target.value }))} required className="h-8 rounded-lg border border-input bg-transparent px-2" />
              <button type="submit" className={cn("h-8 rounded-lg border px-2.5 font-medium", selection.range === "custom" ? "bg-accent" : "hover:bg-muted")}>Apply</button>
            </form>
            {loading && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
          </div>

          <div>
            <h2 className="text-base font-semibold">{def.title}</h2>
            <p className="text-sm text-muted-foreground">{def.description}{result ? ` ${result.since} to ${result.until}${result.timeZone ? ` (${result.timeZone.replace(/_/g, " ")} time)` : ""}.` : ""}</p>
          </div>

          {error ? (
            <ErrorNotice message={error} onRetry={() => void run(selection)} />
          ) : loading && !result ? (
            <div className="space-y-2">{Array.from({ length: 6 }).map((_, index) => <div key={index} className="h-9 animate-pulse rounded-md bg-muted" />)}</div>
          ) : rows.length === 0 ? (
            <EmptyNotice icon={BarChart3} title="Nothing in this period">Try a longer date range.</EmptyNotice>
          ) : (
            <div className={cn("overflow-x-auto rounded-xl border", loading && "opacity-60")}>
              <Table>
                <TableHeader>
                  <TableRow>{def.columns.map((column) => <TableHead key={column.key} className={cn(isNumericColumn(column) && "text-right")}>{column.label}</TableHead>)}</TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row, index) => (
                    <TableRow key={index}>
                      {def.columns.map((column) => <TableCell key={column.key} className={cn(isNumericColumn(column) && "text-right tabular-nums", column.format === "text" && "max-w-xs truncate")}>{formatCell(row[column.key], column)}</TableCell>)}
                    </TableRow>
                  ))}
                  {rows.length > 1 && totals.some((total) => total !== null) && (
                    <TableRow className="bg-muted/40 font-medium">
                      {def.columns.map((column, index) => <TableCell key={column.key} className={cn(isNumericColumn(column) && "text-right tabular-nums")}>{index === 0 ? "Total" : totals[index] === null ? "" : formatCell(totals[index], column)}</TableCell>)}
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      </div>

      {savedMissing && <div className="mt-6"><NeedsMigrationNotice tool="Saved reports" /></div>}

      <SaveReportDialog open={saveOpen} onOpenChange={setSaveOpen} def={def} selection={selection} result={result} onSaved={loadSaved} />
    </>
  );
}

function SaveReportDialog({ open, onOpenChange, def, selection, result, onSaved }: { open: boolean; onOpenChange: (open: boolean) => void; def: ReportDef; selection: Selection; result: RunResult | null; onSaved: () => Promise<void> }) {
  const [name, setName] = useState(def.title);
  const [shared, setShared] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setName(def.title);
      setShared(false);
      setMessage(null);
    }
  }, [open, def.title]);

  async function save() {
    setSaving(true);
    setMessage(null);
    try {
      await adminApi("/api/admin/reports/saved", {
        method: "POST",
        json: { name, kind: def.kind, range: selection.range, since: result?.since ?? selection.since, until: result?.until ?? selection.until, shared },
      });
      await onSaved();
      onOpenChange(false);
    } catch (err) {
      setMessage(isNeedsMigration(err) ? "Saving reports needs the admin tools database update." : errorMessage(err, "Couldn't save the report."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Save report</DialogTitle>
          <DialogDescription>Keeps this report and date range in the Saved list.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <FieldLabel label="Name"><Input value={name} maxLength={120} onChange={(event) => setName(event.target.value)} /></FieldLabel>
          <label className="flex items-center gap-2 text-sm"><Checkbox checked={shared} onCheckedChange={(value) => setShared(value === true)} /> Share with all staff</label>
          <p className="text-xs text-muted-foreground">{selection.range === "custom" ? `Always ${result?.since ?? selection.since} to ${result?.until ?? selection.until}.` : "The range moves with today, e.g. always the last 90 days."}</p>
          {message && <p className="text-sm text-red-600 dark:text-red-300">{message}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={() => void save()} disabled={saving || !name.trim()}>{saving ? "Saving..." : "Save"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
