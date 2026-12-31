"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

import { adminFetch } from "./settings-api";

type AuditRow = { id: string; actor: string | null; action: string; target: string | null; detail: Record<string, unknown> | null; ok: boolean | null; created_at: string };

const human = (value: string) => value.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

// Settings -> Audit log: admin actions (activity_logs, including every
// integration change) and, for owners and admins, MCP connector calls.
export function AuditTab({ canSeeConnector }: { canSeeConnector: boolean }) {
  const [source, setSource] = useState<"admin" | "mcp">("admin");
  const [rows, setRows] = useState<AuditRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async (which: "admin" | "mcp") => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminFetch(`/api/admin/settings/audit?source=${which}`);
      const body = (await res.json().catch(() => ({}))) as { rows?: AuditRow[]; error?: string };
      if (!res.ok) throw new Error(body.error || `Couldn't load the audit log (${res.status}).`);
      setRows(body.rows ?? []);
    } catch (e) {
      setRows([]);
      setError(e instanceof Error ? e.message : "Couldn't load the audit log.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(source); }, [load, source]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg bg-muted p-1 text-sm">
          {(["admin", ...(canSeeConnector ? ["mcp"] : [])] as ("admin" | "mcp")[]).map((s) => (
            <button key={s} type="button" onClick={() => setSource(s)} className={cn("rounded-md px-3 py-1", source === s ? "bg-background font-medium shadow" : "text-muted-foreground")}>
              {s === "admin" ? "Admin actions" : "MCP connector"}
            </button>
          ))}
        </div>
        <Button size="sm" variant="ghost" disabled={loading} onClick={() => void load(source)}><RefreshCw className={cn("mr-1.5 h-3.5 w-3.5", loading && "animate-spin")} /> Refresh</Button>
      </div>
      {error && <p className="rounded-xl border border-destructive/40 p-3 text-sm text-destructive">{error}</p>}
      {rows && rows.length === 0 && !error && <p className="rounded-xl border p-4 text-sm text-muted-foreground">Nothing logged yet.</p>}
      {rows && rows.length > 0 && (
        <div className="rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow><TableHead>When</TableHead><TableHead>Who</TableHead><TableHead>Action</TableHead><TableHead>Details</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => {
                const detail = r.detail && Object.keys(r.detail).length ? JSON.stringify(r.detail) : r.target ?? "—";
                return (
                  <TableRow key={r.id}>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{new Date(r.created_at).toLocaleString()}</TableCell>
                    <TableCell className="text-sm">{r.actor ?? "—"}</TableCell>
                    <TableCell className="text-sm">
                      {human(r.action)}
                      {r.ok === false && <span className="ml-1.5 text-xs text-destructive">failed</span>}
                    </TableCell>
                    <TableCell className="max-w-md truncate text-xs text-muted-foreground" title={detail}>{detail}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
