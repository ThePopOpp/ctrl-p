"use client";

import { useState } from "react";
import { Copy, ExternalLink, FolderOpen, Loader2, RotateCcw, Save, ScanSearch, Sparkles, Trash2, Wand2 } from "lucide-react";

import { ShareLookButton } from "@/components/wall-studio/ShareLookButton";
import { btn, btnPrimary, Hint, inputCls, Section, Toggle } from "@/components/wall-studio/editor/ui";
import type { WallAi } from "@/components/wall-studio/editor/use-wall-ai";
import type { Editor } from "@/components/wall-studio/editor/use-wall-editor";
import { cn } from "@/lib/utils";
import { tileSrc } from "@/lib/wall-studio/tiles";

function Spinner() {
  return <Loader2 className="h-4 w-4 animate-spin" aria-hidden />;
}

export function AiPanel({ ed, ai }: { ed: Editor; ai: WallAi }) {
  const [note, setNote] = useState("");
  const [prompt, setPrompt] = useState("");
  const [useRoom, setUseRoom] = useState(true);
  const off = ai.status === "off";
  const busy = ai.busy !== null;

  return (
    <>
      {off && (
        <div role="status" className="mx-4 mt-3.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-[12.5px] leading-relaxed text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/30 dark:text-amber-200">
          The AI helpers aren&apos;t switched on right now. Everything else works: fit the corners by hand, measure with a door or outlet, and browse the designs.
        </div>
      )}
      {ai.error && !off && (
        <div role="alert" className="mx-4 mt-3.5 flex items-start justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12.5px] text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          <span>{ai.error}</span>
          <button type="button" onClick={ai.clearError} className="shrink-0 text-[11px] underline">
            Dismiss
          </button>
        </div>
      )}

      <Section title="Find my wall">
        <Hint className="mb-2.5">The AI looks at your photo, fits the corners of the main wall and cuts out its windows and doors. You can always fine-tune by hand.</Hint>
        <button type="button" className={cn(btnPrimary, "w-full")} disabled={off || busy} onClick={() => void ai.findWall()}>
          {ai.busy === "find-wall" ? <Spinner /> : <ScanSearch className="h-4 w-4" aria-hidden />}
          {ai.busy === "find-wall" ? "Looking at your photo…" : `Fit ${ed.wall.name} automatically`}
        </button>
        <button type="button" className={cn(btn, "mt-2 w-full")} disabled={off || busy} onClick={() => void ai.findWall({ openingsOnly: true })}>
          {ai.busy === "openings" ? <Spinner /> : <Sparkles className="h-4 w-4" aria-hidden />}
          Only find windows &amp; doors
        </button>
        {ai.lastFind?.confidence != null && (
          <Hint className="mt-2">AI confidence: {Math.round(ai.lastFind.confidence * 100)}%. {ai.lastFind.confidence < 0.6 ? "Worth checking the corners." : ""}</Hint>
        )}
      </Section>

      <Section title="Suggest designs">
        <label htmlFor="ws-ai-note" className="mb-1 block text-[11px] font-medium text-zinc-500">
          Anything to go for? (optional)
        </label>
        <input
          id="ws-ai-note"
          value={note}
          maxLength={200}
          onChange={(e) => setNote(e.target.value)}
          placeholder="e.g. calm, for a nursery"
          className={cn(inputCls, "mb-2")}
        />
        <button type="button" className={cn(btn, "w-full")} disabled={off || busy} onClick={() => void ai.suggest(note)}>
          {ai.busy === "suggest" ? <Spinner /> : <Wand2 className="h-4 w-4 text-violet-600" aria-hidden />}
          {ai.busy === "suggest" ? "Thinking about your room…" : "Suggest designs for this room"}
        </button>
        {ai.room && <p className="mt-3 text-[12px] italic leading-relaxed text-zinc-600 dark:text-zinc-300">{ai.room}</p>}
        {ai.suggestions.length > 0 && (
          <ul className="mt-2 flex flex-col gap-2">
            {ai.suggestions.map((s) => {
              const p = ed.productsById[s.id];
              const on = ed.wall.designId === s.id;
              return (
                <li key={s.id} className="flex gap-2.5 rounded-lg border border-zinc-200 p-2 dark:border-zinc-700">
                  {/* eslint-disable-next-line @next/next/no-img-element -- small catalog tile */}
                  <img src={tileSrc(p)} alt="" className="h-14 w-14 shrink-0 rounded-md bg-zinc-100 object-cover dark:bg-zinc-800" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12.5px] font-semibold text-zinc-900 dark:text-zinc-100">{s.name}</p>
                    <p className="text-[11.5px] leading-snug text-zinc-600 dark:text-zinc-400">{s.reason}</p>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => ed.act({ type: "setDesign", id: ed.wall.id, designId: s.id })}
                      className="mt-1 text-[11.5px] font-semibold underline underline-offset-2"
                      style={{ color: "var(--ws-accent)" }}
                    >
                      {on ? "On the wall" : "Try it"}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      <Section title="Create a pattern">
        <label htmlFor="ws-ai-prompt" className="mb-1 block text-[11px] font-medium text-zinc-500">
          Describe it
        </label>
        <textarea
          id="ws-ai-prompt"
          value={prompt}
          maxLength={300}
          rows={3}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="e.g. soft sage botanical leaves on cream"
          className={cn(inputCls, "mb-1 resize-none")}
        />
        <Toggle label="Use my room's colours" hint="Sends your photo with the request" checked={useRoom} onChange={setUseRoom} />
        <button
          type="button"
          className={cn(btnPrimary, "mt-2 w-full")}
          disabled={off || busy || prompt.trim().length < 3}
          onClick={() => void ai.pattern(prompt.trim(), useRoom)}
        >
          {ai.busy === "pattern" ? <Spinner /> : <Sparkles className="h-4 w-4" aria-hidden />}
          {ai.busy === "pattern" ? "Painting your pattern… (up to a minute)" : "Create pattern"}
        </button>
        <Hint className="mt-2">
          Limited to a few patterns an hour. Patterns are a preview for this visit only; save the look and contact us to have one printed.
        </Hint>
      </Section>

      <Section title="Privacy">
        <Hint>
          Your photo is sent to our AI provider (Google Gemini) only when you press one of the buttons above, and isn&apos;t stored by us unless you save a look.
        </Hint>
      </Section>
    </>
  );
}

export function SavedPanel({ ed }: { ed: Editor }) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const saving = ed.saveState === "saving";

  async function copy(id: string, url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((c) => (c === id ? null : c)), 1800);
    } catch {
      window.prompt("Copy this link", url);
    }
  }

  return (
    <>
      <Section title="Save this look">
        <Hint className="mb-2.5">
          Saving makes a link with a picture of your walls, their designs and sizes. Anyone with the link can see it
          {ed.scene.kind === "photo" ? ", including your photo" : ""}.
        </Hint>
        <button type="button" className={cn(btnPrimary, "w-full")} disabled={saving} onClick={() => void ed.saveLook()}>
          {saving ? <Spinner /> : <Save className="h-4 w-4" aria-hidden />}
          {saving ? "Saving…" : ed.saveState === "saved" ? "Saved" : "Save look"}
        </button>
        {ed.lastSaved && (
          <div className="mt-3 rounded-lg border border-zinc-200 p-2.5 dark:border-zinc-700">
            <label htmlFor="ws-share-url" className="mb-1 block text-[11px] font-medium text-zinc-500">
              Share link
            </label>
            <input id="ws-share-url" readOnly value={ed.lastSaved.url} onFocus={(e) => e.currentTarget.select()} className={cn(inputCls, "mb-2 text-[12px]")} />
            <div className="flex flex-wrap gap-2">
              <ShareLookButton url={ed.lastSaved.url} title="My Wall Studio look" />
              <a href={ed.lastSaved.url} target="_blank" rel="noopener" className={btn}>
                <ExternalLink className="h-4 w-4" aria-hidden />
                Open
              </a>
            </div>
          </div>
        )}
        <Hint className="mt-2">Your work is also kept in this browser automatically, so closing the editor won&apos;t lose it.</Hint>
      </Section>

      <Section title="Your saved looks">
        {ed.savedLooks.length === 0 ? (
          <Hint>Looks you save on this device appear here.</Hint>
        ) : (
          <ul className="flex flex-col gap-2">
            {ed.savedLooks.map((l) => (
              <li key={l.id} className="flex gap-2.5 rounded-lg border border-zinc-200 p-2 dark:border-zinc-700">
                {l.snapshot ? (
                  // eslint-disable-next-line @next/next/no-img-element -- saved snapshot
                  <img src={l.snapshot} alt="" className="h-14 w-20 shrink-0 rounded-md bg-zinc-100 object-cover dark:bg-zinc-800" />
                ) : (
                  <div className="h-14 w-20 shrink-0 rounded-md bg-zinc-100 dark:bg-zinc-800" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12.5px] font-semibold text-zinc-900 dark:text-zinc-100">{l.name}</p>
                  <p className="text-[11px] text-zinc-500">
                    {new Date(l.createdAt).toLocaleDateString()} · {l.walls} wall{l.walls === 1 ? "" : "s"}
                  </p>
                  <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11.5px] font-medium">
                    <button type="button" className="inline-flex items-center gap-1 underline underline-offset-2" onClick={() => void ed.loadLook(l.id)}>
                      <FolderOpen className="h-3 w-3" aria-hidden />
                      Open
                    </button>
                    <button type="button" className="inline-flex items-center gap-1 underline underline-offset-2" onClick={() => void copy(l.id, l.url)}>
                      <Copy className="h-3 w-3" aria-hidden />
                      <span aria-live="polite">{copiedId === l.id ? "Copied" : "Copy link"}</span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove ${l.name} from this list`}
                      className="inline-flex items-center gap-1 text-zinc-500 hover:text-red-600"
                      onClick={() => ed.forgetLook(l.id)}
                    >
                      <Trash2 className="h-3 w-3" aria-hidden />
                      Remove
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
        {ed.savedLooks.length > 0 && <Hint className="mt-2">Removing a look from this list doesn&apos;t delete its link.</Hint>}
      </Section>

      <Section title="Start over">
        <button
          type="button"
          className={cn(btn, "w-full")}
          onClick={() => {
            if (window.confirm("Start over? This clears your walls and measurements (saved looks are kept).")) ed.startOver();
          }}
        >
          <RotateCcw className="h-4 w-4" aria-hidden />
          Start over
        </button>
      </Section>
    </>
  );
}
