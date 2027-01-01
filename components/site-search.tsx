"use client";

// The site search panel: drops down under the header with category tabs, a
// large search bar (with voice input and Ask AI), live product and page
// results, and Popular cards before anything is typed. Opened from the header
// button, "/" anywhere, or Ctrl/⌘+K.

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type RefObject } from "react";
import { createPortal } from "react-dom";
import {
  ArrowRight,
  BookOpen,
  Calculator,
  CircleHelp,
  CreditCard,
  FileText,
  Flag,
  Globe,
  Image as ImageIcon,
  Info,
  Layers,
  LayoutTemplate,
  LifeBuoy,
  Mail,
  Mic,
  Newspaper,
  Palette,
  Search,
  Shirt,
  Signpost,
  Sparkles,
  Store,
  Tent,
  UserRound,
  Wallpaper,
  X,
} from "lucide-react";

import {
  categoryHref,
  categoryLabel,
  POPULAR,
  SEARCH_TABS,
  type PopularCard,
  type ProductHit,
  type SearchTabId,
  type SitePage,
} from "@/lib/site-search";

type Icon = ComponentType<{ className?: string }>;

const TAB_ICONS: Record<SearchTabId, Icon> = {
  all: Globe,
  signs: Signpost,
  banners: Flag,
  events: Tent,
  graphics: Layers,
  print: Shirt,
  help: LifeBuoy,
};

const CARD_ICONS: Record<string, Icon> = {
  banners: Flag,
  signs: Signpost,
  events: Tent,
  graphics: Layers,
  print: CreditCard,
  design: Palette,
  studio: Wallpaper,
  designer: UserRound,
  templates: LayoutTemplate,
  faq: CircleHelp,
  resources: BookOpen,
  contact: Mail,
  shop: Store,
  blog: Newspaper,
  about: Info,
  quote: Calculator,
  category: Layers,
};

type CategoryCount = { slug: string; label: string; count: number; tab: SearchTabId };
type SearchResponse = { products: ProductHit[]; total: number; categories: CategoryCount[]; pages: SitePage[] };
type AskResponse = { answer: string; products: ProductHit[]; links: SitePage[] };

type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
};

function speechRecognition(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike; webkitSpeechRecognition?: new () => SpeechRecognitionLike };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const QUESTION = /\?\s*$|^(how|what|which|when|where|why|who|can|could|do|does|is|are|should|will|would)\b/i;

/** true for typing targets where "/" must type a slash. */
export function isTypingTarget(target: EventTarget | null) {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
}

export function SiteSearchPanel({ open, onClose, anchorRef }: { open: boolean; onClose: () => void; anchorRef: RefObject<HTMLElement | null> }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [mounted, setMounted] = useState(false);
  const [top, setTop] = useState(0);
  const [tab, setTab] = useState<SearchTabId>("all");
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<SearchResponse | null>(null);
  const [tabCategories, setTabCategories] = useState<Record<string, CategoryCount[]>>({});
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(-1);
  const [ask, setAsk] = useState<{ question: string; loading: boolean; answer?: AskResponse; error?: string } | null>(null);
  const [listening, setListening] = useState(false);
  const [canListen, setCanListen] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const cache = useRef(new Map<string, SearchResponse>());

  useEffect(() => {
    setMounted(true);
    setCanListen(Boolean(speechRecognition()));
  }, []);

  // Sit right under the sticky header, wherever it is on screen.
  useEffect(() => {
    if (!open) return;
    const place = () => setTop(Math.max(0, anchorRef.current?.getBoundingClientRect().bottom ?? 0));
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, { passive: true });
    const focus = setTimeout(() => inputRef.current?.focus(), 30);
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place);
      clearTimeout(focus);
      document.body.style.overflow = overflow;
    };
  }, [open, anchorRef]);

  // Reset when closed.
  useEffect(() => {
    if (open) return;
    setQuery("");
    setAsk(null);
    setActive(-1);
    recognitionRef.current?.stop();
  }, [open]);

  const fetchSearch = useCallback(async (q: string, t: SearchTabId, signal?: AbortSignal): Promise<SearchResponse | null> => {
    const key = `${t}|${q.trim().toLowerCase()}`;
    const hit = cache.current.get(key);
    if (hit) return hit;
    const response = await fetch(`/api/search?${new URLSearchParams({ q: q.trim(), tab: t })}`, { signal });
    if (!response.ok) return null;
    const data = (await response.json()) as SearchResponse;
    cache.current.set(key, data);
    return data;
  }, []);

  // Live results while typing.
  useEffect(() => {
    if (!open) return;
    const q = query.trim();
    if (!q) {
      setResult(null);
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    const timer = setTimeout(() => {
      fetchSearch(q, tab, controller.signal)
        .then((data) => {
          setResult(data);
          setActive(-1);
        })
        .catch(() => {})
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 160);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, tab, open, fetchSearch]);

  // Category cards for a category tab's Popular section.
  useEffect(() => {
    if (!open || tab === "all" || tab === "help" || tabCategories[tab]) return;
    fetchSearch("", tab)
      .then((data) => data && setTabCategories((prev) => ({ ...prev, [tab]: data.categories })))
      .catch(() => {});
  }, [open, tab, tabCategories, fetchSearch]);

  const go = useCallback(
    (href: string) => {
      onClose();
      if (/\.html(\?|$)/.test(href)) window.location.assign(href);
      else router.push(href);
    },
    [onClose, router],
  );

  const shopHref = useCallback((q: string) => {
    const params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim());
    const only = tab !== "all" && tab !== "help" && result?.categories.length === 1 ? result.categories[0].slug : null;
    if (only) params.set("category", only);
    const s = params.toString();
    return s ? `/shop?${s}` : "/shop";
  }, [tab, result]);

  const askAi = useCallback(async (raw?: string) => {
    const question = (raw ?? query).trim();
    if (question.length < 3) {
      inputRef.current?.focus();
      return;
    }
    setAsk({ question, loading: true });
    try {
      const response = await fetch("/api/search/ask", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question }),
      });
      const data = (await response.json().catch(() => ({}))) as Partial<AskResponse> & { error?: string };
      if (!response.ok || !data.answer) throw new Error(data.error || "Couldn't answer that right now. Please try again.");
      setAsk({ question, loading: false, answer: { answer: data.answer, products: data.products ?? [], links: data.links ?? [] } });
    } catch (error) {
      setAsk({ question, loading: false, error: error instanceof Error ? error.message : "Couldn't answer that right now." });
    }
  }, [query]);

  function toggleMic() {
    if (listening) {
      recognitionRef.current?.stop();
      return;
    }
    const Recognition = speechRecognition();
    if (!Recognition) return;
    const recognition = new Recognition();
    recognition.lang = navigator.language || "en-US";
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    let finalText = "";
    recognition.onresult = (event) => {
      let text = "";
      for (let i = 0; i < event.results.length; i++) {
        text += event.results[i][0].transcript;
        if (event.results[i].isFinal) finalText = text;
      }
      setAsk(null);
      setQuery(text);
    };
    recognition.onend = () => {
      setListening(false);
      recognitionRef.current = null;
      // A spoken question goes to Ask AI; spoken words stay as a search.
      if (finalText && QUESTION.test(finalText.trim())) void askAi(finalText);
    };
    recognition.onerror = () => setListening(false);
    recognitionRef.current = recognition;
    setListening(true);
    recognition.start();
  }

  // Everything the arrow keys can move through, in on-screen order.
  const items = useMemo(() => {
    if (ask) return [] as string[];
    if (!query.trim()) return popularFor(tab, tabCategories[tab]).map((card) => card.href);
    if (!result) return [];
    return [
      ...result.products.map((product) => `/shop/${product.slug}`),
      ...result.categories.slice(0, 6).map((category) => categoryHref(category.slug)),
      ...result.pages.map((page) => page.href),
      shopHref(query),
    ];
  }, [ask, query, result, tab, tabCategories, shopHref]);

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!items.length) return;
      // -1 is the input itself; the cursor wraps through it.
      setActive((index) =>
        event.key === "ArrowDown" ? (index + 1 >= items.length ? -1 : index + 1) : index <= -1 ? items.length - 1 : index - 1,
      );
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (active >= 0 && items[active]) return go(items[active]);
      const q = query.trim();
      if (!q) return;
      if (QUESTION.test(q)) void askAi(q);
      else go(shopHref(q));
    }
  }

  // Clamp the keyboard cursor when the list changes, and keep it in view.
  useEffect(() => {
    setActive((index) => (index >= items.length ? -1 : index));
  }, [items.length]);
  useEffect(() => {
    if (active >= 0) document.querySelector<HTMLElement>('[role="dialog"][aria-label="Search"] [data-active]')?.scrollIntoView({ block: "nearest" });
  }, [active]);

  if (!mounted || !open) return null;

  const q = query.trim();
  let index = 0;
  const nextIndex = () => index++;

  return createPortal(
    <div className="fixed inset-x-0 bottom-0 z-[60]" style={{ top }} role="dialog" aria-modal="true" aria-label="Search">
      <button type="button" aria-label="Close search" tabIndex={-1} onClick={onClose} className="absolute inset-0 h-full w-full cursor-default bg-zinc-950/40 backdrop-blur-[2px]" />
      <div className="relative max-h-full overflow-y-auto border-b border-zinc-200 bg-white shadow-xl dark:border-zinc-800 dark:bg-zinc-950">
        <div className="mx-auto w-full max-w-[880px] px-4 pb-6 pt-4 sm:px-6 sm:pt-6">
          {/* Tabs */}
          <div role="tablist" aria-label="Search in" className="-mx-4 flex gap-1 overflow-x-auto px-4 sm:mx-0 sm:justify-center sm:gap-3 sm:px-0 [scrollbar-width:none]">
            {SEARCH_TABS.map((t) => {
              const TabIcon = TAB_ICONS[t.id];
              const selected = t.id === tab;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => {
                    setTab(t.id);
                    setAsk(null);
                    inputRef.current?.focus();
                  }}
                  className={`flex shrink-0 flex-col items-center gap-1 border-b-2 px-3 pb-2 pt-1 text-[13px] transition-colors sm:text-[14px] ${
                    selected
                      ? "border-zinc-900 font-semibold text-zinc-900 dark:border-zinc-100 dark:text-zinc-50"
                      : "border-transparent text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
                  }`}
                >
                  <TabIcon className="h-5 w-5" />
                  <span className="whitespace-nowrap">{t.label}</span>
                </button>
              );
            })}
          </div>

          {/* Search bar */}
          <form
            onSubmit={(event) => event.preventDefault()}
            className="mt-4 flex items-center gap-2 rounded-full border border-zinc-200 bg-white py-1.5 pl-4 pr-1.5 shadow-[0_2px_10px_rgba(0,0,0,0.06)] focus-within:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-900 dark:focus-within:border-zinc-500 sm:mt-5 sm:pl-5"
          >
            <Search className="h-5 w-5 shrink-0 text-zinc-500" aria-hidden />
            <input
              ref={inputRef}
              type="search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                if (ask && !ask.loading) setAsk(null);
              }}
              onKeyDown={onKeyDown}
              placeholder={listening ? "Listening…" : "Search products, or ask a question"}
              aria-label="Search products, or ask a question"
              aria-autocomplete="list"
              enterKeyHint="search"
              className="min-w-0 flex-1 bg-transparent py-2 text-[16px] text-zinc-900 outline-none placeholder:text-zinc-400 dark:text-zinc-100 [&::-webkit-search-cancel-button]:hidden"
            />
            {query && (
              <button type="button" aria-label="Clear search" onClick={() => { setQuery(""); setAsk(null); inputRef.current?.focus(); }} className="rounded-full p-1.5 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200">
                <X className="h-4 w-4" />
              </button>
            )}
            {canListen && (
              <button
                type="button"
                onClick={toggleMic}
                aria-label={listening ? "Stop listening" : "Search by voice"}
                aria-pressed={listening}
                className={`rounded-full p-2 transition-colors ${listening ? "animate-pulse bg-red-50 text-red-600 dark:bg-red-950/50 dark:text-red-400" : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"}`}
              >
                <Mic className="h-5 w-5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => void askAi()}
              disabled={ask?.loading}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-zinc-900 px-3.5 py-2.5 text-[14px] font-semibold text-white transition-colors hover:bg-zinc-800 disabled:opacity-70 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white sm:px-5"
            >
              <Sparkles className="h-4 w-4" />
              <span>Ask AI</span>
            </button>
          </form>

          {/* Body */}
          <div className="mt-5" aria-live="polite">
            {ask ? (
              <AskAnswer ask={ask} onGo={go} onRetry={() => void askAi(ask.question)} onBack={() => setAsk(null)} />
            ) : !q ? (
              <>
                <SectionLabel>{tab === "help" ? "Help" : "Popular"}</SectionLabel>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {popularFor(tab, tabCategories[tab]).map((card) => {
                    const i = nextIndex();
                    return <PopularTile key={card.href + card.title} card={card} active={i === active} onGo={go} />;
                  })}
                  {tab !== "all" && tab !== "help" && !tabCategories[tab] &&
                    Array.from({ length: 4 }, (_, i) => <div key={i} className="h-[74px] animate-pulse rounded-2xl bg-zinc-100 dark:bg-zinc-900" />)}
                </div>
              </>
            ) : (
              <Results
                query={q}
                result={result}
                loading={loading}
                active={active}
                nextIndex={nextIndex}
                onGo={go}
                allHref={shopHref(q)}
                onAsk={() => void askAi(q)}
              />
            )}
          </div>

          <p className="mt-5 hidden text-[13px] text-zinc-500 dark:text-zinc-400 sm:block">
            Tip: press <kbd className="mx-0.5 rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 font-mono text-[12px] dark:border-zinc-700 dark:bg-zinc-900">/</kbd> anywhere to search
            {canListen ? ", or tap the mic and just ask." : ", or ask a question and press Ask AI."}
          </p>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function popularFor(tab: SearchTabId, categories: CategoryCount[] | undefined): PopularCard[] {
  if (tab === "all" || tab === "help") return POPULAR[tab];
  return (categories ?? []).map((category) => ({
    href: categoryHref(category.slug),
    title: category.label,
    desc: `${category.count} product${category.count === 1 ? "" : "s"}`,
    icon: tab,
  }));
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <div className="mb-2.5 px-1 text-[12px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">{children}</div>;
}

function PopularTile({ card, active, onGo }: { card: PopularCard; active: boolean; onGo: (href: string) => void }) {
  const CardIcon = CARD_ICONS[card.icon] ?? Layers;
  return (
    <a
      href={card.href}
      onClick={(event) => {
        event.preventDefault();
        onGo(card.href);
      }}
      data-active={active || undefined}
      className="flex items-center gap-3.5 rounded-2xl border border-zinc-200 p-3.5 transition-colors hover:border-zinc-300 hover:bg-zinc-50 data-[active]:border-zinc-400 data-[active]:bg-zinc-50 dark:border-zinc-800 dark:hover:border-zinc-700 dark:hover:bg-zinc-900 dark:data-[active]:border-zinc-600 dark:data-[active]:bg-zinc-900"
    >
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
        <CardIcon className="h-5 w-5" />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[15px] font-medium text-zinc-900 dark:text-zinc-100">{card.title}</span>
        <span className="block truncate text-[13px] text-zinc-500 dark:text-zinc-400">{card.desc}</span>
      </span>
    </a>
  );
}

function ProductRow({ product, active, onGo }: { product: ProductHit; active: boolean; onGo: (href: string) => void }) {
  const href = `/shop/${product.slug}`;
  return (
    <a
      href={href}
      onClick={(event) => {
        event.preventDefault();
        onGo(href);
      }}
      data-active={active || undefined}
      className="flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-zinc-50 data-[active]:bg-zinc-100 dark:hover:bg-zinc-900 dark:data-[active]:bg-zinc-800"
    >
      <span className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-lg border border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900">
        {product.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={product.image} alt="" loading="lazy" className="h-full w-full object-cover" />
        ) : (
          <ImageIcon className="h-5 w-5 text-zinc-400" />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14.5px] font-medium text-zinc-900 dark:text-zinc-100">{product.name}</span>
        <span className="block truncate text-[12.5px] text-zinc-500 dark:text-zinc-400">
          {categoryLabel(product.category)}
          {product.tagline ? ` · ${product.tagline}` : ""}
        </span>
      </span>
      <ArrowRight className="h-4 w-4 shrink-0 text-zinc-300 dark:text-zinc-600" />
    </a>
  );
}

function Results({
  query,
  result,
  loading,
  active,
  nextIndex,
  onGo,
  allHref,
  onAsk,
}: {
  query: string;
  result: SearchResponse | null;
  loading: boolean;
  active: number;
  nextIndex: () => number;
  onGo: (href: string) => void;
  allHref: string;
  onAsk: () => void;
}) {
  if (!result) {
    return (
      <div className="space-y-2" aria-busy={loading}>
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="flex items-center gap-3 px-2 py-2">
            <div className="h-12 w-12 animate-pulse rounded-lg bg-zinc-100 dark:bg-zinc-900" />
            <div className="flex-1 space-y-2">
              <div className="h-3.5 w-1/2 animate-pulse rounded bg-zinc-100 dark:bg-zinc-900" />
              <div className="h-3 w-1/3 animate-pulse rounded bg-zinc-100 dark:bg-zinc-900" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  const nothing = !result.products.length && !result.pages.length;
  return (
    <div className={`space-y-5 transition-opacity ${loading ? "opacity-60" : ""}`}>
      {result.products.length > 0 && (
        <section>
          <SectionLabel>Products{result.total > result.products.length ? ` · ${result.total} matches` : ""}</SectionLabel>
          <div className="grid gap-x-3 sm:grid-cols-2">
            {result.products.map((product) => {
              const i = nextIndex();
              return <ProductRow key={product.slug} product={product} active={i === active} onGo={onGo} />;
            })}
          </div>
        </section>
      )}

      {result.categories.length > 0 && (
        <section>
          <SectionLabel>Categories</SectionLabel>
          <div className="flex flex-wrap gap-2">
            {result.categories.slice(0, 6).map((category) => {
              const i = nextIndex();
              const href = categoryHref(category.slug);
              return (
                <a
                  key={category.slug}
                  href={href}
                  onClick={(event) => {
                    event.preventDefault();
                    onGo(href);
                  }}
                  data-active={i === active || undefined}
                  className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 px-3 py-1.5 text-[13px] text-zinc-700 transition-colors hover:border-zinc-300 hover:bg-zinc-50 data-[active]:border-zinc-500 data-[active]:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-900 dark:data-[active]:bg-zinc-800"
                >
                  {category.label}
                  <span className="text-zinc-400">{category.count}</span>
                </a>
              );
            })}
          </div>
        </section>
      )}

      {result.pages.length > 0 && (
        <section>
          <SectionLabel>Pages</SectionLabel>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {result.pages.map((page) => {
              const i = nextIndex();
              return <PopularTile key={page.href + page.title} card={{ href: page.href, title: page.title, desc: page.desc, icon: page.icon }} active={i === active} onGo={onGo} />;
            })}
          </div>
        </section>
      )}

      {nothing && !loading && (
        <div className="rounded-2xl border border-dashed border-zinc-300 px-5 py-6 text-center dark:border-zinc-700">
          <p className="text-[15px] text-zinc-700 dark:text-zinc-300">No products match &ldquo;{query}&rdquo;.</p>
          <p className="mt-1 text-[13px] text-zinc-500">Try fewer words, or ask and we&apos;ll point you to the right thing.</p>
          <button type="button" onClick={onAsk} className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-zinc-900 px-4 py-2 text-[13.5px] font-semibold text-white dark:bg-zinc-100 dark:text-zinc-900">
            <Sparkles className="h-4 w-4" /> Ask AI
          </button>
        </div>
      )}

      {(() => {
        const i = nextIndex();
        return (
          <a
            href={allHref}
            onClick={(event) => {
              event.preventDefault();
              onGo(allHref);
            }}
            data-active={i === active || undefined}
            className="flex items-center justify-between rounded-xl border border-zinc-200 px-4 py-3 text-[14px] font-medium text-zinc-800 transition-colors hover:bg-zinc-50 data-[active]:border-zinc-500 data-[active]:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-900 dark:data-[active]:bg-zinc-800"
          >
            <span className="flex items-center gap-2">
              <Search className="h-4 w-4 text-zinc-500" />
              {result.total ? `See all ${result.total} results for “${query}” in the shop` : `Search the shop for “${query}”`}
            </span>
            <ArrowRight className="h-4 w-4 text-zinc-400" />
          </a>
        );
      })()}
    </div>
  );
}

function AskAnswer({
  ask,
  onGo,
  onRetry,
  onBack,
}: {
  ask: { question: string; loading: boolean; answer?: AskResponse; error?: string };
  onGo: (href: string) => void;
  onRetry: () => void;
  onBack: () => void;
}) {
  return (
    <div className="rounded-2xl border border-zinc-200 bg-zinc-50/60 p-4 dark:border-zinc-800 dark:bg-zinc-900/60 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900">
          <Sparkles className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] text-zinc-500 dark:text-zinc-400">&ldquo;{ask.question}&rdquo;</p>
          {ask.loading ? (
            <div className="mt-2 space-y-2" aria-busy="true">
              <div className="h-3.5 w-11/12 animate-pulse rounded bg-zinc-200 dark:bg-zinc-800" />
              <div className="h-3.5 w-9/12 animate-pulse rounded bg-zinc-200 dark:bg-zinc-800" />
              <div className="h-3.5 w-6/12 animate-pulse rounded bg-zinc-200 dark:bg-zinc-800" />
            </div>
          ) : ask.error ? (
            <div className="mt-2">
              <p className="text-[15px] text-zinc-800 dark:text-zinc-200">{ask.error}</p>
              <button type="button" onClick={onRetry} className="mt-2 text-[13.5px] font-medium text-zinc-900 underline underline-offset-2 dark:text-zinc-100">Try again</button>
            </div>
          ) : ask.answer ? (
            <>
              <p className="mt-1.5 whitespace-pre-line text-[15px] leading-relaxed text-zinc-900 dark:text-zinc-100">{ask.answer.answer}</p>
              {ask.answer.products.length > 0 && (
                <div className="mt-3 grid gap-x-3 sm:grid-cols-2">
                  {ask.answer.products.map((product) => (
                    <ProductRow key={product.slug} product={product} active={false} onGo={onGo} />
                  ))}
                </div>
              )}
              {ask.answer.links.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {ask.answer.links.map((link) => (
                    <button key={link.href + link.title} type="button" onClick={() => onGo(link.href)} className="inline-flex items-center gap-1.5 rounded-full border border-zinc-300 bg-white px-3 py-1.5 text-[13px] font-medium text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-900">
                      {link.title} <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  ))}
                </div>
              )}
              <p className="mt-3 flex items-center gap-1.5 text-[12px] text-zinc-500">
                <FileText className="h-3.5 w-3.5" /> AI answers can be wrong. Check the product page or contact us before you order.
              </p>
            </>
          ) : null}
        </div>
        <button type="button" onClick={onBack} aria-label="Back to search" className="rounded-full p-1.5 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200">
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
