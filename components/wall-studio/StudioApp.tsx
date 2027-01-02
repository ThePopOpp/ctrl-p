"use client";

import { useEffect } from "react";

import { BookingDialog } from "@/components/wall-studio/BookingDialog";
import { InstallQuoteSheet } from "@/components/wall-studio/InstallQuoteSheet";
import { SizeDialog } from "@/components/wall-studio/SizeDialog";
import { VisualizerDrawer } from "@/components/wall-studio/VisualizerDrawer";
import { DesignGallery } from "@/components/wall-studio/landing/DesignGallery";
import { GALLERY_ID } from "@/components/wall-studio/landing/families";
import { money } from "@/lib/wall-studio/pricing";
import { useWallStudio } from "@/lib/wall-studio/store";

// Landing-page helpers shared by the server-rendered sections (which can't
// style off the live accent themselves): accent text that stays readable in
// dark mode, and the final CTA's slow swatch drift.
const LANDING_CSS = `
.ws-accent-text{color:var(--ws-accent);}
.dark .ws-accent-text{color:color-mix(in srgb,var(--ws-accent) 55%,#fff);}
@keyframes ws-float{from{transform:translateY(-10px)}to{transform:translateY(10px)}}
.ws-cta-drift>div{animation:ws-float 7s ease-in-out infinite alternate;}
.ws-cta-drift>div:nth-child(even){animation-delay:-3.5s;}
@media (prefers-reduced-motion:reduce){.ws-cta-drift>div{animation:none;}}
`;

/**
 * The /studio page shell: hero, the design gallery, the editor and the
 * commerce dialogs. `afterHero` and `children` are server-rendered landing
 * sections, placed after the hero and after the gallery. `hero` replaces the
 * built-in hero below (the page passes the animated landing/StudioHero).
 */
export function StudioApp({
  hero,
  afterHero,
  children,
}: {
  hero?: React.ReactNode;
  afterHero?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const { products, selected, openVisualizer, openLook, setInstallOpen, setBookingOpen } = useWallStudio();

  // Deep links: /studio?look=<id> opens a saved look, /studio?visualize=1 the editor.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const look = params.get("look");
    if (look && /^[0-9a-f-]{36}$/i.test(look)) openLook(look);
    else if (params.get("visualize") === "1") openVisualizer();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on load
  }, []);
  const accent = selected?.accent_hex ?? "#2f6b4f";
  const familyCount = new Set(products.map((p) => p.category)).size;
  const fromPrice = products.length ? Math.min(...products.map((p) => p.price_per_sqft)) : null;

  return (
    <div style={{ "--ws-accent": accent } as React.CSSProperties} className="bg-white dark:bg-zinc-950">
      <style>{LANDING_CSS}</style>
      {/* Hero */}
      {hero ?? (
        <section className="mx-auto max-w-[1280px] px-6 pb-8 pt-14 lg:pt-20">
          <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.15em] text-zinc-400">Wall Studio</p>
          <h1 className="max-w-[18ch] text-[40px] font-bold leading-[1.05] tracking-tight text-zinc-900 dark:text-zinc-50 lg:text-[52px]">
            See it on{" "}
            <span style={{ color: "var(--ws-accent)" }}>your wall</span> before it ships.
          </h1>
          <p className="mt-4 max-w-[52ch] text-[16px] leading-relaxed text-zinc-600 dark:text-zinc-400">
            Wall wraps, wallpaper, wall panels, Roman clay, Venetian plaster, cladding and window film for homes and
            businesses. Point your camera at a wall or upload a
            photo, drop a design on it in real perspective, then order and book installation — all in one place.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => openVisualizer()}
              className="inline-flex items-center rounded-md bg-zinc-900 px-5 py-2.5 text-[15px] font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
            >
              Try the visualizer
            </button>
            <a
              href={`#${GALLERY_ID}`}
              className="inline-flex items-center rounded-md border border-zinc-300 px-5 py-2.5 text-[15px] font-medium text-zinc-900 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-800"
            >
              Browse designs
            </a>
            <button
              type="button"
              onClick={() => setInstallOpen(true)}
              className="inline-flex items-center rounded-md border border-zinc-300 px-5 py-2.5 text-[15px] font-medium text-zinc-900 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-800"
            >
              Installation quote
            </button>
            <button
              type="button"
              onClick={() => setBookingOpen(true)}
              className="inline-flex items-center rounded-md border border-zinc-300 px-5 py-2.5 text-[15px] font-medium text-zinc-900 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-800"
            >
              Book installation
            </button>
          </div>
          {products.length > 0 && (
            <p className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-zinc-500">
              <span>
                <strong className="font-semibold text-zinc-900 dark:text-zinc-100">{products.length}</strong> designs
              </span>
              <span aria-hidden className="text-zinc-300 dark:text-zinc-700">·</span>
              <span>
                <strong className="font-semibold text-zinc-900 dark:text-zinc-100">{familyCount}</strong> finishes
              </span>
              {fromPrice != null && (
                <>
                  <span aria-hidden className="text-zinc-300 dark:text-zinc-700">·</span>
                  <span>
                    from <strong className="font-semibold text-zinc-900 dark:text-zinc-100">{money(fromPrice)}</strong> / sq ft
                  </span>
                </>
              )}
              <span aria-hidden className="text-zinc-300 dark:text-zinc-700">·</span>
              <span>Installed across the Phoenix area</span>
            </p>
          )}
        </section>
      )}

      {afterHero}

      <DesignGallery />

      {children}

      <VisualizerDrawer />
      <SizeDialog />
      <InstallQuoteSheet />
      <BookingDialog />
    </div>
  );
}
