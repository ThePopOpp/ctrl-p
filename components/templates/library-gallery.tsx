// /templates: every design in the designer's Templates and Styles libraries,
// server-rendered as SVG previews. Each card opens the designer on a fitting
// product with that design added as editable layers.

import type { ReactNode } from "react";
import { Layers, Palette, Sparkles, Wand2 } from "lucide-react";

import type { LibraryCard, LibraryGallery } from "@/lib/design/library-gallery";

// The preview frame's inner box is about this wide for its height; wider designs fill its width, taller ones its height.
const FRAME_RATIO = 1.38;

/**
 * A design's SVG preview, centered as a white "sheet" inside a positioned 4:3
 * frame. `inset` is the margin class (default inset-3). Shared with the homepage.
 */
export function DesignPreview({ card, inset = "inset-3" }: { card: LibraryCard; inset?: string }) {
  const wide = card.ar >= FRAME_RATIO;
  return (
    <div className={`absolute ${inset} flex items-center justify-center`}>
      <div
        className="overflow-hidden bg-white shadow-[0_1px_4px_rgba(0,0,0,.14)] transition-transform duration-200 group-hover:scale-[1.03]"
        style={{ aspectRatio: String(card.ar), ...(wide ? { width: "100%" } : { height: "100%" }), background: card.bg ?? "#ffffff" }}
        dangerouslySetInnerHTML={{ __html: card.svg }}
      />
    </div>
  );
}

/** Google Fonts stylesheets for the previews (React hoists them into <head>). */
export function PreviewFonts({ urls }: { urls: string[] }) {
  return (
    <>
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
      {urls.map((href) => (
        <link key={href} rel="stylesheet" href={href} precedence="library-fonts" />
      ))}
    </>
  );
}

function DesignCard({ card }: { card: LibraryCard }) {
  const action = card.kind === "templates" ? "Use this template" : "Add this style";
  return (
    <a
      href={card.href}
      data-lib-card=""
      data-kind={card.kind}
      data-cat={card.category}
      data-search={card.search}
      aria-label={`${card.name}: ${action.toLowerCase()} in the designer`}
      className="group flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:border-zinc-800 dark:bg-zinc-900"
      style={{ contentVisibility: "auto", containIntrinsicSize: "auto 280px" }}
    >
      <div className="relative aspect-[4/3] bg-zinc-100 dark:bg-zinc-800">
        <DesignPreview card={card} />
        <span className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-zinc-900/90 px-3 py-1 text-[11px] font-semibold text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
          {action} →
        </span>
      </div>
      <div className="px-3 py-2.5">
        <div className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">{card.name}</div>
        <div className="truncate text-xs text-zinc-500 dark:text-zinc-400">{card.categoryName}</div>
      </div>
    </a>
  );
}

export function LibraryGalleryView({ gallery, filters }: { gallery: LibraryGallery; filters: ReactNode }) {
  const templates = gallery.cards.filter((c) => c.kind === "templates").length;
  const styles = gallery.cards.length - templates;
  return (
    <div className="min-h-screen bg-white dark:bg-zinc-950">
      <PreviewFonts urls={gallery.fontUrls} />

      <section className="border-b border-zinc-200 bg-zinc-50 px-4 py-14 text-center dark:border-zinc-800 dark:bg-zinc-900/50">
        <div className="mx-auto max-w-2xl">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full bg-violet-100 px-4 py-1.5 text-sm font-medium text-violet-700 dark:bg-violet-900/30 dark:text-violet-300">
            <Sparkles className="h-4 w-4" aria-hidden />
            {templates} templates · {styles} styles · all editable
          </div>
          <h1 className="mb-4 text-4xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
            Start with a design.
            <br />
            Make it yours.
          </h1>
          <p className="mb-8 text-lg text-zinc-500 dark:text-zinc-400">
            Templates are ready-made layouts for your business: yard signs, menus, banners, business cards and more. Styles are looks you can add to any product: vintage, western, varsity, minimal, neon. Change the words, colors and fonts yourself, or ask AI Design to do it.
          </p>
          <div className="flex flex-col justify-center gap-3 sm:flex-row">
            <a href="#designs" className="inline-flex items-center justify-center rounded-lg bg-zinc-900 px-6 py-3 text-[15px] font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200">
              Browse designs
            </a>
            <a href="/designer.html" className="inline-flex items-center justify-center rounded-lg border border-zinc-200 px-6 py-3 text-[15px] font-semibold text-zinc-900 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-800">
              Start from scratch
            </a>
          </div>
        </div>
      </section>

      {gallery.showcase.length > 0 && (
        <section className="mx-auto max-w-6xl px-4 pt-10" aria-labelledby="made-for">
          <h2 id="made-for" className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">Made for real businesses</h2>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">Products we&apos;ve designed for local brands we work with.</p>
          <div className="mt-4 flex snap-x gap-3 overflow-x-auto pb-2">
            {gallery.showcase.map((s) => (
              <a key={s.product_slug} href={`/shop/${s.product_slug}`} className="group w-56 shrink-0 snap-start overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
                <img src={s.image_url} alt={`${s.product_name}${s.brand_name ? ` for ${s.brand_name}` : ""}`} loading="lazy" className="aspect-[4/3] w-full object-cover transition-transform group-hover:scale-[1.02]" />
                <div className="p-3">
                  <div className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">{s.product_name}</div>
                  <div className="truncate text-xs text-zinc-500">{s.brand_name ? `For ${s.brand_name}` : "Gallery print"}</div>
                </div>
              </a>
            ))}
          </div>
        </section>
      )}

      {filters}

      <main className="mx-auto max-w-6xl px-4 py-8">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {gallery.cards.map((card) => (
            <DesignCard key={`${card.kind}:${card.id}`} card={card} />
          ))}
        </div>

        <section className="mt-16 rounded-2xl border border-zinc-200 bg-zinc-50 p-8 dark:border-zinc-800 dark:bg-zinc-900/50">
          <h2 className="mb-8 text-center text-2xl font-bold text-zinc-900 dark:text-zinc-100">How it works</h2>
          <div className="grid gap-6 sm:grid-cols-3">
            {[
              { icon: Layers, title: "Pick a template or style", desc: "Templates give you a full layout for your business. Styles add a look to your product: a crest, a badge, a vintage wordmark." },
              { icon: Palette, title: "Make it yours", desc: "Every piece is a layer you can edit: change the words, colors and fonts, add your logo, a QR code or your brand colors." },
              { icon: Wand2, title: "Let AI finish it", desc: "Tell AI Design what you want, like “make it navy and gold” or “add our phone number”, then order and we print it." },
            ].map((s) => (
              <div key={s.title} className="text-center">
                <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900">
                  <s.icon className="h-5 w-5" aria-hidden />
                </div>
                <h3 className="mb-2 font-semibold text-zinc-900 dark:text-zinc-100">{s.title}</h3>
                <p className="text-sm text-zinc-500 dark:text-zinc-400">{s.desc}</p>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
