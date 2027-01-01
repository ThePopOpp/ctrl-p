"use client";

// State for the full-screen Wall Studio editor: the undoable scene document
// (lib/wall-studio/walls), the photo behind it, the live camera, zoom, compare,
// lighting shade maps, export, save/share, autosave and saved-look loading.
// Panels, the canvas and the top bar all read and drive this one object.

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";

import { drawScaled, canvasToBlob, loadImage, loadImageFromBlob, preparePhoto } from "@/components/wall-studio/editor/image-utils";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import { estimateQuadAspect } from "@/lib/wall-studio/calibration";
import { quadOutline } from "@/lib/wall-studio/editor-geometry";
import { checkpoint, commit, createHistory, redo, replace, reset, settle, undo, type History } from "@/lib/wall-studio/history";
import { averageLuminance, buildShadeMap, matchBrightness } from "@/lib/wall-studio/lighting";
import { docToEnvelope, envelopeToDoc, sanitizeLookEnvelope } from "@/lib/wall-studio/look-state";
import { addRecentPhoto, deleteRecentPhoto, getRecentPhoto, listRecentPhotos, type RecentPhotoMeta } from "@/lib/wall-studio/recent-photos";
import { roomWallCorners, WALL_ROOMS, type WallRoom } from "@/lib/wall-studio/rooms";
import { composeSceneSnapshot, loadExportImage, type SceneWallLayer } from "@/lib/wall-studio/snapshot";
import { SURFACE_W } from "@/lib/wall-studio/constants";
import { colorMatchSvg, isColorMatchSlug, paintedName } from "@/lib/wall-studio/color-match";
import { drawnTilePx, tileDataUri, tileInches, tileSrc } from "@/lib/wall-studio/tiles";
import type { Corner, InstallFactors, PricingRules, WsProduct } from "@/lib/wall-studio/types";
import {
  activeWall,
  createDoc,
  docReducer,
  makeWall,
  quoteDoc,
  coveredCorners,
  coveredDims,
  wallDims,
  type DocAction,
  type EditorDoc,
  type Wall,
} from "@/lib/wall-studio/walls";

export type ToolId = "scenes" | "photos" | "designs" | "adjust" | "measure" | "cutouts" | "ai" | "saved";
export type CanvasMode = "edit" | "calibrate" | "tape" | "cut-poly" | "cut-rect";

/** A design as the canvas draws it: a catalog product or a custom AI pattern. */
export type Design = {
  id: string;
  name: string;
  src: string;
  repeat: boolean;
  blend: "multiply" | "normal";
  accent: string;
  product: WsProduct | null;
  /** Real width of one tile in inches (lib/wall-studio/tiles tileInches), or null. */
  tileInches: number | null;
  /** A color-match design: the shopper can paint it any colour. */
  colorMatch: boolean;
  /** The custom colour in use (#rrggbb), or null for the design's own. */
  paint: string | null;
};

export type CustomDesign = { id: string; name: string; src: string };
export type SavedLookRef = { id: string; url: string; snapshot: string | null; name: string; createdAt: number; walls: number };
export type Toast = { id: number; text: string; tone: "info" | "success" | "error" };
export type View = { scale: number; x: number; y: number };

const DRAFT_KEY = "ctrlp-wall-studio-draft-v2";
const LOOKS_KEY = "ctrlp-wall-studio-looks";
const MAX_SAVED_LOOKS = 30;
const DEFAULT_PHOTO_CORNERS: Corner[] = [
  { x: 0.2, y: 0.18 },
  { x: 0.8, y: 0.18 },
  { x: 0.2, y: 0.82 },
  { x: 0.8, y: 0.82 },
];
export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 6;

// ─── History reducer ─────────────────────────────────────────────────────────

type HistAction =
  | { t: "act"; actions: DocAction[]; live?: boolean }
  | { t: "begin" }
  | { t: "end" }
  | { t: "undo" }
  | { t: "redo" }
  | { t: "reset"; doc: EditorDoc };

const sameDoc = (a: EditorDoc, b: EditorDoc) => a === b || JSON.stringify(a) === JSON.stringify(b);

function histReducer(h: History<EditorDoc>, a: HistAction): History<EditorDoc> {
  switch (a.t) {
    case "act": {
      const next = a.actions.reduce(docReducer, h.present);
      return a.live ? replace(h, next) : commit(h, next);
    }
    case "begin":
      return checkpoint(h);
    case "end":
      return settle(h, sameDoc);
    case "undo":
      return undo(h);
    case "redo":
      return redo(h);
    case "reset":
      return reset(a.doc);
  }
}

export function roomDoc(room: WallRoom, designId: string | null): EditorDoc {
  return createDoc({ kind: "room", roomId: room.id }, makeWall({ corners: roomWallCorners(room), dims: room.feet, designId }));
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** A first wall on a new photo: a centred quad, about 8 ft tall, proportioned like the photo. */
function photoWall(aspect: number, designId: string | null): Wall {
  const ratio = estimateQuadAspect(DEFAULT_PHOTO_CORNERS, aspect);
  return makeWall({ corners: DEFAULT_PHOTO_CORNERS, dims: { w: round1(8 * ratio), h: 8 }, designId });
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

async function authHeaders(): Promise<Record<string, string>> {
  try {
    const db = getSupabaseBrowserClient();
    const token = db ? (await db.auth.getSession()).data.session?.access_token : null;
    return token ? { authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

// ─── The hook ────────────────────────────────────────────────────────────────

export function useWallEditor(opts: {
  products: WsProduct[];
  productsById: Record<string, WsProduct>;
  rules: PricingRules;
  factors: InstallFactors;
  initialProduct: WsProduct | null;
}) {
  const { products, productsById, rules, factors, initialProduct } = opts;

  const [hist, dispatchHist] = useReducer(histReducer, undefined, () =>
    createHistory(roomDoc(WALL_ROOMS[0], initialProduct?.id ?? products[0]?.id ?? null)),
  );
  const doc = hist.present;
  const wall = activeWall(doc);

  const act = useCallback((a: DocAction | DocAction[]) => dispatchHist({ t: "act", actions: Array.isArray(a) ? a : [a] }), []);
  const actLive = useCallback((a: DocAction | DocAction[]) => dispatchHist({ t: "act", actions: Array.isArray(a) ? a : [a], live: true }), []);
  const beginGesture = useCallback(() => dispatchHist({ t: "begin" }), []);
  const endGesture = useCallback(() => dispatchHist({ t: "end" }), []);
  const resetDoc = useCallback((d: EditorDoc) => dispatchHist({ t: "reset", doc: d }), []);

  // ── UI state ──
  const [tool, setTool] = useState<ToolId>("designs");
  const [mode, setModeState] = useState<CanvasMode>("edit");
  const [view, setView] = useState<View>({ scale: 1, x: 0, y: 0 });
  const [stageSize, setStageSize] = useState({ w: 0, h: 0 });
  const [compare, setCompare] = useState({ on: false, pos: 0.5 });
  const [snapOn, setSnapOn] = useState(true);
  /** The known length the next calibration line stands for. */
  const [refSpec, setRefSpec] = useState<{ preset: string; inches: number | null }>({ preset: "door-height", inches: 80 });
  const [toast, setToast] = useState<Toast | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const notify = useCallback((text: string, tone: Toast["tone"] = "info") => {
    window.clearTimeout(toastTimer.current);
    setToast({ id: Date.now(), text, tone });
    toastTimer.current = window.setTimeout(() => setToast(null), tone === "error" ? 6500 : 4000);
  }, []);

  const setMode = useCallback((m: CanvasMode) => setModeState(m), []);

  // ── Designs ──
  const [customDesigns, setCustomDesigns] = useState<CustomDesign[]>([]);
  const paintedTiles = useRef(new Map<string, string>());
  const designOf = useCallback(
    (w: Wall | undefined | null): Design | null => {
      if (!w?.designId) return null;
      if (w.designId.startsWith("ai:")) {
        const c = customDesigns.find((d) => d.id === w.designId);
        return c ? { id: c.id, name: c.name, src: c.src, repeat: true, blend: "multiply", accent: "#6d28d9", product: null, tileInches: null, colorMatch: false, paint: null } : null;
      }
      const p = productsById[w.designId];
      if (!p) return null;
      const colorMatch = isColorMatchSlug(p.slug);
      const base: Design = { id: p.id, name: p.name, src: tileSrc(p), repeat: p.repeat_pattern, blend: p.blend_mode, accent: p.accent_hex, product: p, tileInches: tileInches(p.tile_svg), colorMatch, paint: null };
      if (!colorMatch || !w.paint) return base;
      // Redrawn in the shopper's colour (cached: designOf runs every render).
      let src = paintedTiles.current.get(w.paint);
      if (!src) {
        src = tileDataUri(colorMatchSvg(w.paint));
        paintedTiles.current.set(w.paint, src);
      }
      return { ...base, name: paintedName(p.name, w.paint), src, accent: w.paint, paint: w.paint, tileInches: 24 };
    },
    [customDesigns, productsById],
  );
  const addCustomDesign = useCallback(
    (src: string, name: string) => {
      const id = `ai:${Date.now().toString(36)}`;
      setCustomDesigns((prev) => [{ id, name, src }, ...prev].slice(0, 12));
      return id;
    },
    [],
  );

  // Mural proportions, per design image.
  const [imageAspects, setImageAspects] = useState<Record<string, number>>({});
  useEffect(() => {
    const srcs = doc.walls.map((w) => designOf(w)).filter((d): d is Design => !!d && !d.repeat).map((d) => d.src);
    for (const src of srcs) {
      if (imageAspects[src]) continue;
      loadImage(src)
        .then((img) => img.naturalHeight && setImageAspects((prev) => ({ ...prev, [src]: img.naturalWidth / img.naturalHeight })))
        .catch(() => undefined);
    }
  }, [doc.walls, designOf, imageAspects]);

  // ── Backdrop ──
  const imgRef = useRef<HTMLImageElement>(null);
  const shadowRef = useRef<HTMLImageElement>(null);
  const topRef = useRef<HTMLImageElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const memPhotos = useRef(new Map<string, Blob>());
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});
  const [loadedAspect, setLoadedAspect] = useState<number | null>(null);

  const scene = doc.scene;
  const room = scene.kind === "room" ? WALL_ROOMS.find((r) => r.id === scene.roomId) ?? WALL_ROOMS[0] : null;
  const imageSrc = scene.kind === "photo" ? photoUrls[scene.photoId] ?? null : scene.kind === "remote" ? scene.url : null;
  const backdropKey = scene.kind === "room" ? `room:${scene.roomId}` : scene.kind === "photo" ? `photo:${scene.photoId}` : `remote:${scene.url}`;

  // Resolve an own-photo scene to an object URL (from IndexedDB).
  useEffect(() => {
    if (scene.kind !== "photo" || photoUrls[scene.photoId]) return;
    let live = true;
    const id = scene.photoId;
    (async () => {
      const blob = memPhotos.current.get(id) ?? (await getRecentPhoto(id));
      if (!live) return;
      if (!blob) {
        notify("That photo isn't on this device any more, so here's a sample room instead.", "error");
        resetDoc(roomDoc(WALL_ROOMS[0], activeWall(doc).designId));
        return;
      }
      memPhotos.current.set(id, blob);
      setPhotoUrls((prev) => ({ ...prev, [id]: URL.createObjectURL(blob) }));
    })();
    return () => {
      live = false;
    };
  }, [scene, photoUrls, notify, resetDoc, doc]);

  useEffect(() => setLoadedAspect(null), [backdropKey]);

  // ── Camera ──
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraOn, setCameraOn] = useState(false);
  const [videoAspect, setVideoAspect] = useState(4 / 3);
  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraOn(false);
  }, []);
  useEffect(() => () => streamRef.current?.getTracks().forEach((t) => t.stop()), []);
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !cameraOn || !streamRef.current) return;
    v.srcObject = streamRef.current;
    const onMeta = () => v.videoWidth && v.videoHeight && setVideoAspect(v.videoWidth / v.videoHeight);
    v.addEventListener("loadedmetadata", onMeta);
    v.play().catch(() => undefined);
    return () => v.removeEventListener("loadedmetadata", onMeta);
  }, [cameraOn]);

  const startCamera = useCallback(async () => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      notify("The live camera needs a secure (HTTPS) connection. Take or upload a photo instead.", "error");
      return;
    }
    try {
      let s: MediaStream;
      try {
        s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1920 } } });
      } catch {
        s = await navigator.mediaDevices.getUserMedia({ video: true });
      }
      streamRef.current = s;
      setCameraOn(true);
      setCompare((c) => ({ ...c, on: false }));
      notify("Live camera: point it at your wall, then press Capture.");
    } catch (err) {
      const name = (err as { name?: string })?.name;
      notify(
        name === "NotAllowedError"
          ? "Camera access was blocked. Allow it in your browser, or upload a photo."
          : name === "NotFoundError"
            ? "No camera was found on this device. Upload a photo instead."
            : "The camera isn't available. Upload a photo of your wall instead.",
        "error",
      );
    }
  }, [notify]);

  // ── Recent photos ──
  const [recent, setRecent] = useState<RecentPhotoMeta[]>([]);
  const refreshRecent = useCallback(() => {
    listRecentPhotos().then(setRecent).catch(() => setRecent([]));
  }, []);
  useEffect(refreshRecent, [refreshRecent]);

  const currentDesignId = wall?.designId ?? initialProduct?.id ?? null;

  const addPhotoBlob = useCallback(
    async (file: Blob) => {
      let img: HTMLImageElement;
      try {
        img = await loadImageFromBlob(file);
      } catch {
        notify("We couldn't read that photo. Try a JPEG or PNG (iPhone: Settings › Camera › Formats › Most Compatible).", "error");
        return;
      }
      const prepared = await preparePhoto(img);
      if (!prepared) {
        notify("We couldn't read that photo. Try another one.", "error");
        return;
      }
      const meta = await addRecentPhoto(prepared.blob, { width: prepared.width, height: prepared.height, thumb: prepared.thumb });
      const id = meta?.id ?? `mem${Date.now().toString(36)}`;
      memPhotos.current.set(id, prepared.blob);
      setPhotoUrls((prev) => ({ ...prev, [id]: URL.createObjectURL(prepared.blob) }));
      const aspect = prepared.width / prepared.height;
      stopCamera();
      act({ type: "setScene", scene: { kind: "photo", photoId: id, aspect }, walls: [photoWall(aspect, currentDesignId)] });
      setView({ scale: 1, x: 0, y: 0 });
      refreshRecent();
      notify(meta ? "Photo added (kept only in this browser). Drag the corners to your wall, or let AI find it." : "Photo added. Drag the corners to your wall, or let AI find it.", "success");
    },
    [act, currentDesignId, notify, refreshRecent, stopCamera],
  );

  const capturePhoto = useCallback(async () => {
    const v = videoRef.current;
    if (!v || !cameraOn || !v.videoWidth) return;
    const c = drawScaled([v], 2400);
    const blob = c ? await canvasToBlob(c, "image/jpeg", 0.9) : null;
    if (blob) await addPhotoBlob(blob);
  }, [cameraOn, addPhotoBlob]);

  const openRecentPhoto = useCallback(
    (meta: RecentPhotoMeta) => {
      stopCamera();
      const aspect = meta.width / meta.height;
      act({ type: "setScene", scene: { kind: "photo", photoId: meta.id, aspect }, walls: [photoWall(aspect, currentDesignId)] });
      setView({ scale: 1, x: 0, y: 0 });
    },
    [act, currentDesignId, stopCamera],
  );

  const removeRecentPhoto = useCallback(
    async (id: string) => {
      await deleteRecentPhoto(id);
      refreshRecent();
    },
    [refreshRecent],
  );

  const showRoom = useCallback(
    (id: string) => {
      const r = WALL_ROOMS.find((x) => x.id === id);
      if (!r) return;
      stopCamera();
      act({ type: "setScene", scene: { kind: "room", roomId: r.id }, walls: [makeWall({ corners: roomWallCorners(r), dims: r.feet, designId: currentDesignId })] });
      setView({ scale: 1, x: 0, y: 0 });
    },
    [act, currentDesignId, stopCamera],
  );

  const backdropAspect = cameraOn
    ? videoAspect
    : room
      ? 16 / 9
      : (scene.kind !== "room" ? scene.aspect : undefined) ?? loadedAspect ?? 4 / 3;

  // ── Zoom ──
  const zoomTo = useCallback(
    (scale: number, anchor?: { x: number; y: number }) => {
      setView((v) => {
        const s = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, scale));
        if (Math.abs(s - 1) < 0.02 && !anchor) return { scale: 1, x: 0, y: 0 };
        const c = anchor ?? { x: stageSize.w / 2, y: stageSize.h / 2 };
        const qx = (c.x - v.x) / v.scale;
        const qy = (c.y - v.y) / v.scale;
        return { scale: s, x: c.x - s * qx, y: c.y - s * qy };
      });
    },
    [stageSize],
  );
  const zoomBy = useCallback((f: number, anchor?: { x: number; y: number }) => zoomTo(view.scale * f, anchor), [view.scale, zoomTo]);
  const fitView = useCallback(() => setView({ scale: 1, x: 0, y: 0 }), []);

  // ── Lighting shade maps ──
  const shadeMaps = useRef(new Map<string, { key: string; canvas: HTMLCanvasElement; url: string; avg: number }>());
  const [shadeVersion, setShadeVersion] = useState(0);

  const sampleWall = useCallback(
    (w: Wall): { avg: number; canvas: HTMLCanvasElement; url: string } | null => {
      const img = imgRef.current;
      if (!img || cameraOn || !img.complete || !img.naturalWidth) return null;
      try {
        const c = drawScaled([img], 640);
        const ctx = c?.getContext("2d");
        if (!c || !ctx) return null;
        const data = ctx.getImageData(0, 0, c.width, c.height);
        const avg = averageLuminance(data.data, c.width, c.height, quadOutline(w.corners));
        if (avg == null) return null;
        const out = document.createElement("canvas");
        out.width = c.width;
        out.height = c.height;
        out.getContext("2d")?.putImageData(new ImageData(buildShadeMap(data.data, c.width, c.height, avg), c.width, c.height), 0, 0);
        return { avg, canvas: out, url: out.toDataURL("image/jpeg", 0.9) };
      } catch {
        return null;
      }
    },
    [cameraOn],
  );

  useEffect(() => {
    const t = window.setTimeout(() => {
      let changed = false;
      for (const w of doc.walls) {
        if (w.adjust.lighting <= 0) continue;
        const key = `${backdropKey}|${JSON.stringify(w.corners)}|${loadedAspect}`;
        if (shadeMaps.current.get(w.id)?.key === key) continue;
        const s = sampleWall(w);
        if (s) {
          shadeMaps.current.set(w.id, { key, ...s });
          changed = true;
        }
      }
      if (changed) setShadeVersion((v) => v + 1);
    }, 180);
    return () => window.clearTimeout(t);
  }, [doc.walls, backdropKey, loadedAspect, sampleWall]);

  const shadeUrl = useCallback((wallId: string) => shadeMaps.current.get(wallId)?.url ?? null, []);

  const matchLighting = useCallback(
    (w: Wall) => {
      const s = sampleWall(w);
      if (!s) {
        notify("Room lighting can be matched on a photo, not on the live camera.", "error");
        return;
      }
      shadeMaps.current.set(w.id, { key: `${backdropKey}|${JSON.stringify(w.corners)}|${loadedAspect}`, ...s });
      setShadeVersion((v) => v + 1);
      act({ type: "setAdjust", id: w.id, patch: { lighting: 0.7, brightness: matchBrightness(s.avg) } });
      notify("Matched to the room's light. Fine-tune it with the Lighting slider.", "success");
    },
    [act, backdropKey, loadedAspect, notify, sampleWall],
  );

  // ── Export ──
  const exportPng = useCallback(
    async (maxSide = 2400): Promise<Blob | null> => {
      const backdrop = cameraOn ? videoRef.current : imgRef.current;
      if (!backdrop) return null;
      const layers: SceneWallLayer[] = [];
      for (const w of doc.walls) {
        const d = designOf(w);
        if (!d) continue;
        let image: HTMLImageElement;
        try {
          image = await loadExportImage(d.src);
        } catch {
          continue;
        }
        const dims = coveredDims(w);
        layers.push({
          image,
          repeat: d.repeat,
          blend: d.blend,
          corners: coveredCorners(w),
          cutouts: w.cutouts,
          adjust: { ...w.adjust, scale: drawnTilePx(w.adjust.scale, d.tileInches, dims.w, SURFACE_W) },
          wallAspect: dims.h > 0 ? dims.w / dims.h : 1,
          shade: cameraOn ? null : shadeMaps.current.get(w.id)?.canvas ?? null,
        });
      }
      const overlays =
        room && !cameraOn && shadowRef.current && topRef.current
          ? [
              { img: shadowRef.current, blend: room.shadow === "multiply" ? ("multiply" as const) : ("source-over" as const) },
              { img: topRef.current, blend: "source-over" as const },
            ]
          : [];
      try {
        return await composeSceneSnapshot({ backdrop, walls: layers, overlays, maxSide });
      } catch {
        return null;
      }
    },
    [cameraOn, doc.walls, designOf, room],
  );

  const download = useCallback(async () => {
    const blob = await exportPng(2400);
    if (!blob) {
      notify("Couldn't make the picture. Try again.", "error");
      return;
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    const first = designOf(doc.walls[0]);
    a.download = `wall-studio-${first?.product?.slug ?? "preview"}.png`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    notify("Preview downloaded.", "success");
  }, [designOf, doc.walls, exportPng, notify]);

  /** A small JPEG of what's behind the walls, for the AI tools. */
  const aiPhoto = useCallback(async (): Promise<string | null> => {
    const layers: (HTMLImageElement | HTMLVideoElement)[] = [];
    if (cameraOn && videoRef.current) layers.push(videoRef.current);
    else if (imgRef.current?.naturalWidth) {
      layers.push(imgRef.current);
      if (room && topRef.current?.naturalWidth) layers.push(topRef.current);
    }
    try {
      const c = drawScaled(layers, 1280);
      return c ? c.toDataURL("image/jpeg", 0.85) : null;
    } catch {
      return null;
    }
  }, [cameraOn, room]);

  // ── Saved looks ──
  const [savedLooks, setSavedLooks] = useState<SavedLookRef[]>([]);
  useEffect(() => setSavedLooks(readJson<SavedLookRef[]>(LOOKS_KEY, [])), []);
  const rememberLook = useCallback((ref: SavedLookRef) => {
    setSavedLooks((prev) => {
      const next = [ref, ...prev.filter((l) => l.id !== ref.id)].slice(0, MAX_SAVED_LOOKS);
      try {
        localStorage.setItem(LOOKS_KEY, JSON.stringify(next));
      } catch {
        /* storage full */
      }
      return next;
    });
  }, []);
  const forgetLook = useCallback((id: string) => {
    setSavedLooks((prev) => {
      const next = prev.filter((l) => l.id !== id);
      try {
        localStorage.setItem(LOOKS_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [lastSaved, setLastSaved] = useState<SavedLookRef | null>(null);

  const saveLook = useCallback(async (): Promise<SavedLookRef | null> => {
    if (saveState === "saving") return null;
    setSaveState("saving");
    try {
      let png = await exportPng(1600);
      if (png && png.size > 7.5 * 1024 * 1024) png = await exportPng(1100);
      if (!png) throw new Error("Couldn't make the picture.");
      const env = docToEnvelope(doc, rules);
      const first = doc.walls[0];
      const firstProduct = doc.walls.map((w) => designOf(w)?.product).find(Boolean) ?? null;
      const fd = new FormData();
      fd.append("png", png, "look.png");
      if (firstProduct) fd.append("product_id", firstProduct.id);
      fd.append("corners", JSON.stringify(first.corners));
      fd.append("cutouts", JSON.stringify(env));
      const d = wallDims(first);
      fd.append("wall_w_ft", String(d.w));
      fd.append("wall_h_ft", String(d.h));
      fd.append("pattern_scale", String(Math.round(first.adjust.scale)));
      fd.append("opacity", first.adjust.opacity.toFixed(2));
      if (scene.kind === "photo") {
        const blob = memPhotos.current.get(scene.photoId) ?? (await getRecentPhoto(scene.photoId));
        if (blob && blob.size <= 6 * 1024 * 1024) fd.append("backdrop", blob, "wall.jpg");
      }
      const res = await fetch("/api/wall-studio/visualizations", { method: "POST", headers: await authHeaders(), body: fd });
      const data = (await res.json().catch(() => ({}))) as { id?: string; snapshot_url?: string; error?: string };
      if (!res.ok || !data.id) throw new Error(data.error || "Couldn't save the look.");
      const ref: SavedLookRef = {
        id: data.id,
        url: `${window.location.origin}/studio/look/${data.id}`,
        snapshot: data.snapshot_url ?? null,
        name: firstProduct?.name ?? "Wall look",
        createdAt: Date.now(),
        walls: doc.walls.length,
      };
      rememberLook(ref);
      setLastSaved(ref);
      setSaveState("saved");
      notify("Look saved. Copy the link to share it or come back to it.", "success");
      return ref;
    } catch (e) {
      setSaveState("error");
      notify(e instanceof Error ? e.message : "Couldn't save the look. Try again.", "error");
      return null;
    }
  }, [saveState, exportPng, doc, rules, designOf, scene, rememberLook, notify]);

  // Saving is stale once the scene changes.
  useEffect(() => {
    setSaveState((s) => (s === "saved" || s === "error" ? "idle" : s));
  }, [doc]);

  const loadLook = useCallback(
    async (id: string) => {
      try {
        const res = await fetch(`/api/wall-studio/visualizations?id=${encodeURIComponent(id)}`);
        const data = (await res.json().catch(() => ({}))) as { look?: unknown; error?: string };
        const env = res.ok ? sanitizeLookEnvelope(data.look) : null;
        if (!env) throw new Error(data.error || "That look couldn't be opened.");
        stopCamera();
        const fallback = WALL_ROOMS[0];
        let next = envelopeToDoc(env, { kind: "room", roomId: fallback.id });
        if (env.scene.kind === "photo" && !env.scene.url) {
          // Its photo wasn't kept: show the first wall's design in a sample room.
          next = roomDoc(fallback, next.walls[0].designId);
          notify("This look's photo wasn't kept, so it opens in a sample room.");
        } else notify("Saved look opened. Changes won't alter the original.", "success");
        resetDoc(next);
        setView({ scale: 1, x: 0, y: 0 });
        return true;
      } catch (e) {
        notify(e instanceof Error ? e.message : "That look couldn't be opened.", "error");
        return false;
      }
    },
    [notify, resetDoc, stopCamera],
  );

  // ── Autosave (this browser) ──
  const restored = useRef(false);
  const [draftRestored, setDraftRestored] = useState(false);
  const restoreDraft = useCallback(() => {
    restored.current = true;
    const draft = readJson<{ env?: unknown; scene?: EditorDoc["scene"]; at?: number } | null>(DRAFT_KEY, null);
    const env = draft ? sanitizeLookEnvelope(draft.env) : null;
    if (!env || !draft?.scene) return false;
    const sc = draft.scene;
    const validScene =
      (sc.kind === "room" && WALL_ROOMS.some((r) => r.id === sc.roomId)) ||
      (sc.kind === "photo" && typeof sc.photoId === "string") ||
      (sc.kind === "remote" && typeof sc.url === "string" && sc.url.startsWith("https://"));
    if (!validScene) return false;
    const next = envelopeToDoc(env, sc);
    resetDoc({ ...next, scene: sc });
    setDraftRestored(true);
    return true;
  }, [resetDoc]);
  const markFresh = useCallback(() => {
    restored.current = true;
  }, []);

  useEffect(() => {
    if (!restored.current) return;
    const t = window.setTimeout(() => {
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify({ env: docToEnvelope(doc), scene: doc.scene, at: Date.now() }));
      } catch {
        /* storage full or blocked */
      }
    }, 600);
    return () => window.clearTimeout(t);
  }, [doc]);

  const startOver = useCallback(() => {
    try {
      localStorage.removeItem(DRAFT_KEY);
    } catch {
      /* ignore */
    }
    stopCamera();
    resetDoc(roomDoc(WALL_ROOMS[0], currentDesignId));
    setView({ scale: 1, x: 0, y: 0 });
    setDraftRestored(false);
    notify("Started over with a sample room.");
  }, [currentDesignId, notify, resetDoc, stopCamera]);

  // ── Pricing ──
  const quote = useMemo(() => quoteDoc(doc, productsById, rules, factors), [doc, productsById, rules, factors]);

  return {
    // document
    doc,
    wall,
    act,
    actLive,
    beginGesture,
    endGesture,
    resetDoc,
    undo: () => dispatchHist({ t: "undo" }),
    redo: () => dispatchHist({ t: "redo" }),
    canUndo: hist.past.length > 0,
    canRedo: hist.future.length > 0,
    // catalog
    products,
    productsById,
    rules,
    factors,
    designOf,
    customDesigns,
    addCustomDesign,
    imageAspects,
    quote,
    // ui
    tool,
    setTool,
    mode,
    setMode,
    view,
    setView,
    zoomTo,
    zoomBy,
    fitView,
    stageSize,
    setStageSize,
    compare,
    setCompare,
    snapOn,
    setSnapOn,
    refSpec,
    setRefSpec,
    toast,
    notify,
    dismissToast: () => setToast(null),
    // backdrop
    scene,
    room,
    imageSrc,
    backdropKey,
    backdropAspect,
    setLoadedAspect,
    imgRef,
    shadowRef,
    topRef,
    videoRef,
    cameraOn,
    startCamera,
    stopCamera,
    capturePhoto,
    addPhotoBlob,
    recent,
    openRecentPhoto,
    removeRecentPhoto,
    showRoom,
    // lighting
    shadeUrl,
    shadeVersion,
    matchLighting,
    // output
    download,
    exportPng,
    aiPhoto,
    saveLook,
    saveState,
    lastSaved,
    savedLooks,
    forgetLook,
    loadLook,
    restoreDraft,
    markFresh,
    draftRestored,
    startOver,
  };
}

export type Editor = ReturnType<typeof useWallEditor>;
