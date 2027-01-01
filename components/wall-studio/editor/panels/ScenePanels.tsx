"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, ImageUp, Trash2, Video } from "lucide-react";

import { btn, btnAccent, Hint, Section } from "@/components/wall-studio/editor/ui";
import type { Editor } from "@/components/wall-studio/editor/use-wall-editor";
import { cn } from "@/lib/utils";
import { WALL_ROOMS } from "@/lib/wall-studio/rooms";

/** Take photo (phone camera), upload, live camera. */
export function PhotoInputs({ ed }: { ed: Editor }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const captureRef = useRef<HTMLInputElement>(null);
  const [liveSupported, setLiveSupported] = useState(true);
  useEffect(() => setLiveSupported(typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia), []);

  const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (f) void ed.addPhotoBlob(f);
  };

  return (
    <div>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => captureRef.current?.click()} className={btnAccent} style={{ backgroundColor: "var(--ws-accent)" }}>
          <Camera className="h-4 w-4" aria-hidden />
          Take photo
        </button>
        <button type="button" onClick={() => fileRef.current?.click()} className={btn}>
          <ImageUp className="h-4 w-4" aria-hidden />
          Upload photo
        </button>
      </div>
      {liveSupported && (
        <button type="button" onClick={ed.cameraOn ? ed.stopCamera : ed.startCamera} className={cn(btn, "mt-2 w-full", ed.cameraOn && "border-red-400 text-red-600 dark:text-red-400")}>
          <Video className="h-4 w-4" aria-hidden />
          {ed.cameraOn ? "Stop live camera" : "Use live camera"}
        </button>
      )}
      <Hint className="mt-2">
        {liveSupported
          ? "On a phone, “Take photo” opens your camera. Stand back and shoot the wall as straight-on as you can."
          : "The live camera needs a secure (HTTPS) connection. “Take photo” and “Upload” still work."}
      </Hint>
      <input ref={captureRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onFile} aria-label="Take a photo of your wall" />
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onFile} aria-label="Upload a photo of your wall" />
    </div>
  );
}

export function ScenesPanel({ ed }: { ed: Editor }) {
  return (
    <>
      <Section title="Sample rooms">
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="Sample rooms">
          {WALL_ROOMS.map((r) => {
            const on = !ed.cameraOn && ed.scene.kind === "room" && ed.scene.roomId === r.id;
            return (
              <button
                key={r.id}
                type="button"
                aria-pressed={on}
                onClick={() => ed.showRoom(r.id)}
                className={cn(
                  "group flex flex-col gap-1 rounded-lg border-2 p-1 text-left text-[12px] font-medium text-zinc-700 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[color:var(--ws-accent)] dark:text-zinc-300",
                  on ? "border-[color:var(--ws-accent)]" : "border-transparent hover:border-zinc-300 dark:hover:border-zinc-600",
                )}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- 320×180 local WebP */}
                <img src={r.thumb} alt="" width={320} height={180} className="aspect-video w-full rounded-md object-cover" />
                <span className="px-0.5">{r.label}</span>
              </button>
            );
          })}
        </div>
        <Hint className="mt-2">Sample rooms come measured, so the price is right straight away. Picking a room keeps your current design.</Hint>
      </Section>
      <Section title="Your own wall">
        <PhotoInputs ed={ed} />
        {ed.recent.length > 0 && (
          <button type="button" onClick={() => ed.setTool("photos")} className="mt-2 text-[12px] font-medium text-zinc-700 underline underline-offset-2 dark:text-zinc-300">
            Your recent photos ({ed.recent.length})
          </button>
        )}
      </Section>
    </>
  );
}

export function PhotosPanel({ ed }: { ed: Editor }) {
  const [over, setOver] = useState(false);
  const current = ed.scene.kind === "photo" ? ed.scene.photoId : null;
  return (
    <>
      <Section title="Add a photo">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            const f = [...e.dataTransfer.files].find((x) => x.type.startsWith("image/"));
            if (f) void ed.addPhotoBlob(f);
          }}
          className={cn(
            "mb-3 rounded-lg border-2 border-dashed px-3 py-4 text-center text-[12px] text-zinc-500 transition-colors",
            over ? "border-[color:var(--ws-accent)] bg-zinc-50 dark:bg-zinc-800/50" : "border-zinc-300 dark:border-zinc-700",
          )}
        >
          Drop a photo of your wall here
        </div>
        <PhotoInputs ed={ed} />
      </Section>
      <Section title="Recent photos">
        {ed.recent.length === 0 ? (
          <Hint>Photos you add are kept in this browser (up to 8) so you can come back to them. They aren&apos;t uploaded unless you save a look.</Hint>
        ) : (
          <>
            <ul className="grid grid-cols-2 gap-2">
              {ed.recent.map((p) => (
                <li key={p.id} className="relative">
                  <button
                    type="button"
                    onClick={() => ed.openRecentPhoto(p)}
                    aria-pressed={current === p.id}
                    aria-label={`Open photo from ${new Date(p.createdAt).toLocaleDateString()}`}
                    className={cn(
                      "block w-full overflow-hidden rounded-lg border-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[color:var(--ws-accent)]",
                      current === p.id ? "border-[color:var(--ws-accent)]" : "border-transparent hover:border-zinc-300 dark:hover:border-zinc-600",
                    )}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- local thumbnail */}
                    <img src={p.thumb} alt="" className="aspect-[4/3] w-full bg-zinc-200 object-cover dark:bg-zinc-800" />
                    <span className="block px-1 py-0.5 text-left text-[11px] text-zinc-500">{new Date(p.createdAt).toLocaleDateString()}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void ed.removeRecentPhoto(p.id)}
                    aria-label="Delete this photo from this browser"
                    title="Delete from this browser"
                    className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-zinc-900/75 text-white hover:bg-red-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
            <Hint className="mt-2">Kept only in this browser. The oldest go once there are more than 8.</Hint>
          </>
        )}
      </Section>
    </>
  );
}
