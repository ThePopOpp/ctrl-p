"use client";

// The shop listing below the hero (components/shop/shop-hero.tsx): filter
// sidebar (a "Filters" drawer on mobile), search, view toggles, sort, the
// product grid and pagination. Products come from the server
// (components/shop/shop-data.ts); the category comes from the route; every
// other filter lives in the URL's query (components/shop/shop-filters.ts) and
// is updated with history.replaceState, so filtering never waits on the server
// and a filtered view can still be linked.

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { Grid3X3, List, Minus, Plus, Search, ShoppingCart, Table2, X } from "lucide-react";

import { CartProvider, lineKey, useCart } from "@/lib/cart/cart-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { isQuoteOnly } from "@/lib/products/quote-only";
import { categoryLabel, categoryTree, inCategory, resolveCategoryFilter, shopCategory } from "@/components/shop/shop-categories";
import {
  AVAIL_OPTIONS,
  PRODUCT_TYPES,
  SORT_OPTIONS,
  applyShopFilters,
  displayPrice,
  isConfigurable,
  parseShopFilters,
  shopFacets,
  shopFilterQuery,
  sortProducts,
  type ShopFilters,
  type ShopProduct,
  type SortKey,
  type ViewMode,
} from "@/components/shop/shop-filters";
import { ShopFilterDrawer, ShopFiltersPanel, type ActiveFilter } from "@/components/shop/shop-sidebar";
import { ProductFallbackArt } from "@/components/shop/product-fallback-art";
import { productPhoto } from "@/components/shop/shop-ranking";
import { cn } from "@/lib/utils";

type Product = ShopProduct;

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const PAGE_SIZE = 12;

/** Products whose card price is a starting price (options are chosen on the product page). */
function needsOptions(product: Product) {
  return isConfigurable(product) || product.category === "print" || isQuoteOnly(product.attributes);
}

/** "From $4.99" for configurable products, "$4.99" otherwise. */
function PriceTag({ product, price, size = "lg" }: { product: Product; price: number; size?: "lg" | "sm" }) {
  if (isQuoteOnly(product.attributes)) {
    return <span className={cn("whitespace-nowrap font-semibold", size === "lg" ? "text-sm" : "text-xs")}>Custom quote</span>;
  }
  return (
    <span className="whitespace-nowrap">
      {needsOptions(product) && <span className="mr-1 text-xs font-medium text-muted-foreground">From</span>}
      <span className={cn("font-bold leading-none tabular-nums", size === "lg" ? "text-lg" : "text-sm")}>{money.format(price)}</span>
    </span>
  );
}

// ─── Cart Widget ─────────────────────────────────────────────────────────────

function CartWidget() {
  const { items, itemCount, subtotal, removeItem, updateQuantity } = useCart();
  const [open, setOpen] = useState(false);

  if (!itemCount) return null;

  return (
    <div className="fixed bottom-6 right-6 z-50">
      {open && (
        <div className="mb-3 w-80 rounded-2xl border bg-card shadow-xl">
          <div className="flex items-center justify-between border-b px-4 py-3">
            <span className="font-semibold">Your cart</span>
            <button onClick={() => setOpen(false)} className="text-muted-foreground hover:text-foreground">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="max-h-64 overflow-y-auto p-3 space-y-2">
            {items.map((item) => (
              <div key={lineKey(item)} className="flex items-center gap-3 rounded-lg border bg-background/50 p-2">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{item.name}</div>
                  <div className="text-xs text-muted-foreground">{money.format(item.unit_price)} each</div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button onClick={() => updateQuantity(lineKey(item), item.quantity - 1)} disabled={item.lock_quantity} aria-disabled={item.lock_quantity} className="grid h-5 w-5 place-items-center rounded border text-xs hover:bg-accent">
                    <Minus className="h-3 w-3" />
                  </button>
                  <span className="w-5 text-center text-sm font-medium">{item.quantity}</span>
                  <button onClick={() => updateQuantity(lineKey(item), item.quantity + 1)} disabled={item.lock_quantity} aria-disabled={item.lock_quantity} className="grid h-5 w-5 place-items-center rounded border text-xs hover:bg-accent">
                    <Plus className="h-3 w-3" />
                  </button>
                </div>
                <div className="text-sm font-semibold">{money.format(item.unit_price * item.quantity)}</div>
                <button onClick={() => removeItem(lineKey(item))} className="text-muted-foreground hover:text-destructive">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
          <div className="border-t p-3 space-y-2">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Subtotal</span>
              <span className="font-semibold">{money.format(subtotal)}</span>
            </div>
            <Button className="w-full" asChild>
              <a href="/checkout">Proceed to checkout</a>
            </Button>
          </div>
        </div>
      )}
      <button
        onClick={() => setOpen(!open)}
        className="flex h-14 w-14 items-center justify-center rounded-full bg-primary shadow-lg text-primary-foreground hover:opacity-90 transition-opacity relative"
      >
        <ShoppingCart className="h-6 w-6" />
        <span className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-destructive text-[10px] font-bold text-destructive-foreground">
          {itemCount > 99 ? "99+" : itemCount}
        </span>
      </button>
    </div>
  );
}

// ─── Product Card ─────────────────────────────────────────────────────────────

function ProductCard({ product, view }: { product: Product; view: "grid" | "list" }) {
  const { addItem } = useCart();
  const [added, setAdded] = useState(false);
  const price = displayPrice(product);
  const imageUrl = productPhoto(product);
  const isOutOfStock = product.stock_status === "out_of_stock";
  // Matrix-priced products and quantity-pack products (business cards) need options chosen on the product page.
  const chooseOptions = needsOptions(product);
  const isOnSale = price < Number(product.base_price ?? 0);

  function handleAdd() {
    if (isOutOfStock) return;
    if (chooseOptions) {
      window.location.href = `/shop/${product.slug}`;
      return;
    }
    addItem({ product_id: product.id, name: product.name, sku: product.sku, unit_price: price, image: imageUrl });
    setAdded(true);
    setTimeout(() => setAdded(false), 1800);
  }

  if (view === "list") {
    return (
      <Card className={cn("relative overflow-hidden transition-shadow hover:shadow-md", isOutOfStock && "opacity-60")}>
        <div className="flex gap-4 p-4">
          <div className="relative h-24 w-32 shrink-0 overflow-hidden rounded-lg bg-secondary/30">
            {imageUrl ? (
              <img src={imageUrl} alt={product.name} className="h-full w-full object-cover" />
            ) : (
              <ProductFallbackArt category={product.category} size="thumb" />
            )}
            {isOnSale && (
              <div className="absolute right-1 top-1">
                <Badge className="bg-destructive text-destructive-foreground text-[10px] px-1 border-0">Sale</Badge>
              </div>
            )}
          </div>
          <div className="flex flex-1 flex-col justify-between min-w-0">
            <div>
              <div className="mb-0.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{categoryLabel(shopCategory(product.category))}</div>
              <a href={`/shop/${product.slug}`} className="font-semibold hover:underline underline-offset-2 leading-tight after:absolute after:inset-0 after:content-['']">
                {product.name}
              </a>
              {product.tagline && <div className="mt-0.5 text-sm text-muted-foreground line-clamp-1">{product.tagline}</div>}
            </div>
            <div className="flex items-center justify-between gap-4 mt-2">
              <div>
                <PriceTag product={product} price={price} />
                {isOnSale && (
                  <span className="ml-2 text-sm text-muted-foreground line-through">{money.format(Number(product.base_price))}</span>
                )}
              </div>
              <Button size="sm" onClick={handleAdd} disabled={isOutOfStock} className={cn("relative z-10 shrink-0 transition-all", added && "bg-emerald-600 text-white")}>
                {added ? "Added!" : isOutOfStock ? "Out of stock" : chooseOptions ? (isQuoteOnly(product.attributes) ? "Get a quote" : "Choose options") : <><Plus className="mr-1 h-3.5 w-3.5" />Add</>}
              </Button>
            </div>
          </div>
        </div>
      </Card>
    );
  }

  return (
    <Card className={cn("group relative overflow-hidden transition-shadow hover:shadow-md", isOutOfStock && "opacity-60")}>
      <div className="relative aspect-[4/3] overflow-hidden bg-secondary/30">
        {imageUrl ? (
          <img
            src={imageUrl}
            alt={product.name}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <ProductFallbackArt category={product.category} />
        )}
        {product.featured && (
          <div className="absolute left-2 top-2">
            <Badge className="bg-emerald-500 text-white text-xs border-0 shadow-sm">Best Seller</Badge>
          </div>
        )}
        {isOnSale && (
          <div className="absolute right-2 top-2">
            <Badge className="bg-destructive text-destructive-foreground text-xs border-0">Sale</Badge>
          </div>
        )}
        {isOutOfStock && (
          <div className="absolute inset-0 flex items-center justify-center bg-background/60">
            <span className="rounded-full bg-background px-3 py-1 text-xs font-medium text-muted-foreground">Out of stock</span>
          </div>
        )}
      </div>
      <CardContent className="p-4">
        <div className="mb-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{categoryLabel(shopCategory(product.category))}</div>
        <a href={`/shop/${product.slug}`} className="mb-1 block font-semibold leading-tight hover:underline underline-offset-2 after:absolute after:inset-0 after:content-['']">
          {product.name}
        </a>
        {product.tagline && <div className="mb-3 text-sm text-muted-foreground line-clamp-2">{product.tagline}</div>}
        <div className="flex items-end justify-between gap-2">
          <div>
            <PriceTag product={product} price={price} />
            {isOnSale && (
              <div className="text-xs text-muted-foreground line-through">{money.format(Number(product.base_price))}</div>
            )}
          </div>
          <Button
            size="sm"
            onClick={handleAdd}
            disabled={isOutOfStock}
            className={cn("relative z-10 shrink-0 transition-all", added && "bg-emerald-600 text-white")}
          >
            {added ? "Added!" : isOutOfStock ? "Out of stock" : chooseOptions ? (isQuoteOnly(product.attributes) ? "Get a quote" : "Choose options") : <><Plus className="mr-1 h-3.5 w-3.5" />Add to cart</>}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

// ─── Pagination ───────────────────────────────────────────────────────────────

function Pagination({
  page,
  totalPages,
  total,
  pageSize,
  onChange,
}: {
  page: number;
  totalPages: number;
  total: number;
  pageSize: number;
  onChange: (p: number) => void;
}) {
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);

  const pages = useMemo<(number | "...")[]>(() => {
    if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1);
    const arr: (number | "...")[] = [1];
    if (page > 3) arr.push("...");
    for (let i = Math.max(2, page - 1); i <= Math.min(totalPages - 1, page + 1); i++) arr.push(i);
    if (page < totalPages - 2) arr.push("...");
    arr.push(totalPages);
    return arr;
  }, [page, totalPages]);

  if (totalPages <= 1) return null;

  return (
    <div className="mt-10 flex flex-col items-center gap-3">
      <p className="text-sm text-muted-foreground">
        Showing <span className="font-medium text-foreground">{from}–{to}</span> of{" "}
        <span className="font-medium text-foreground">{total}</span> products
      </p>
      <div className="flex items-center gap-1">
        <button
          onClick={() => onChange(page - 1)}
          disabled={page === 1}
          className="flex h-8 w-8 items-center justify-center rounded border text-sm disabled:opacity-40 disabled:cursor-not-allowed hover:bg-accent"
        >
          ‹
        </button>
        {pages.map((p, i) =>
          p === "..." ? (
            <span key={`e-${i}`} className="flex h-8 w-8 items-center justify-center text-sm text-muted-foreground">…</span>
          ) : (
            <button
              key={p}
              onClick={() => onChange(p as number)}
              className={cn(
                "flex h-8 w-8 items-center justify-center rounded border text-sm transition-colors",
                page === p ? "border-primary bg-primary text-primary-foreground" : "hover:bg-accent"
              )}
            >
              {p}
            </button>
          )
        )}
        <button
          onClick={() => onChange(page + 1)}
          disabled={page === totalPages}
          className="flex h-8 w-8 items-center justify-center rounded border text-sm disabled:opacity-40 disabled:cursor-not-allowed hover:bg-accent"
        >
          ›
        </button>
      </div>
    </div>
  );
}

// ─── Main Shop Content ────────────────────────────────────────────────────────

const STOCK_LABEL: Record<string, string> = { in_stock: "In stock", same_day: "Same day", out_of_stock: "Out of stock" };

function ShopContent({ products, categoryKey }: { products: Product[] | null; categoryKey: string }) {
  const params = useSearchParams();
  const pathname = usePathname();
  const filters = useMemo(() => parseShopFilters(params), [params]);

  // The search box filters as you type; the URL catches up a moment later.
  const [search, setSearch] = useState(filters.q);
  const urlQ = useRef(filters.q);
  useEffect(() => {
    // A new search from the header panel, or back/forward, while on this page.
    if (filters.q !== urlQ.current) {
      urlQ.current = filters.q;
      setSearch(filters.q);
    }
  }, [filters.q]);

  const catalog = useMemo(() => products ?? [], [products]);
  const catFilter = useMemo(() => resolveCategoryFilter(categoryKey), [categoryKey]);
  const tree = useMemo(() => categoryTree(catalog.map((p) => p.category)), [catalog]);
  const inScope = useMemo(() => catalog.filter((p) => inCategory(catFilter, p.category)), [catalog, catFilter]);
  const facets = useMemo(() => shopFacets(inScope), [inScope]);
  const live = useMemo<ShopFilters>(() => ({ ...filters, q: search.trim() }), [filters, search]);
  const filtered = useMemo(() => applyShopFilters(inScope, catFilter, live), [inScope, catFilter, live]);
  const sorted = useMemo(() => sortProducts(filtered, filters.sort), [filtered, filters.sort]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const page = Math.min(filters.page, totalPages);
  const pageProducts = sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const viewMode = filters.view;

  /** Put filters in the URL without a server round trip (Next keeps useSearchParams in sync). */
  const writeUrl = useCallback(
    (next: ShopFilters, mode: "replace" | "push" = "replace") => {
      urlQ.current = next.q;
      const qs = shopFilterQuery(next);
      const url = `${pathname}${qs ? `?${qs}` : ""}`;
      if (mode === "push") window.history.pushState(null, "", url);
      else window.history.replaceState(null, "", url);
    },
    [pathname],
  );

  useEffect(() => {
    const q = search.trim();
    if (q === filters.q) return;
    const t = setTimeout(() => writeUrl({ ...filters, q, page: 1 }), 300);
    return () => clearTimeout(t);
  }, [search, filters, writeUrl]);

  const update = (patch: Partial<ShopFilters>) => writeUrl({ ...live, page: 1, ...patch });

  function goToPage(p: number) {
    writeUrl({ ...live, page: p }, "push");
    document.getElementById("products")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function clearAllFilters() {
    setSearch("");
    writeUrl({ q: "", types: [], avail: [], materials: [], maxPrice: null, sort: filters.sort, view: filters.view, page: 1 });
  }

  const activeFilters: ActiveFilter[] = [];
  if (live.q) activeFilters.push({ key: "q", label: `“${live.q}”`, clear: () => { setSearch(""); update({ q: "" }); } });
  for (const t of live.types) {
    activeFilters.push({ key: `type-${t}`, label: PRODUCT_TYPES.find((o) => o.value === t)?.label ?? t, clear: () => update({ types: live.types.filter((x) => x !== t) }) });
  }
  for (const a of live.avail) {
    activeFilters.push({ key: `avail-${a}`, label: AVAIL_OPTIONS.find((o) => o.value === a)?.label ?? a, clear: () => update({ avail: live.avail.filter((x) => x !== a) }) });
  }
  if (live.maxPrice !== null) {
    activeFilters.push({ key: "max", label: `Under ${money.format(live.maxPrice)}`, clear: () => update({ maxPrice: null }) });
  }
  for (const m of live.materials) {
    activeFilters.push({ key: `mat-${m}`, label: m.charAt(0).toUpperCase() + m.slice(1), clear: () => update({ materials: live.materials.filter((x) => x !== m) }) });
  }

  const panel = {
    tree,
    total: catalog.length,
    current: catFilter,
    facets,
    filters: live,
    linkQuery: shopFilterQuery({ ...live, page: 1 }),
    active: activeFilters,
    onChange: update,
    onClear: clearAllFilters,
  };

  const from = sorted.length === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const to = Math.min(page * PAGE_SIZE, sorted.length);

  return (
    <div id="products" className="scroll-mt-20 bg-white text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <div className="mx-auto w-full max-w-[1280px] px-6 pb-16 pt-8 lg:pt-10">
        <h2 className="sr-only">{catFilter.heading}</h2>
        <div className="flex gap-10">
          {/* ── Sidebar (desktop) ─────────────────────────── */}
          <aside aria-label="Product filters" className="hidden w-64 shrink-0 lg:block">
            <div className="sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto overscroll-contain pb-6 pr-2 [scrollbar-width:thin]">
              <ShopFiltersPanel {...panel} />
            </div>
          </aside>

          {/* ── Main content ───────────────────────────────── */}
          <div className="min-w-0 flex-1">
            {/* Toolbar */}
            <div className="mb-5 flex flex-wrap items-center gap-2">
              <ShopFilterDrawer {...panel} resultCount={sorted.length} />

              <div className="relative min-w-[12rem] flex-1 sm:max-w-xs">
                <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="search"
                  aria-label="Search products"
                  placeholder="Search products…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="h-9 w-full rounded-lg border bg-background pl-9 pr-3 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                />
              </div>

              {products && (
                <p className="hidden text-sm text-muted-foreground xl:block" aria-live="polite">
                  Showing <span className="font-medium text-foreground">{from}–{to}</span> of{" "}
                  <span className="font-medium text-foreground">{sorted.length}</span>
                </p>
              )}

              <div className="ml-auto flex items-center gap-2">
                {/* View toggle */}
                <div className="flex overflow-hidden rounded-lg border" role="group" aria-label="View">
                  {([
                    ["grid", "Grid view", Grid3X3],
                    ["list", "List view", List],
                    ["table", "Table view", Table2],
                  ] as [ViewMode, string, typeof Grid3X3][]).map(([mode, label, Icon], i) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => writeUrl({ ...live, view: mode })}
                      aria-label={label}
                      aria-pressed={viewMode === mode}
                      className={cn(
                        "flex h-9 w-9 items-center justify-center transition-colors",
                        i > 0 && "border-l",
                        viewMode === mode ? "bg-primary text-primary-foreground" : "hover:bg-accent",
                      )}
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </button>
                  ))}
                </div>

                {/* Sort */}
                <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                  <span className="hidden sm:inline" aria-hidden>Sort by:</span>
                  <Select value={filters.sort} onValueChange={(v) => update({ sort: v as SortKey })}>
                    <SelectTrigger aria-label="Sort by" className="h-9 w-[168px] rounded-lg bg-background text-sm text-foreground">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent align="end">
                      {SORT_OPTIONS.map((o) => (
                        <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>

            {/* Active filter chips (the sidebar lists them on desktop) */}
            {activeFilters.length > 0 && (
              <div className="mb-4 flex flex-wrap items-center gap-1.5 lg:hidden">
                {activeFilters.map(({ key, label, clear }) => (
                  <button
                    key={key}
                    type="button"
                    onClick={clear}
                    aria-label={`Remove filter ${label}`}
                    className="flex items-center gap-1 rounded-full border bg-secondary px-2.5 py-0.5 text-xs font-medium"
                  >
                    {label} <X aria-hidden className="h-3 w-3" />
                  </button>
                ))}
                <button type="button" onClick={clearAllFilters} className="text-xs text-muted-foreground underline underline-offset-2">
                  Clear all
                </button>
              </div>
            )}

            {/* Error */}
            {!products && (
              <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">Could not load products. Please refresh the page.</div>
            )}

            {/* Products */}
            {products && (
              <>
                {pageProducts.length ? (
                  viewMode === "table" ? (
                    <div className="rounded-xl border overflow-hidden">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b bg-secondary/40 text-left text-xs font-medium text-muted-foreground uppercase tracking-wide">
                            <th className="px-4 py-3">Product</th>
                            <th className="px-4 py-3 hidden sm:table-cell">Category</th>
                            <th className="px-4 py-3 hidden md:table-cell">Availability</th>
                            <th className="px-4 py-3 text-right">Price</th>
                            <th className="px-4 py-3"><span className="sr-only">Link</span></th>
                          </tr>
                        </thead>
                        <tbody className="divide-y">
                          {pageProducts.map((product) => {
                            const price = displayPrice(product);
                            const imageUrl = productPhoto(product);
                            const stock = product.stock_status ?? "in_stock";
                            return (
                              <tr key={product.id} className="hover:bg-accent/30 transition-colors">
                                <td className="px-4 py-3">
                                  <a href={`/shop/${product.slug}`} className="flex items-center gap-3 group">
                                    <div className="h-10 w-10 shrink-0 rounded-lg overflow-hidden bg-secondary/40">
                                      {imageUrl
                                        ? <img src={imageUrl} alt={product.name} className="h-full w-full object-cover" />
                                        : <ProductFallbackArt category={product.category} size="thumb" />}
                                    </div>
                                    <div>
                                      <div className="font-medium group-hover:underline underline-offset-2 line-clamp-1">{product.name}</div>
                                      {product.tagline && <div className="text-xs text-muted-foreground line-clamp-1">{product.tagline}</div>}
                                    </div>
                                  </a>
                                </td>
                                <td className="px-4 py-3 hidden sm:table-cell text-muted-foreground">{categoryLabel(shopCategory(product.category))}</td>
                                <td className="px-4 py-3 hidden md:table-cell">
                                  <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium",
                                    stock === "in_stock" ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400" :
                                    stock === "same_day" ? "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400" :
                                    "bg-secondary text-muted-foreground")}>
                                    {STOCK_LABEL[stock] ?? "Made to order"}
                                  </span>
                                </td>
                                <td className={cn("px-4 py-3 text-right whitespace-nowrap", price < Number(product.base_price ?? 0) && "text-destructive")}>
                                  {price ? <PriceTag product={product} price={price} size="sm" /> : "—"}
                                </td>
                                <td className="px-4 py-3 text-right">
                                  <a href={`/shop/${product.slug}`} className="text-xs font-medium text-primary hover:underline underline-offset-2">View →</a>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                  <div className={cn("grid gap-5", viewMode === "grid" ? "sm:grid-cols-2 xl:grid-cols-3" : "grid-cols-1")}>
                    {pageProducts.map((product) => (
                      <ProductCard key={product.id} product={product} view={viewMode === "list" ? "list" : "grid"} />
                    ))}
                  </div>
                  )
                ) : (
                  <div className="py-16 text-center text-muted-foreground">
                    <div className="mb-2 text-4xl">🛒</div>
                    <div className="font-medium">No products found</div>
                    <div className="mt-1 text-sm">Try different filters or search terms.</div>
                    {activeFilters.length > 0 && (
                      <Button variant="outline" size="sm" onClick={clearAllFilters} className="mt-4">
                        Clear all filters
                      </Button>
                    )}
                  </div>
                )}

                <Pagination page={page} totalPages={totalPages} total={sorted.length} pageSize={PAGE_SIZE} onChange={goToPage} />
              </>
            )}
          </div>
        </div>
      </div>

      <CartWidget />
    </div>
  );
}

// ─── Export ───────────────────────────────────────────────────────────────────

function ListingSkeleton() {
  return (
    <div className="bg-white dark:bg-zinc-950">
      <div className="mx-auto flex w-full max-w-[1280px] gap-10 px-6 pb-16 pt-8 lg:pt-10">
        <div className="hidden w-64 shrink-0 space-y-3 lg:block">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-8 animate-pulse rounded-lg bg-secondary" />
          ))}
        </div>
        <div className="grid flex-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-64 animate-pulse rounded-xl bg-secondary" />
          ))}
        </div>
      </div>
    </div>
  );
}

/** The listing for /shop (categoryKey "all") and /shop/category/<key>. */
export function ShopPage({ products, categoryKey = "all" }: { products: ShopProduct[] | null; categoryKey?: string }) {
  return (
    <CartProvider>
      <Suspense fallback={<ListingSkeleton />}>
        <ShopContent products={products} categoryKey={categoryKey} />
      </Suspense>
    </CartProvider>
  );
}
