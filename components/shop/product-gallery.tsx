"use client";

import { useState } from "react";

import type { ApparelPreview } from "@/components/shop/configurator/product-configurator";
import type { PrintZone } from "@/components/shop/configurator/options";
import { TeeZoneMap, ZONE_AMBER, ZONE_BLUE, type NumberedZone } from "@/components/shop/configurator/print-zones";
import { APPAREL_PHOTO_FRAMES, photoFrame, printRectOnPhoto } from "@/lib/products/apparel-photos";
import { cn } from "@/lib/utils";

// The product page's photo gallery. Apparel: the configurator reports the
// chosen color's photo for the current style (ApparelPreview), which leads the
// gallery and is selected whenever it changes; an uploaded front artwork image
// is previewed on the chest / front panel of that photo. On the Print locations
// step the chosen tee print zones are drawn on the photo (front, sleeves, neck
// label), with a small drawn back view for the back zones.

/** Our blank apparel photos are cut out (transparent PNG / WebP): show them whole, not cropped. */
const isCutout = (url: string) => /\.(webp|png)(\?|#|$)/i.test(url);

export function ProductGallery({ images, name, featured, preview }: {
  images: string[];
  name: string;
  featured?: boolean | null;
  preview?: ApparelPreview | null;
}) {
  // The product's own hero photo (e.g. a branded shirt) leads until the
  // customer changes the color / style or uploads artwork; from then on the
  // chosen color's photo leads.
  const reported = preview?.photo ?? null;
  const [firstPhoto, setFirstPhoto] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  if (reported && firstPhoto === null) setFirstPhoto(reported);
  else if (reported && firstPhoto !== null && reported !== firstPhoto && !touched) setTouched(true);
  const photo = reported && (touched || preview?.artwork || preview?.showZones) ? reported : null;
  const list = photo ? [photo, ...images.filter((i) => i !== photo)] : images;
  const [active, setActive] = useState(0);

  // A new color / style photo comes to the front (and back to the first photo without one).
  const [shownFor, setShownFor] = useState(photo);
  if (shownFor !== photo) {
    setShownFor(photo);
    setActive(0);
  }
  const shown = list.slice(0, photo ? 7 : 6);

  const current = list[active] ?? list[0];
  const frame = preview && photo && current === photo ? photoFrame(preview.kind, preview.style) : null;
  const art = frame && preview?.artwork && preview.area ? printRectOnPhoto(frame, preview.area.w, preview.area.h, preview.offset?.x ?? 0, preview.offset?.y ?? 0) : null;
  const pct = (n: number) => `${(n * 100).toFixed(3)}%`;
  // Tee print zones, when the configurator asks for them. Zone rects are tee-photo px; every
  // garment photo shares the tee's scale and print center (long sleeves: a taller canvas).
  const zoneFrame = frame && preview?.showZones && preview.kind === "garment" ? frame : null;
  const zones: NumberedZone[] = zoneFrame ? preview?.zones ?? [] : [];
  const zonePreview = zoneFrame ? preview?.zonePreview ?? null : null;
  const frontZones = zones.filter((z) => z.view === "front");
  const hasBack = zones.some((z) => z.view === "back") || zonePreview?.view === "back";
  const zoneBox = (z: PrintZone, tone: string, n?: number) => {
    const F = zoneFrame ?? APPAREL_PHOTO_FRAMES.tee;
    return (
      <div key={`${tone}-${z.key}`} className="pointer-events-none absolute rounded-[2px]"
        style={{
          left: pct(z.rect.x / F.w), top: pct(z.rect.y / F.h), width: pct(z.rect.w / F.w), height: pct(z.rect.h / F.h),
          border: `2px ${tone === ZONE_AMBER ? "solid" : "dashed"} ${tone}`,
          boxShadow: "0 0 0 1px rgba(255,255,255,.85), inset 0 0 0 1px rgba(255,255,255,.6)",
          background: z.full
            ? `repeating-linear-gradient(45deg, ${tone}33 0 6px, ${tone}14 6px 14px)`
            : `${tone}${tone === ZONE_AMBER ? "14" : "26"}`,
        }}>
        {n !== undefined && (
          <span className="absolute -left-2 -top-2 grid h-5 w-5 place-items-center rounded-full text-[10px] font-bold text-white ring-2 ring-white" style={{ background: tone }}>{n}</span>
        )}
      </div>
    );
  };

  const thumb = (img: string, i: number, cls: string) => (
    <button key={`${i}-${img}`} type="button" onClick={() => setActive(i)} aria-label={`Show image ${i + 1}`}
      className={cn("shrink-0 overflow-hidden rounded-lg border-2 bg-zinc-50 dark:bg-zinc-900", cls,
        active === i ? "border-zinc-900 dark:border-zinc-100" : "border-zinc-200 dark:border-zinc-700")}>
      <img src={img} alt="" className={cn("h-full w-full", isCutout(img) ? "object-contain p-1" : "object-cover")} />
    </button>
  );

  return (
    <div className="flex gap-3">
      {list.length > 1 && (
        <div className="hidden shrink-0 flex-col gap-2 sm:flex">
          {shown.map((img, i) => thumb(img, i, cn("h-16 w-16 transition-colors", active !== i && "opacity-60 hover:opacity-100")))}
        </div>
      )}
      <div className="relative min-w-0 flex-1">
        {featured && (
          <span className="absolute left-3 top-3 z-10 inline-flex items-center rounded-full bg-emerald-500 px-2.5 py-0.5 text-xs font-semibold text-white">Best Seller</span>
        )}
        <div className={cn("relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-xl border bg-zinc-50 dark:bg-zinc-900", current && isCutout(current) && "p-4 sm:p-6")}>
          {!current ? (
            <svg className="h-16 w-16 text-muted-foreground/30" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M3 9h18M9 21V9" /></svg>
          ) : frame ? (
            // The photo at its own proportions, so the artwork lands on the print area.
            <div className="relative h-full max-w-full" style={{ aspectRatio: `${frame.w} / ${frame.h}` }}>
              <img src={current} alt={name} className="h-full w-full object-contain" />
              {art && preview?.artwork && (
                <img src={preview.artwork} alt="Your artwork" className="pointer-events-none absolute object-contain"
                  style={{ left: pct(art.left), top: pct(art.top), width: pct(art.width), height: pct(art.height) }} />
              )}
              {zoneFrame && (
                <div data-testid="gallery-print-zones" aria-hidden>
                  {frontZones.map((z) => zoneBox(z, ZONE_BLUE, z.n))}
                  {zonePreview?.view === "front" && zoneBox(zonePreview, ZONE_AMBER)}
                </div>
              )}
            </div>
          ) : (
            <img src={current} alt={name} className={cn("h-full w-full", isCutout(current) ? "object-contain" : "object-cover")} />
          )}
          {zoneFrame && hasBack && (
            // The back zones on the color's back photo, else on a drawn back of the same shirt.
            <div className="pointer-events-none absolute bottom-2 right-2 w-[24%] rounded-lg border border-zinc-200 bg-white/90 p-1.5 shadow-sm dark:border-zinc-700 dark:bg-zinc-900/90">
              <TeeZoneMap view="back" zones={zones} preview={zonePreview} color={preview?.garmentHex} long={preview?.longSleeve} photo={preview?.backPhoto} label="Back of the shirt" />
              <p className="text-center text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Back</p>
            </div>
          )}
        </div>
        {art && <p className="mt-1.5 text-center text-xs text-muted-foreground">Preview of your artwork on the front. Placement is approximate.</p>}
        {zoneFrame && !art && (
          <p className="mt-1.5 text-center text-xs text-muted-foreground">Dashed boxes show where we print, at the most we print in each spot.</p>
        )}
        {list.length > 1 && (
          <div className="mt-2 flex gap-2 overflow-x-auto sm:hidden">
            {shown.map((img, i) => thumb(img, i, "h-14 w-14"))}
          </div>
        )}
      </div>
    </div>
  );
}
