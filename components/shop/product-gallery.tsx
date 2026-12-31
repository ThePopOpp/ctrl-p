"use client";

import { useState } from "react";

import type { ApparelPreview } from "@/components/shop/configurator/product-configurator";
import { photoFrame, printRectOnPhoto } from "@/lib/products/apparel-photos";
import { cn } from "@/lib/utils";

// The product page's photo gallery. Apparel: the configurator reports the
// chosen color's photo for the current style (ApparelPreview), which leads the
// gallery and is selected whenever it changes; an uploaded front artwork image
// is previewed on the chest / front panel of that photo.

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
  const photo = reported && (touched || preview?.artwork) ? reported : null;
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
        <div className={cn("flex aspect-[4/3] items-center justify-center overflow-hidden rounded-xl border bg-zinc-50 dark:bg-zinc-900", current && isCutout(current) && "p-4 sm:p-6")}>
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
            </div>
          ) : (
            <img src={current} alt={name} className={cn("h-full w-full", isCutout(current) ? "object-contain" : "object-cover")} />
          )}
        </div>
        {art && <p className="mt-1.5 text-center text-xs text-muted-foreground">Preview of your artwork on the front. Placement is approximate.</p>}
        {list.length > 1 && (
          <div className="mt-2 flex gap-2 overflow-x-auto sm:hidden">
            {shown.map((img, i) => thumb(img, i, "h-14 w-14"))}
          </div>
        )}
      </div>
    </div>
  );
}
