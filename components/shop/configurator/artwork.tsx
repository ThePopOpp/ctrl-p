"use client";

import { useRef, useState } from "react";
import { Check, FileText, Loader2, LogIn, RefreshCw, Upload, X } from "lucide-react";

import type { CartArtworkRef } from "@/lib/cart/cart-context";
import { cn } from "@/lib/utils";

import { ARTWORK_ACCEPT, isAcceptedArtwork, isPreviewable, printGuides, type ArtworkSide } from "./options";

const inches = (n: number) => `${Number(n.toFixed(3))}″`;

/**
 * The print area at the product's aspect ratio with Bleed (black), Cut (red)
 * and Text Safe (blue) guides. An uploaded image is fitted inside the bleed.
 * Without a known size it draws a generic 4:3 area and says so.
 */
export function PrintPreview({
  size,
  imageUrl,
  fileName,
  label,
}: {
  size: { w: number; h: number } | null;
  imageUrl?: string | null;
  fileName?: string | null;
  label: string;
}) {
  const w = size?.w ?? 4;
  const h = size?.h ?? 3;
  const { bleed, safe } = printGuides(w, h);
  const W = w + 2 * bleed;
  const H = h + 2 * bleed;
  // Keep the guides visibly apart on very large pieces (labels give the real values).
  const minInset = Math.max(W, H) * 0.015;
  const b = Math.max(bleed, minInset);
  const s = Math.max(safe, minInset);
  const VW = w + 2 * b;
  const VH = h + 2 * b;
  const scale = Math.min(240 / VW, 280 / VH);

  return (
    <figure className="flex flex-col items-center gap-2">
      <div className="relative rounded-md bg-zinc-100 p-2 ring-1 dark:bg-zinc-800 ring-zinc-200 dark:ring-zinc-700">
        <svg width={Math.round(VW * scale)} height={Math.round(VH * scale)} viewBox={`0 0 ${VW} ${VH}`} role="img" aria-label={`${label} print area preview`} className="block">
          <rect x={0} y={0} width={VW} height={VH} fill="#ffffff" />
          {imageUrl ? <image href={imageUrl} x={0} y={0} width={VW} height={VH} preserveAspectRatio="xMidYMid meet" /> : null}
          {/* Bleed line (black, dashed) */}
          <rect x={0} y={0} width={VW} height={VH} fill="none" stroke="#18181b" strokeWidth={1.5} strokeDasharray="5 3" vectorEffect="non-scaling-stroke" />
          {/* Cut line (red) */}
          <rect x={b} y={b} width={w} height={h} fill="none" stroke="#dc2626" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
          {/* Text safe area (blue, dashed) */}
          <rect x={b + s} y={b + s} width={Math.max(0, w - 2 * s)} height={Math.max(0, h - 2 * s)} fill="none" stroke="#2563eb" strokeWidth={1.5} strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
        </svg>
        {!imageUrl && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center p-4 text-center">
            {fileName ? (
              <span className="flex max-w-full flex-col items-center gap-1 rounded-md bg-white/90 px-2 py-1.5 text-[11px] font-medium text-zinc-700 shadow-sm">
                <FileText className="h-5 w-5 text-zinc-500" />
                <span className="max-w-[180px] truncate">{fileName}</span>
                <span className="text-[10px] font-normal text-zinc-500">Preview not available for this file type</span>
              </span>
            ) : (
              <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">{label}</span>
            )}
          </div>
        )}
      </div>
      <figcaption className="w-full space-y-1.5 text-[11px] text-muted-foreground">
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
          <Legend swatch="border-blue-600 border-dashed" text="Text Safe Area" />
          <Legend swatch="border-red-600" text="Cut Line" />
          <Legend swatch="border-zinc-900 border-dashed dark:border-zinc-100" text="Bleed Line" />
        </div>
        <p className="text-center">
          {size
            ? <>Finished {inches(w)} × {inches(h)} · design at {inches(W)} × {inches(H)} with {inches(bleed)} bleed · keep text {inches(safe)} inside the cut</>
            : <>Size varies — set up your file with {inches(bleed)} bleed and keep text {inches(safe)} inside the cut.</>}
        </p>
      </figcaption>
    </figure>
  );
}

function Legend({ swatch, text }: { swatch: string; text: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={cn("inline-block h-0 w-4 border-t-2", swatch)} />
      {text}
    </span>
  );
}

export type SlotState =
  | { status: "idle" }
  | { status: "uploading"; fileName: string; previewUrl: string | null }
  | { status: "done"; ref: CartArtworkRef; previewUrl: string | null }
  | { status: "error"; fileName: string; previewUrl: string | null; error: string };

/** One upload slot (Front or Back) with its preview canvas. */
export function ArtworkSlot({
  side,
  state,
  size,
  signedIn,
  signInHref,
  onSignIn,
  onFile,
  onClear,
}: {
  side: ArtworkSide;
  state: SlotState;
  size: { w: number; h: number } | null;
  signedIn: boolean;
  signInHref: string;
  onSignIn?: () => void;
  onFile: (f: File) => void;
  onClear: () => void;
}) {
  const [drag, setDrag] = useState(false);
  const [rejected, setRejected] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const label = side === "front" ? "Front" : "Back";
  const previewUrl = state.status === "idle" ? null : state.previewUrl;
  const fileName = state.status === "idle" ? null : state.status === "done" ? state.ref.filename : state.fileName;

  function take(f: File | undefined) {
    if (!f) return;
    if (!isAcceptedArtwork(f.name)) { setRejected("Accepted files: PDF, AI, EPS, PNG, JPG, TIF."); return; }
    setRejected("");
    onFile(f);
  }

  return (
    <div className="rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wider">{label}</span>
        {state.status === "done" && (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400"><Check className="h-3.5 w-3.5" />Uploaded</span>
        )}
      </div>

      <div className="grid items-start gap-4 sm:grid-cols-[auto_1fr]">
        <PrintPreview size={size} imageUrl={previewUrl} fileName={fileName} label={label} />

        <div className="min-w-0 space-y-2">
          {!signedIn ? (
            <div className="rounded-lg border border-dashed border-zinc-300 p-4 text-center dark:border-zinc-700">
              <LogIn className="mx-auto mb-2 h-6 w-6 text-muted-foreground/60" />
              <p className="text-sm font-medium">Sign in to upload your file now</p>
              <p className="mt-1 text-xs text-muted-foreground">Uploads are saved to your account so we can attach them to your order. Your options are kept.</p>
              <a href={signInHref} onClick={onSignIn} className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-full border border-zinc-300 px-4 text-xs font-semibold hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800">
                <LogIn className="h-3.5 w-3.5" />Sign in
              </a>
              <p className="mt-2 text-[11px] text-muted-foreground">Or check “upload after purchase” below.</p>
            </div>
          ) : state.status === "idle" ? (
            <button
              type="button"
              onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => { e.preventDefault(); setDrag(false); take(e.dataTransfer.files[0]); }}
              onClick={() => inputRef.current?.click()}
              className={cn(
                "flex w-full flex-col items-center rounded-lg border-2 border-dashed p-5 text-center transition-colors",
                drag ? "border-zinc-900 bg-zinc-50 dark:border-zinc-100 dark:bg-zinc-900" : "border-zinc-300 hover:border-zinc-500 dark:border-zinc-700 dark:hover:border-zinc-500",
              )}
            >
              <Upload className="mb-2 h-6 w-6 text-muted-foreground/70" />
              <span className="text-sm font-medium">Drop your {label.toLowerCase()} file or <span className="underline underline-offset-2">browse</span></span>
              <span className="mt-1 text-[11px] text-muted-foreground">PDF, AI, PNG, JPG, TIF, EPS · up to 250 MB</span>
            </button>
          ) : (
            <div className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
              <div className="flex items-center gap-2">
                {state.status === "uploading" ? <Loader2 className="h-4 w-4 shrink-0 animate-spin text-muted-foreground" />
                  : state.status === "done" ? <Check className="h-4 w-4 shrink-0 text-emerald-600" />
                  : <X className="h-4 w-4 shrink-0 text-destructive" />}
                <span className="min-w-0 flex-1 truncate text-sm font-medium" title={fileName ?? ""}>{fileName}</span>
              </div>
              {state.status === "uploading" && <p className="mt-1 text-xs text-muted-foreground">Uploading… large files can take a minute.</p>}
              {state.status === "error" && <p role="alert" className="mt-1 text-xs text-destructive">{state.error}</p>}
              {state.status !== "uploading" && (
                <div className="mt-2 flex gap-3 text-xs">
                  <button type="button" onClick={() => inputRef.current?.click()} className="inline-flex items-center gap-1 font-medium underline-offset-2 hover:underline">
                    <RefreshCw className="h-3 w-3" />Replace
                  </button>
                  <button type="button" onClick={onClear} className="font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">Remove</button>
                </div>
              )}
            </div>
          )}
          {rejected && <p role="alert" className="text-xs text-destructive">{rejected}</p>}
          {signedIn && previewUrl === null && fileName && !isPreviewable({ name: fileName }) && state.status === "done" && (
            <p className="text-[11px] text-muted-foreground">We&apos;ll check this file and send a proof before printing.</p>
          )}
          <input ref={inputRef} type="file" className="hidden" accept={ARTWORK_ACCEPT} onChange={(e) => { take(e.target.files?.[0]); e.target.value = ""; }} />
        </div>
      </div>
    </div>
  );
}
