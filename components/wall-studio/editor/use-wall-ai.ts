"use client";

// The editor's AI tools (app/api/wall-studio/ai): find the wall (and its
// windows/doors), suggest designs for the room, and paint a custom pattern.
// Every answer is checked again here before it touches the scene.

import { useCallback, useEffect, useState } from "react";

import type { Editor } from "@/components/wall-studio/editor/use-wall-editor";
import { parseWallDetection, type OpeningKind } from "@/lib/wall-studio/ai";
import { estimateQuadAspect } from "@/lib/wall-studio/calibration";
import { pointInQuad } from "@/lib/wall-studio/editor-geometry";
import { MAX_CUTOUTS, wallDims, type DocAction } from "@/lib/wall-studio/walls";

export type AiStatus = "unknown" | "ready" | "off";
export type AiBusy = null | "find-wall" | "openings" | "suggest" | "pattern";
export type Suggestion = { id: string; slug: string; name: string; reason: string };

type Answer = { ok: true; data: Record<string, unknown> } | { ok: false; error: string; code?: string };

const round1 = (n: number) => Math.round(n * 10) / 10;

async function callAi(body: Record<string, unknown>): Promise<Answer> {
  try {
    const res = await fetch("/api/wall-studio/ai", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      const code = typeof data.code === "string" ? data.code : undefined;
      const fallback =
        res.status === 429
          ? "You've used the AI tools a lot just now. Please wait a little and try again."
          : res.status === 413
            ? "That photo is too large for the AI. Try a smaller one."
            : "The AI couldn't help this time. Please try again.";
      return { ok: false, error: typeof data.error === "string" ? data.error : fallback, code };
    }
    return { ok: true, data };
  } catch {
    return { ok: false, error: "Couldn't reach the AI. Check your connection and try again." };
  }
}

export function useWallAi(ed: Editor, enabled: boolean) {
  const [status, setStatus] = useState<AiStatus>("unknown");
  const [busy, setBusy] = useState<AiBusy>(null);
  const [error, setError] = useState<string | null>(null);
  const [room, setRoom] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [lastFind, setLastFind] = useState<{ kinds: OpeningKind[]; confidence: number | null } | null>(null);

  // Is AI switched on? Asked once, when the editor first opens.
  useEffect(() => {
    if (!enabled || status !== "unknown") return;
    let live = true;
    fetch("/api/wall-studio/ai")
      .then((r) => (r.ok ? r.json() : { configured: false }))
      .then((d: { configured?: boolean }) => live && setStatus(d.configured ? "ready" : "off"))
      .catch(() => live && setStatus("off"));
    return () => {
      live = false;
    };
  }, [enabled, status]);

  const fail = useCallback(
    (a: Extract<Answer, { ok: false }>) => {
      if (a.code === "not_configured") setStatus("off");
      setError(a.error);
      ed.notify(a.error, "error");
    },
    [ed],
  );

  const photo = useCallback(async () => {
    const p = await ed.aiPhoto();
    if (!p) {
      const msg = "Add a photo of your wall first (or wait for it to load).";
      setError(msg);
      ed.notify(msg, "error");
    }
    return p;
  }, [ed]);

  /** Find the wall's corners (and openings) and fit the selected wall to them. */
  const findWall = useCallback(
    async (opts: { openingsOnly?: boolean; withOpenings?: boolean } = {}) => {
      if (busy) return;
      setError(null);
      const p = await photo();
      if (!p) return;
      setBusy(opts.openingsOnly ? "openings" : "find-wall");
      try {
        const a = await callAi({ mode: "find-wall", photo: p });
        if (!a.ok) return fail(a);
        // Check the server's answer again before it reaches the scene.
        const d = a.data as { wall?: unknown; cutouts?: unknown; kinds?: unknown; confidence?: unknown };
        const kinds = Array.isArray(d.kinds) ? d.kinds : [];
        const reparsed = parseWallDetection({
          wall: d.wall,
          openings: (Array.isArray(d.cutouts) ? d.cutouts : []).map((c, i) => ({
            corners: c && typeof c === "object" ? (c as { pts?: unknown }).pts : null,
            kind: kinds[i],
          })),
          confidence: d.confidence,
        });
        if (!reparsed.ok) return fail({ ok: false, error: `${reparsed.error} Fit the corners by hand instead.` });
        const det = reparsed.value;
        const w = ed.wall;
        const actions: DocAction[] = [];

        if (opts.openingsOnly) {
          const inside = det.cutouts.filter((c) => {
            const cx = c.pts.reduce((s, q) => s + q.x, 0) / c.pts.length;
            const cy = c.pts.reduce((s, q) => s + q.y, 0) / c.pts.length;
            return pointInQuad({ x: cx, y: cy }, w.corners);
          });
          if (!inside.length) {
            ed.notify("The AI didn't find any windows or doors on this wall. Draw them in the Cutouts tool.");
            return;
          }
          const space = Math.max(0, MAX_CUTOUTS - w.cutouts.length);
          actions.push({ type: "setCutouts", id: w.id, cutouts: [...w.cutouts, ...inside.slice(0, space)] });
          ed.act(actions);
          ed.notify(`Added ${Math.min(inside.length, space)} cutout${inside.length === 1 ? "" : "s"}. Check them and drag to adjust.`, "success");
          return;
        }

        const hasRefs = ed.doc.refs.some((r) => r.wallId === w.id);
        if (hasRefs) {
          actions.push({ type: "fitWall", id: w.id, corners: det.wall }, { type: "calibrate", id: w.id });
        } else {
          // No measurement yet: keep the wall's height, take the width from the shape.
          const ratio = estimateQuadAspect(det.wall, ed.backdropAspect || 4 / 3);
          const h = wallDims(w).h;
          actions.push({ type: "fitWall", id: w.id, corners: det.wall, dims: { w: Math.max(0.5, round1(h * ratio)), h } });
        }
        if (opts.withOpenings !== false && det.cutouts.length) actions.push({ type: "setCutouts", id: w.id, cutouts: det.cutouts });
        ed.act(actions);
        setLastFind({ kinds: det.kinds, confidence: det.confidence });
        const n = det.cutouts.length;
        ed.notify(
          `Wall found${n ? ` with ${n} window${n === 1 ? "" : "s"}/door${n === 1 ? "" : "s"} cut out` : ""}. Check the corners, then measure it for an exact price.`,
          "success",
        );
      } finally {
        setBusy(null);
      }
    },
    [busy, ed, fail, photo],
  );

  const suggest = useCallback(
    async (note: string) => {
      if (busy) return;
      setError(null);
      const p = await photo();
      if (!p) return;
      setBusy("suggest");
      try {
        const a = await callAi({ mode: "suggest", photo: p, note });
        if (!a.ok) return fail(a);
        const list = Array.isArray(a.data.suggestions) ? (a.data.suggestions as Suggestion[]) : [];
        const known = list.filter((s) => s && typeof s.id === "string" && ed.productsById[s.id]);
        setRoom(typeof a.data.room === "string" ? a.data.room : null);
        setSuggestions(known);
        if (!known.length) ed.notify("The AI didn't pick any designs this time. Try again or add a note.");
      } finally {
        setBusy(null);
      }
    },
    [busy, ed, fail, photo],
  );

  const pattern = useCallback(
    async (prompt: string, useRoomColours: boolean) => {
      if (busy) return;
      setError(null);
      let p: string | null = null;
      if (useRoomColours) {
        p = await photo();
        if (!p) return;
      }
      setBusy("pattern");
      try {
        const a = await callAi({ mode: "pattern", prompt, use_room_colours: useRoomColours, photo: p });
        if (!a.ok) return fail(a);
        const src = typeof a.data.image === "string" && /^data:image\/(png|jpeg|webp);base64,/.test(a.data.image) ? a.data.image : null;
        if (!src) return fail({ ok: false, error: "The AI didn't return a picture. Please try again." });
        const name = prompt.length > 40 ? `${prompt.slice(0, 38).trim()}…` : prompt;
        const id = ed.addCustomDesign(src, name);
        ed.act({ type: "setDesign", id: ed.wall.id, designId: id });
        ed.notify("Your pattern is on the wall. Adjust its scale in the Adjust tool.", "success");
      } finally {
        setBusy(null);
      }
    },
    [busy, ed, fail, photo],
  );

  return { status, busy, error, room, suggestions, lastFind, findWall, suggest, pattern, clearError: () => setError(null) };
}

export type WallAi = ReturnType<typeof useWallAi>;
