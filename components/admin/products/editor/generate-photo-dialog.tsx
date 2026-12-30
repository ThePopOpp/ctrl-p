"use client";

import { useState } from "react";
import { Loader2, Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { PipelineApiError } from "@/lib/pipeline/client";
import { cn } from "@/lib/utils";

import { generatePhoto, type PhotoUse } from "./api";

const USES: { value: PhotoUse; label: string; hint: string }[] = [
  { value: "featured", label: "Featured image", hint: "Replaces the main photo." },
  { value: "gallery", label: "Add to gallery", hint: "Adds it after the other photos." },
  { value: "mockup_base", label: "Mockup base", hint: "The clean photo designs are placed on." },
];

export function GeneratePhotoDialog({ open, onOpenChange, productId, onGenerated }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  productId: string | null;
  onGenerated: (url: string, use: PhotoUse) => void;
}) {
  const [scene, setScene] = useState("");
  const [showcase, setShowcase] = useState(true);
  const [use, setUse] = useState<PhotoUse>("gallery");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<string | null>(null);

  const run = async () => {
    if (!productId) return;
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const response = await generatePhoto(productId, { custom_scene: scene.trim() || undefined, showcase, use_as: use });
      if (!response.image_url) throw new Error("No image came back. Try again.");
      setResult(response.image_url);
      onGenerated(response.image_url, use);
    } catch (err) {
      if (err instanceof PipelineApiError && err.status === 501) setError("Photo generation isn't set up on this server yet (the image AI key is missing).");
      else if (err instanceof PipelineApiError && err.status === 404) setError("Photo generation isn't available yet.");
      else setError(err instanceof Error ? err.message : "Couldn't generate a photo.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!busy) { onOpenChange(o); if (!o) { setResult(null); setError(""); } } }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Generate a product photo</DialogTitle>
          <DialogDescription>AI makes a photo of this product from its details and images. Check it before you publish.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-muted-foreground">Scene (optional)</span>
            <Textarea rows={3} value={scene} onChange={(e) => setScene(e.target.value)} placeholder="e.g. hanging on a chain-link fence at a youth soccer game, late afternoon light" disabled={busy} />
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5" checked={showcase} onChange={(e) => setShowcase(e.target.checked)} disabled={busy} />
            <span>
              <span className="font-medium">Print the showcase brand</span>
              <span className="block text-xs text-muted-foreground">Uses the brand, style and headline from the Showcase card. Turn off to keep the current photo&apos;s artwork.</span>
            </span>
          </label>
          <fieldset>
            <legend className="mb-1.5 text-xs font-medium text-muted-foreground">Use it as</legend>
            <div className="grid gap-2 sm:grid-cols-3" role="radiogroup">
              {USES.map((u) => (
                <button
                  key={u.value}
                  type="button"
                  role="radio"
                  aria-checked={use === u.value}
                  disabled={busy}
                  onClick={() => setUse(u.value)}
                  className={cn("rounded-lg border p-2 text-left text-xs", use === u.value ? "border-primary bg-primary/5" : "hover:bg-accent")}
                >
                  <div className="font-medium">{u.label}</div>
                  <div className="text-muted-foreground">{u.hint}</div>
                </button>
              ))}
            </div>
          </fieldset>
          {result && <img src={result} alt="Generated product photo" className="max-h-64 w-full rounded-lg border object-contain" />}
          {result && <p className="text-xs text-muted-foreground" role="status">Saved to the product.</p>}
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>{result ? "Done" : "Cancel"}</Button>
          <Button type="button" onClick={run} disabled={busy || !productId}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {busy ? "Generating…" : result ? "Generate another" : "Generate"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
