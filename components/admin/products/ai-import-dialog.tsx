"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Check, Circle, Loader2, Sparkles, TriangleAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import { cn } from "@/lib/utils";

const STAGES = [
  { key: "fetching", label: "Fetching page" },
  { key: "reading", label: "Reading product" },
  { key: "images", label: "Saving images" },
  { key: "creating", label: "Creating draft" },
] as const;
type Stage = (typeof STAGES)[number]["key"];

type Line = { stage?: Stage; product_id?: string; warnings?: string[]; error?: string; status?: number };

const validUrl = (value: string) => {
  try {
    const url = new URL(value.trim());
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
};

/**
 * Paste a vendor or manufacturer product URL; AI reads the page and creates a
 * draft product, then opens it in the editor.
 */
export function AiImportDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [stage, setStage] = useState<Stage | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!open) {
      abort.current?.abort();
      setStage(null);
      setRunning(false);
      setError(null);
      setDone(false);
    }
  }, [open]);

  const run = async () => {
    const target = url.trim();
    if (!validUrl(target)) {
      setError("Enter the full address of the product page, starting with https://");
      return;
    }
    setRunning(true);
    setError(null);
    setStage("fetching");
    const controller = new AbortController();
    abort.current = controller;
    try {
      const db = getSupabaseBrowserClient();
      const session = db ? (await db.auth.getSession()).data.session : null;
      if (!session?.access_token) throw new Error("Your session ended. Sign in again.");

      const response = await fetch("/api/admin/products/ai-import?stream=1", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ url: target }),
        signal: controller.signal,
      });

      const type = response.headers.get("content-type") ?? "";
      if (!response.ok || !type.includes("ndjson") || !response.body) {
        const payload = (await response.json().catch(() => ({}))) as { error?: string };
        if (response.status === 501) throw new Error(payload.error || "AI import isn't set up on this server yet.");
        throw new Error(payload.error || `Import failed (${response.status}).`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let result: Line | null = null;
      for (;;) {
        const { done: finished, value } = await reader.read();
        if (value) buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const raw of lines) {
          if (!raw.trim()) continue;
          const line = JSON.parse(raw) as Line;
          if (line.stage) setStage(line.stage);
          if (line.error) throw new Error(line.error);
          if (line.product_id) result = line;
        }
        if (finished) break;
      }
      if (!result?.product_id) throw new Error("The import stopped before the draft was created. Try again.");
      setDone(true);
      onOpenChange(false);
      router.push(`/admin/products/${result.product_id}`);
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return;
      setError(err instanceof Error ? err.message : "Import failed.");
    } finally {
      setRunning(false);
    }
  };

  const current = stage ? STAGES.findIndex((s) => s.key === stage) : -1;

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!running || !next) onOpenChange(next); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-primary" /> Import a product with AI</DialogTitle>
          <DialogDescription>
            Paste a product page from a supplier or manufacturer. AI reads it and creates a draft with copy, options, specs and photos. Nothing goes live until you publish it.
          </DialogDescription>
        </DialogHeader>

        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!running) void run();
          }}
        >
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-muted-foreground">Product page URL</span>
            <Input
              type="url"
              inputMode="url"
              autoFocus
              value={url}
              disabled={running}
              placeholder="https://www.example.com/products/vinyl-banner"
              aria-invalid={error ? true : undefined}
              onChange={(e) => { setUrl(e.target.value); setError(null); }}
            />
          </label>

          {(running || stage) && (
            <ol className="space-y-1.5" aria-label="Import progress" aria-live="polite">
              {STAGES.map((s, i) => {
                const state = done || i < current ? "done" : i === current ? (error ? "failed" : "active") : "waiting";
                return (
                  <li key={s.key} className={cn("flex items-center gap-2 text-sm", state === "waiting" && "text-muted-foreground")}>
                    {state === "done" ? (
                      <Check className="h-4 w-4 text-emerald-600" aria-hidden />
                    ) : state === "active" ? (
                      <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden />
                    ) : state === "failed" ? (
                      <TriangleAlert className="h-4 w-4 text-destructive" aria-hidden />
                    ) : (
                      <Circle className="h-4 w-4" aria-hidden />
                    )}
                    {s.label}
                    <span className="sr-only">{state}</span>
                  </li>
                );
              })}
            </ol>
          )}

          {error && (
            <p className="rounded-md border border-destructive/40 bg-destructive/5 p-2.5 text-sm text-destructive" role="alert">{error}</p>
          )}

          <p className="text-[11px] text-muted-foreground">
            {running
              ? "Closing this window doesn't stop an import that's already running; the draft will appear in Products."
              : "Imports one page; it doesn't crawl. A cost is saved only when the page shows a price. Review everything before publishing."}
          </p>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
            <Button type="submit" disabled={running || !url.trim()}>
              {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              {running ? "Importing…" : error ? "Try again" : "Import"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
