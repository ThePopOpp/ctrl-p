"use client";

// Filters for /templates. The cards are server-rendered (their SVG previews never
// pass through React props); this hides the ones that don't match with a
// generated <style> on the cards' data attributes.

import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";

import { foldSearch } from "@/lib/design/library-search";
import { cn } from "@/lib/utils";
import type { LibraryCategory, LibraryKind } from "@/lib/design/library-gallery";

export type FilterCard = { kind: LibraryKind; category: string; search: string };

const TABS: [LibraryKind, string][] = [
  ["templates", "Templates"],
  ["styles", "Styles"],
];

/** Search text as lowercase words safe to put inside a CSS attribute selector. */
export function searchWords(text: string): string[] {
  return foldSearch(text).split(" ").filter(Boolean).slice(0, 6);
}

export function matches(card: FilterCard, kind: LibraryKind, category: string, words: string[]): boolean {
  if (words.length) return card.kind === kind && words.every((w) => card.search.includes(w));
  return card.kind === kind && (category === "all" || card.category === category);
}

export function LibraryFilters({ categories, cards }: { categories: Record<LibraryKind, LibraryCategory[]>; cards: FilterCard[] }) {
  const [kind, setKind] = useState<LibraryKind>("templates");
  const [category, setCategory] = useState("all");
  const [search, setSearch] = useState("");

  // Deep links: /templates?tab=styles&cat=western (read after hydration so the page stays static).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tab = params.get("tab") === "styles" ? "styles" : "templates";
    const cat = params.get("cat") ?? "all";
    setKind(tab);
    setCategory(categories[tab].some((c) => c.id === cat) ? cat : "all");
  }, [categories]);

  const words = useMemo(() => searchWords(search), [search]);
  const count = useMemo(() => cards.filter((c) => matches(c, kind, category, words)).length, [cards, kind, category, words]);

  const choose = (nextKind: LibraryKind, nextCat: string) => {
    setKind(nextKind);
    setCategory(nextCat);
    const params = new URLSearchParams(window.location.search);
    if (nextKind === "styles") params.set("tab", "styles");
    else params.delete("tab");
    if (nextCat !== "all") params.set("cat", nextCat);
    else params.delete("cat");
    const qs = params.toString();
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${qs ? `?${qs}` : ""}#designs`);
  };

  // Hide every card, then show the matching ones.
  const show = words.length
    ? `[data-lib-card][data-kind="${kind}"]${words.map((w) => `[data-search*="${w}"]`).join("")}`
    : `[data-lib-card][data-kind="${kind}"]${category === "all" ? "" : `[data-cat="${category.replace(/[^a-z0-9-]/g, "")}"]`}`;
  const css = `[data-lib-card]{display:none}${show}{display:flex}`;

  const chips = [{ id: "all", name: kind === "templates" ? "All templates" : "All styles", count: cards.filter((c) => c.kind === kind).length }, ...categories[kind]];

  return (
    <>
      <style>{css}</style>
      <div id="designs" className="sticky top-16 z-20 mt-8 scroll-mt-16 border-y border-zinc-200 bg-white/95 px-4 py-3 backdrop-blur-sm dark:border-zinc-800 dark:bg-zinc-950/95">
        <div className="mx-auto flex max-w-6xl flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div role="tablist" aria-label="Design library" className="inline-flex rounded-lg border border-zinc-200 p-0.5 dark:border-zinc-700">
              {TABS.map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  role="tab"
                  aria-selected={kind === k}
                  onClick={() => choose(k, "all")}
                  className={cn(
                    "rounded-md px-4 py-1.5 text-sm font-semibold transition-colors",
                    kind === k ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900" : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="relative order-last w-full sm:order-none sm:w-auto sm:min-w-0 sm:max-w-xs sm:flex-1">
              <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" aria-hidden />
              <input
                type="search"
                aria-label={`Search ${kind}`}
                placeholder={kind === "templates" ? "Search: pizza, open house, sale…" : "Search: neon, crest, script…"}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-9 w-full rounded-lg border border-zinc-200 bg-background pl-8 pr-3 text-sm placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-ring dark:border-zinc-700"
              />
            </div>
            <p className="ml-auto text-sm text-zinc-500 sm:ml-0 dark:text-zinc-400" aria-live="polite">
              {count} {kind === "templates" ? "template" : "style"}
              {count === 1 ? "" : "s"}
              {words.length ? " match" : ""}
            </p>
          </div>
          <div className={cn("-mx-1 flex gap-2 overflow-x-auto px-1 pb-1", words.length && "opacity-50")}>
            {chips.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setSearch("");
                  choose(kind, c.id);
                }}
                aria-pressed={!words.length && category === c.id}
                className={cn(
                  "shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors",
                  !words.length && category === c.id
                    ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                    : "border border-zinc-200 text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800",
                )}
              >
                {c.name}
                <span className="ml-1.5 opacity-60">{c.count}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
      {count === 0 && (
        <p className="mx-auto max-w-6xl px-4 py-16 text-center text-sm text-zinc-500">
          Nothing matches &ldquo;{search.trim()}&rdquo;. Try another word, or switch to {kind === "templates" ? "Styles" : "Templates"}.
        </p>
      )}
    </>
  );
}
