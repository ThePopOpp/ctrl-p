"use client";

// /templates: the design styles customers can pick in the designer (Styles
// tool), filterable by product, plus product photos made for real businesses.

import { useMemo, useState } from "react";
import { Search, Sparkles, Wand2 } from "lucide-react";

import { cn } from "@/lib/utils";
import type { GalleryShowcase, GalleryStyle } from "@/lib/design/templates-gallery";

const KIND_TABS: [string, string][] = [
  ["all", "All styles"],
  ["sign", "Signs"],
  ["banner", "Banners"],
  ["display", "Displays"],
  ["card", "Business cards"],
  ["apparel", "Apparel"],
  ["flag", "Flags"],
  ["window", "Window"],
  ["poster", "Posters"],
  ["vehicle", "Vehicle"],
  ["art", "Wall art"],
];

export function TemplatesGalleryView({ styles, showcase }: { styles: GalleryStyle[]; showcase: GalleryShowcase[] }) {
  const [kind, setKind] = useState("all");
  const [search, setSearch] = useState("");

  const tabs = KIND_TABS.filter(([k]) => k === "all" || styles.some((s) => s.kinds.includes(k)));
  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return styles.filter((s) => (kind === "all" || s.kinds.includes(kind)) && (!needle || `${s.name} ${s.look ?? ""} ${s.uses ?? ""}`.toLowerCase().includes(needle)));
  }, [styles, kind, search]);

  return (
    <div className="min-h-screen bg-white dark:bg-zinc-950">
      <section className="border-b border-zinc-200 bg-zinc-50 px-4 py-14 text-center dark:border-zinc-800 dark:bg-zinc-900/50">
        <div className="mx-auto max-w-2xl">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full bg-violet-100 px-4 py-1.5 text-sm font-medium text-violet-700 dark:bg-violet-900/30 dark:text-violet-300">
            <Sparkles className="h-4 w-4" />
            {styles.length} design styles · made with AI
          </div>
          <h1 className="mb-4 text-4xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
            Pick a style.
            <br />
            Add your details. Done.
          </h1>
          <p className="mb-8 text-lg text-zinc-500 dark:text-zinc-400">
            Choose a look, type your business name and headline, and our designer creates your sign, banner, card or shirt in that style. Adjust it until it&apos;s right, then order.
          </p>
          <div className="flex flex-col justify-center gap-3 sm:flex-row">
            <a href="#styles" className="inline-flex items-center justify-center rounded-lg bg-zinc-900 px-6 py-3 text-[15px] font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200">
              Browse styles
            </a>
            <a href="/shop" className="inline-flex items-center justify-center rounded-lg border border-zinc-200 px-6 py-3 text-[15px] font-semibold text-zinc-900 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-800">
              Upload your own design
            </a>
          </div>
        </div>
      </section>

      {showcase.length > 0 && (
        <section className="mx-auto max-w-6xl px-4 pt-10" aria-labelledby="made-for">
          <h2 id="made-for" className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">Made for real businesses</h2>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">Products we&apos;ve designed for local brands we work with.</p>
          <div className="mt-4 flex snap-x gap-3 overflow-x-auto pb-2">
            {showcase.map((s) => (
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

      <div id="styles" className="sticky top-16 z-20 mt-8 border-y border-zinc-200 bg-white/95 px-4 py-3 backdrop-blur-sm dark:border-zinc-800 dark:bg-zinc-950/95">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-shrink-0">
            <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
            <input
              type="search"
              aria-label="Search styles"
              placeholder="Search styles..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-9 w-52 rounded-lg border border-zinc-200 bg-background pl-8 pr-3 text-sm placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-ring dark:border-zinc-700"
            />
          </div>
          <div className="flex flex-1 gap-2 overflow-x-auto pb-1 sm:pb-0">
            {tabs.map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setKind(k)}
                aria-pressed={kind === k}
                className={cn(
                  "shrink-0 whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-medium transition-colors",
                  kind === k ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900" : "border border-zinc-200 text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-6xl px-4 py-8">
        <p className="mb-5 text-sm text-zinc-500 dark:text-zinc-400">
          {filtered.length} style{filtered.length !== 1 ? "s" : ""}
        </p>
        <div className="grid gap-5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
          {filtered.map((s) => (
            <div key={s.slug} className="group flex flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white transition-shadow hover:shadow-md dark:border-zinc-800 dark:bg-zinc-900">
              <div className="relative aspect-[4/3] overflow-hidden bg-zinc-100 dark:bg-zinc-800">
                {s.preview_url ? (
                  <img src={s.preview_url} alt={`${s.name} style example`} loading="lazy" className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full items-center justify-center p-6 text-center text-sm text-zinc-500">{s.look}</div>
                )}
                {s.href && (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/25 opacity-0 transition-opacity group-hover:opacity-100">
                    <a href={s.href} className="rounded-lg bg-white px-4 py-2 text-[13px] font-semibold text-zinc-900 shadow-lg hover:bg-zinc-50">
                      Use this style
                    </a>
                  </div>
                )}
              </div>
              <div className="flex flex-1 flex-col p-4">
                <div className="font-semibold leading-tight text-zinc-900 dark:text-zinc-100">{s.name}</div>
                <p className="mt-1 line-clamp-2 text-xs text-zinc-500 dark:text-zinc-400">{s.uses || s.look}</p>
                {s.href && (
                  <a href={s.href} className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-violet-700 hover:underline dark:text-violet-300">
                    <Wand2 className="h-3.5 w-3.5" />
                    Use this style
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
        {!filtered.length && <p className="py-16 text-center text-sm text-zinc-500">No styles match. Try another product or search.</p>}

        <section className="mt-16 rounded-2xl border border-zinc-200 bg-zinc-50 p-8 dark:border-zinc-800 dark:bg-zinc-900/50">
          <h2 className="mb-8 text-center text-2xl font-bold text-zinc-900 dark:text-zinc-100">How it works</h2>
          <div className="grid gap-6 sm:grid-cols-3">
            {[
              { step: "1", title: "Pick a style", desc: "Choose a look made for your product: luxury real estate, bold sale, clean clinic, gym, café and more." },
              { step: "2", title: "Add your details", desc: "Type your business name, headline and phone, and add your logo. AI designs it in seconds." },
              { step: "3", title: "Adjust and order", desc: "Keep it, ask for changes, or edit the text yourself. Then we print and ship it to you." },
            ].map((s) => (
              <div key={s.step} className="text-center">
                <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-zinc-900 text-xl font-bold text-white dark:bg-zinc-100 dark:text-zinc-900">{s.step}</div>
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
