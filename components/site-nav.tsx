"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ComponentType, type FocusEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";
import {
  ArrowRight,
  ChevronDown,
  Flag,
  Grid2x2,
  IdCard,
  Image as ImageIcon,
  MapPin,
  Menu,
  MessageSquareText,
  Moon,
  PenTool,
  Presentation,
  Search,
  Shirt,
  ShoppingCart,
  Signpost,
  Sparkles,
  Store,
  Sun,
  Truck,
  Wrench,
  X,
} from "lucide-react";

import { DownloadAppButton } from "@/components/pwa/download-app-button";
import { isTypingTarget, SiteSearchPanel } from "@/components/site-search";

const CART_KEY = "ctrlp_cart";

function readCartCount(): number {
  try {
    const raw = localStorage.getItem(CART_KEY);
    if (!raw) return 0;
    const items = JSON.parse(raw) as Array<{ quantity: number }>;
    return items.reduce((s, i) => s + (i.quantity || 0), 0);
  } catch {
    return 0;
  }
}

/** A banner with grommets, drawn to match lucide's 24px / 2px-stroke icons. */
function BannerIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2" y="6" width="20" height="12" rx="1.5" />
      <circle cx="5.5" cy="9.5" r="0.75" />
      <circle cx="18.5" cy="9.5" r="0.75" />
      <circle cx="5.5" cy="14.5" r="0.75" />
      <circle cx="18.5" cy="14.5" r="0.75" />
    </svg>
  );
}

function DiscoverIcon({ name }: { name: string }) {
  if (name === "file")
    return (
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
        <polyline points="14 2 14 8 20 8" />
      </svg>
    );
  if (name === "book")
    return (
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 19.5A2.5 2.5 0 016.5 17H20" /><path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z" />
      </svg>
    );
  if (name === "edit")
    return (
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7" /><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z" />
      </svg>
    );
  if (name === "user")
    return (
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="8" r="4" /><path d="M6 21v-2a4 4 0 014-4h4a4 4 0 014 4v2" />
      </svg>
    );
  if (name === "team")
    return (
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 14C13.6569 14 15 12.6569 15 11C15 9.34315 13.6569 8 12 8C10.3431 8 9 9.34315 9 11C9 12.6569 10.3431 14 12 14ZM12 14C11.071 14 10.6065 14 10.2178 14.0616C8.07837 14.4004 6.40042 16.0784 6.06156 18.2178C6.03792 18.3671 6.02336 18.5275 6.01439 18.7212C7.60493 20.1386 9.70187 21 12 21M12 14C12.929 14 13.3935 14 13.7822 14.0616C15.9216 14.4004 17.5996 16.0784 17.9384 18.2178C17.9621 18.3671 17.9766 18.5275 17.9856 18.7212C16.3951 20.1386 14.2981 21 12 21M12 21C16.9706 21 21 16.9706 21 12C21 7.02944 16.9706 3 12 3C7.02944 3 3 7.02944 3 12C3 16.9706 7.02944 21 12 21Z" />
      </svg>
    );
  if (name === "clock")
    return (
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" />
      </svg>
    );
  if (name === "services")
    return (
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M18 3a3 3 0 00-3 3v12a3 3 0 003 3 3 3 0 003-3 3 3 0 00-3-3H6a3 3 0 00-3 3 3 3 0 003 3h12a3 3 0 003-3V6a3 3 0 00-3-3z" />
      </svg>
    );
  if (name === "support")
    return (
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M23 7l-7 5 7 5V7z" /><rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
      </svg>
    );
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="4" width="20" height="16" rx="2" /><path d="m22 7-10 5L2 7" />
    </svg>
  );
}

/** Fired on window to open the nav's search / Ask AI panel (the help FAB uses it). */
export const OPEN_SEARCH_EVENT = "ctrlp:open-search";

type NavIcon = ComponentType<{ className?: string }>;

// Shop departments. The keys are the department keys of
// components/shop/shop-categories.ts (DEPARTMENTS): /shop?category=<key> opens
// that department's tab. "trade-show-booths" is a raw product category, which
// the shop resolves to its sub-category chip inside Displays & Stands.
const SHOP_CATEGORIES: { href: string; title: string; icon: NavIcon }[] = [
  { href: "/shop?category=signage", title: "Signs", icon: Signpost },
  { href: "/shop?category=banners", title: "Banners", icon: BannerIcon },
  { href: "/shop?category=displays", title: "Displays & Stands", icon: Presentation },
  { href: "/shop?category=trade-show-booths", title: "Trade Show Booths", icon: Store },
  { href: "/shop?category=flags", title: "Flags", icon: Flag },
  { href: "/shop?category=graphics", title: "Window, Wall & Floor", icon: Grid2x2 },
  { href: "/shop?category=wall-art", title: "Wall Art & Posters", icon: ImageIcon },
  { href: "/shop?category=print", title: "Business Cards", icon: IdCard },
  { href: "/shop?category=custom-merch", title: "Apparel & Merch", icon: Shirt },
  { href: "/shop?category=hardware", title: "Hardware & Supplies", icon: Wrench },
];

type MenuId = "shop" | "discover";

const MENU_PANEL =
  "absolute top-full left-0 z-50 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-2 shadow-xl motion-reduce:transition-none";
// Visibility flips at once on open (so focus can move in) and after the fade on close.
const MENU_PANEL_OPEN = "visible opacity-100 translate-y-0 [transition:opacity_150ms,transform_150ms,visibility_0s]";
const MENU_PANEL_CLOSED = "invisible pointer-events-none opacity-0 -translate-y-1 [transition:opacity_150ms,transform_150ms,visibility_0s_linear_150ms]";
/** Icon tile in a menu row; turns brand lime while its row is hovered or focused. */
const MENU_TILE =
  "flex items-center justify-center rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 shrink-0 transition-colors group-hover/item:bg-brand-lime group-hover/item:text-zinc-900 group-focus-visible/item:bg-brand-lime group-focus-visible/item:text-zinc-900";
const MENU_ROW =
  "group/item flex rounded-md hover:bg-zinc-50 dark:hover:bg-zinc-800/80 focus-visible:bg-zinc-50 dark:focus-visible:bg-zinc-800/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 dark:focus-visible:ring-zinc-100 transition-colors";

const DISCOVER_RESOURCES = [
  { href: "/templates", icon: "file", title: "Templates", desc: "Designed for quick edits" },
  { href: "/resources", icon: "book", title: "Resources", desc: "Prep guides & downloads" },
  { href: "/blog", icon: "edit", title: "Blog", desc: "Trends, tips, and stories" },
];
const DISCOVER_COMPANY = [
  { href: "/about", icon: "user", title: "About", desc: "Learn about our company" },
  { href: "/team", icon: "team", title: "Team", desc: "Meet our talented team" },
  { href: "/mission", icon: "clock", title: "Mission", desc: "Our values and vision" },
];
const DISCOVER_SUPPORT = [
  { href: "/contact", icon: "services", title: "Services", desc: "What we offer" },
  { href: "/faq", icon: "support", title: "Support", desc: "Help and guidance" },
  { href: "/contact", icon: "contact", title: "Contact", desc: "Talk with our team" },
];
const DISCOVER_COLUMNS = [
  { heading: "Resources", items: DISCOVER_RESOURCES },
  { heading: "Company", items: DISCOVER_COMPANY },
  { heading: "Support", items: DISCOVER_SUPPORT },
];

export function SiteNav() {
  const [cartCount, setCartCount] = useState(0);
  const [isDark, setIsDark] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [menu, setMenu] = useState<MenuId | null>(null);
  const [mobileShopOpen, setMobileShopOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const shopTriggerRef = useRef<HTMLButtonElement>(null);
  const discoverTriggerRef = useRef<HTMLButtonElement>(null);
  const closeTimer = useRef<number | undefined>(undefined);
  /** How the open menu was opened: a click keeps it open until clicked again. */
  const openedBy = useRef<"hover" | "click">("hover");

  // Other parts of the page (the help FAB) can open the search / Ask AI panel.
  useEffect(() => {
    const open = () => {
      setMenu(null);
      setMobileOpen(false);
      setSearchOpen(true);
    };
    window.addEventListener(OPEN_SEARCH_EVENT, open);
    return () => window.removeEventListener(OPEN_SEARCH_EVENT, open);
  }, []);

  useEffect(() => () => window.clearTimeout(closeTimer.current), []);

  function hoverOpen(id: MenuId) {
    window.clearTimeout(closeTimer.current);
    setMenu((current) => {
      if (current !== id) openedBy.current = "hover";
      return id;
    });
  }

  function hoverClose() {
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setMenu(null), 140);
  }

  function toggleMenu(id: MenuId) {
    window.clearTimeout(closeTimer.current);
    if (menu === id && openedBy.current === "click") {
      setMenu(null);
      return;
    }
    openedBy.current = "click";
    setMenu(id);
  }

  /** Esc closes the menu and returns focus to its toggle; tabbing out closes it. */
  function menuKeyDown(id: MenuId) {
    return (e: ReactKeyboardEvent<HTMLDivElement>) => {
      if (e.key !== "Escape" || menu !== id) return;
      e.stopPropagation();
      setMenu(null);
      (id === "shop" ? shopTriggerRef : discoverTriggerRef).current?.focus();
    };
  }

  function menuBlur(id: MenuId) {
    return (e: FocusEvent<HTMLDivElement>) => {
      if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
      setMenu((current) => (current === id ? null : current));
    };
  }

  /** Following a link inside a menu closes it. */
  function closeOnLink(e: { target: EventTarget }) {
    if ((e.target as HTMLElement).closest("a")) setMenu(null);
  }

  useEffect(() => {
    setIsDark(document.documentElement.classList.contains("dark"));
    setCartCount(readCartCount());
    const interval = setInterval(() => setCartCount(readCartCount()), 500);
    const onStorage = () => setCartCount(readCartCount());
    window.addEventListener("storage", onStorage);
    return () => {
      clearInterval(interval);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((open) => !open);
        return;
      }
      if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey && !isTypingTarget(e.target)) {
        e.preventDefault();
        setSearchOpen(true);
        return;
      }
      if (e.key === "Escape") setSearchOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function toggleDark() {
    const next = !isDark;
    setIsDark(next);
    document.documentElement.classList.toggle("dark", next);
    try { localStorage.setItem("cp-theme", next ? "dark" : "light"); } catch {}
  }

  return (
    <>
      <SiteSearchPanel open={searchOpen} onClose={() => setSearchOpen(false)} anchorRef={headerRef} />

      {/* Announcement bar */}
      <div className="w-full bg-zinc-900 text-zinc-50 text-[12.5px] py-2 px-4 text-center">
        <div className="flex items-center justify-center gap-3 flex-wrap">
          <span className="hidden sm:flex items-center gap-1.5">
            <MapPin className="h-3 w-3" />
            Made in Chandler, Arizona
          </span>
          <span className="hidden sm:inline opacity-30">·</span>
          <span className="flex items-center gap-1.5">
            <Truck className="h-3 w-3" />
            Free shipping on orders over $75
          </span>
          <span className="opacity-30">·</span>
          <a href="/resources" className="underline underline-offset-2 hover:text-white">Resources &amp; file prep guides</a>
        </div>
      </div>

      {/* Sticky header */}
      <header ref={headerRef} className="sticky top-0 z-30 bg-white/80 dark:bg-zinc-950/90 backdrop-blur-md border-b border-zinc-200 dark:border-zinc-800">
        <div className="max-w-[1280px] mx-auto px-6">
          <div className="flex items-center justify-between h-16">

            {/* Logo + Desktop Nav */}
            <div className="flex items-center gap-6 lg:gap-8 min-w-0">
              <Link href="/" className="flex items-center shrink-0">
                <img src="/logos/logo-light-lime.svg" alt="ControlP.io" className="h-8 w-auto dark:hidden" />
                <img src="/logos/logo-darkgreen-lime.svg" alt="ControlP.io" className="hidden h-8 w-auto dark:block" />
              </Link>

              <nav className="hidden lg:flex items-center gap-1 text-[14px]">
                {/* Shop mega menu: categories in two columns + a call-to-action column */}
                <div
                  className="relative"
                  onMouseEnter={() => hoverOpen("shop")}
                  onMouseLeave={hoverClose}
                  onKeyDown={menuKeyDown("shop")}
                  onBlur={menuBlur("shop")}
                >
                  <div className={`flex items-center rounded-md text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors ${menu === "shop" ? "bg-zinc-100 dark:bg-zinc-800" : ""}`}>
                    <Link href="/shop" className="rounded-l-md py-2 pl-3 pr-1 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 dark:focus-visible:ring-zinc-100">
                      Shop
                    </Link>
                    <button
                      ref={shopTriggerRef}
                      type="button"
                      aria-label="Shop categories"
                      aria-haspopup="true"
                      aria-expanded={menu === "shop"}
                      aria-controls="nav-shop-menu"
                      onClick={() => toggleMenu("shop")}
                      className="rounded-r-md py-2 pl-0.5 pr-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 dark:focus-visible:ring-zinc-100"
                    >
                      <ChevronDown className={`h-3.5 w-3.5 transition-transform motion-reduce:transition-none ${menu === "shop" ? "rotate-180" : ""}`} />
                    </button>
                  </div>
                  <div
                    id="nav-shop-menu"
                    onClick={closeOnLink}
                    className={`${MENU_PANEL} grid w-[724px] grid-cols-[1fr_1fr_236px] gap-2 ${menu === "shop" ? MENU_PANEL_OPEN : MENU_PANEL_CLOSED}`}
                  >
                    <div className="col-span-2 flex flex-col">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 px-3 pt-2 pb-1">Shop by category</div>
                      <ul className="grid grid-cols-2 gap-0.5">
                        {SHOP_CATEGORIES.map((item) => (
                          <li key={item.href}>
                            <Link href={item.href} className={`${MENU_ROW} items-center gap-3 px-3 py-2`}>
                              <span className={`${MENU_TILE} h-8 w-8`}>
                                <item.icon className="h-4 w-4" />
                              </span>
                              <span className="whitespace-nowrap text-[13.5px] font-semibold text-zinc-900 dark:text-zinc-100">{item.title}</span>
                            </Link>
                          </li>
                        ))}
                      </ul>
                      <div className="mx-3 mt-auto border-t border-zinc-100 dark:border-zinc-800 pt-2.5 pb-1.5">
                        <Link href="/shop" className="group/all inline-flex items-center gap-1.5 rounded-md text-[13px] font-semibold text-zinc-900 dark:text-zinc-100 hover:underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 dark:focus-visible:ring-zinc-100">
                          All products
                          <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover/all:translate-x-0.5 motion-reduce:transition-none" />
                        </Link>
                      </div>
                    </div>

                    {/* Call to action column */}
                    <div className="flex flex-col gap-2">
                      <a
                        href="/designer.html"
                        className="group/dcta flex flex-1 flex-col rounded-lg bg-zinc-900 dark:bg-zinc-800 p-4 text-white transition-colors hover:bg-zinc-800 dark:hover:bg-zinc-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime"
                      >
                        <div className="grid h-10 w-10 place-items-center rounded-lg bg-brand-lime text-zinc-900">
                          <PenTool className="h-5 w-5" />
                        </div>
                        <div className="mt-3 text-[14px] font-semibold">Design it online</div>
                        <div className="mt-1 text-[12.5px] leading-snug text-zinc-300">
                          Upload your art or start from a template, see a live proof, then order.
                        </div>
                        <div className="mt-auto flex items-center gap-1.5 pt-3 text-[12.5px] font-semibold text-brand-lime">
                          Open the designer
                          <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover/dcta:translate-x-0.5 motion-reduce:transition-none" />
                        </div>
                      </a>
                      <Link href="/contact" className={`${MENU_ROW} items-center gap-3 border border-zinc-200 dark:border-zinc-800 p-3`}>
                        <span className={`${MENU_TILE} h-8 w-8`}>
                          <MessageSquareText className="h-4 w-4" />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-[13px] font-semibold text-zinc-900 dark:text-zinc-100">Need a quote?</span>
                          <span className="block text-[12px] text-zinc-500">Custom sizes, bulk &amp; installs</span>
                        </span>
                      </Link>
                    </div>
                  </div>
                </div>

                {/* Discover mega menu */}
                <div
                  className="relative"
                  onMouseEnter={() => hoverOpen("discover")}
                  onMouseLeave={hoverClose}
                  onKeyDown={menuKeyDown("discover")}
                  onBlur={menuBlur("discover")}
                >
                  <button
                    ref={discoverTriggerRef}
                    type="button"
                    aria-haspopup="true"
                    aria-expanded={menu === "discover"}
                    aria-controls="nav-discover-menu"
                    onClick={() => toggleMenu("discover")}
                    className={`flex items-center gap-1 rounded-md px-3 py-2 font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 dark:focus-visible:ring-zinc-100 ${menu === "discover" ? "bg-zinc-100 dark:bg-zinc-800" : ""}`}
                  >
                    Discover <ChevronDown className={`h-3.5 w-3.5 transition-transform motion-reduce:transition-none ${menu === "discover" ? "rotate-180" : ""}`} />
                  </button>
                  <div
                    id="nav-discover-menu"
                    onClick={closeOnLink}
                    className={`${MENU_PANEL} grid w-[635px] grid-cols-3 gap-1 ${menu === "discover" ? MENU_PANEL_OPEN : MENU_PANEL_CLOSED}`}
                  >
                    {DISCOVER_COLUMNS.map((column) => (
                      <div key={column.heading}>
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 px-3 pt-2 pb-1">{column.heading}</div>
                        {column.items.map((item) => (
                          <Link key={item.title} href={item.href} className={`${MENU_ROW} items-start gap-3 p-3`}>
                            <div className={`${MENU_TILE} w-9 h-9`}>
                              <DiscoverIcon name={item.icon} />
                            </div>
                            <div>
                              <div className="font-semibold text-[13.5px] text-zinc-900 dark:text-zinc-100">{item.title}</div>
                              <div className="text-[12px] text-zinc-500 whitespace-nowrap">{item.desc}</div>
                            </div>
                          </Link>
                        ))}
                      </div>
                    ))}

                    {/* Featured CTA — full-width bottom row */}
                    <Link
                      href="/studio"
                      className="group/wscta col-span-3 mt-1 flex items-center gap-4 rounded-lg bg-zinc-900 dark:bg-zinc-800 p-3.5 text-white transition-colors hover:bg-zinc-800 dark:hover:bg-zinc-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime"
                    >
                      <div className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-brand-lime text-zinc-900">
                        <Sparkles className="h-5 w-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-[14px] font-semibold">Wall Studio</span>
                          <span className="rounded-full bg-brand-lime px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-zinc-900">New</span>
                        </div>
                        <div className="text-[12.5px] text-zinc-300">See wraps, wallpaper &amp; window film on your wall in real perspective — then order &amp; book install.</div>
                      </div>
                      <ArrowRight className="h-4 w-4 shrink-0 text-brand-lime transition-transform group-hover/wscta:translate-x-0.5 motion-reduce:transition-none" />
                    </Link>
                  </div>
                </div>

                <Link href="/shop" className="rounded-md px-3 py-2 font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors">Deals</Link>
                <Link href="/faq" className="rounded-md px-3 py-2 font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors">FAQ</Link>
                <Link href="/contact" className="rounded-md px-3 py-2 font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors">Contact</Link>
              </nav>
            </div>

            {/* Right actions */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button type="button" onClick={toggleDark} aria-label="Toggle color mode" className="rounded-md p-2 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors">
                {isDark ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
              </button>

              <button
                type="button"
                onClick={() => setSearchOpen((open) => !open)}
                aria-label={searchOpen ? "Close search" : "Search"}
                aria-expanded={searchOpen}
                className="md:hidden rounded-md p-2 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
              >
                {searchOpen ? <X className="h-5 w-5" /> : <Search className="h-5 w-5" />}
              </button>
              {searchOpen ? (
                <button type="button" onClick={() => setSearchOpen(false)} aria-label="Close search" aria-expanded className="hidden md:flex items-center gap-2 text-zinc-700 dark:text-zinc-200 border border-zinc-300 dark:border-zinc-600 rounded-md px-3 py-2 w-[220px] justify-start bg-zinc-50 dark:bg-zinc-800 transition-colors">
                  <X className="h-3.5 w-3.5" />
                  <span className="text-[13px]">Close search</span>
                  <kbd className="ml-auto text-[10.5px] bg-white dark:bg-zinc-900 px-1.5 py-0.5 rounded border border-zinc-200 dark:border-zinc-600">Esc</kbd>
                </button>
              ) : (
                <button type="button" onClick={() => setSearchOpen(true)} aria-label="Search" aria-expanded={false} className="hidden md:flex items-center gap-2 text-zinc-500 border border-zinc-200 dark:border-zinc-700 rounded-md px-3 py-2 w-[220px] justify-start hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors">
                  <Search className="h-3.5 w-3.5" />
                  <span className="text-[13px]">Search or ask…</span>
                  <kbd className="ml-auto text-[10.5px] bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.5 rounded border border-zinc-200 dark:border-zinc-600">/</kbd>
                </button>
              )}

              <Link href="/cart" aria-label="Cart" className="relative rounded-md p-2 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors">
                <ShoppingCart className="h-5 w-5" />
                {cartCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-[10px] font-semibold flex items-center justify-center">
                    {cartCount > 99 ? "99+" : cartCount}
                  </span>
                )}
              </Link>

              <Link href="/login" className="hidden sm:inline-flex items-center justify-center rounded-md border border-zinc-200 dark:border-zinc-700 px-4 py-2 text-[14px] font-medium text-zinc-900 dark:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors">Sign in</Link>

              <DownloadAppButton
                label="Download app"
                className="hidden lg:inline-flex items-center justify-center gap-2 rounded-md bg-zinc-900 dark:bg-zinc-100 px-4 py-2 text-[14px] font-medium text-white dark:text-zinc-900 hover:bg-zinc-800 dark:hover:bg-zinc-200 transition-colors"
              />

              <button
                type="button"
                onClick={() => setMobileOpen(!mobileOpen)}
                aria-label={mobileOpen ? "Close menu" : "Open menu"}
                aria-expanded={mobileOpen}
                aria-controls="nav-mobile-menu"
                className="lg:hidden rounded-md p-2 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 -mr-1"
              >
                {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
              </button>
            </div>
          </div>
        </div>

        {/* Mobile menu */}
        {mobileOpen && (
          <div id="nav-mobile-menu" className="lg:hidden max-h-[calc(100dvh-4rem)] overflow-y-auto border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-6 py-4 space-y-1">
            <div className="flex items-center rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800">
              <Link href="/shop" className="flex-1 rounded-md px-3 py-2 text-[14px] font-medium text-zinc-700 dark:text-zinc-300" onClick={() => setMobileOpen(false)}>Shop</Link>
              <button
                type="button"
                onClick={() => setMobileShopOpen((v) => !v)}
                aria-label="Shop categories"
                aria-expanded={mobileShopOpen}
                aria-controls="nav-mobile-shop"
                className="rounded-md p-2 text-zinc-600 dark:text-zinc-400"
              >
                <ChevronDown className={`h-4 w-4 transition-transform motion-reduce:transition-none ${mobileShopOpen ? "rotate-180" : ""}`} />
              </button>
            </div>
            {mobileShopOpen && (
              <div id="nav-mobile-shop" className="pb-2">
                <ul className="grid grid-cols-1 gap-0.5 min-[420px]:grid-cols-2">
                  {SHOP_CATEGORIES.map((item) => (
                    <li key={item.href}>
                      <Link href={item.href} onClick={() => setMobileOpen(false)} className="flex items-center gap-2.5 rounded-md px-3 py-2 text-[13.5px] font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800">
                        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300">
                          <item.icon className="h-3.5 w-3.5" />
                        </span>
                        {item.title}
                      </Link>
                    </li>
                  ))}
                </ul>
                <div className="mt-1 flex flex-wrap gap-2 px-3">
                  <Link href="/shop" onClick={() => setMobileOpen(false)} className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 dark:border-zinc-700 px-3 py-1.5 text-[12.5px] font-semibold text-zinc-900 dark:text-zinc-100">
                    All products <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  <a href="/designer.html" className="inline-flex items-center gap-1.5 rounded-full bg-zinc-900 dark:bg-zinc-100 px-3 py-1.5 text-[12.5px] font-semibold text-white dark:text-zinc-900">
                    <PenTool className="h-3.5 w-3.5" /> Design it online
                  </a>
                </div>
              </div>
            )}
            <Link href="/studio" className="block rounded-md px-3 py-2 text-[14px] font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800" onClick={() => setMobileOpen(false)}>Wall Studio</Link>
            <Link href="/shop" className="block rounded-md px-3 py-2 text-[14px] font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800" onClick={() => setMobileOpen(false)}>Deals</Link>
            <Link href="/faq" className="block rounded-md px-3 py-2 text-[14px] font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800" onClick={() => setMobileOpen(false)}>FAQ</Link>
            <Link href="/contact" className="block rounded-md px-3 py-2 text-[14px] font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800" onClick={() => setMobileOpen(false)}>Contact</Link>
            <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 flex gap-2">
              <Link href="/login" className="flex-1 text-center rounded-md border border-zinc-200 dark:border-zinc-700 px-4 py-2 text-[14px] font-medium text-zinc-900 dark:text-zinc-100" onClick={() => setMobileOpen(false)}>Sign in</Link>
              <DownloadAppButton
                label="Download app"
                className="flex flex-1 items-center justify-center gap-2 rounded-md bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 px-4 py-2 text-[14px] font-medium"
              />
            </div>
          </div>
        )}
      </header>
    </>
  );
}
