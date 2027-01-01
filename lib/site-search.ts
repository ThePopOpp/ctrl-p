// Shared data for the site search panel (components/site-search.tsx) and its
// routes (app/api/search, app/api/search/ask). Pure TypeScript: no server or
// browser imports, so both sides and the tests can use it.

export type SearchTabId = "all" | "signs" | "banners" | "events" | "graphics" | "print" | "help";

export type SearchTab = {
  id: SearchTabId;
  label: string;
  /** Product categories (products.category) this tab covers. Empty = every category. */
  categories: string[];
};

export const SEARCH_TABS: SearchTab[] = [
  { id: "all", label: "All", categories: [] },
  { id: "signs", label: "Signs", categories: ["rigid-signs", "signage", "yard-signs", "real-estate", "reflective-signs", "channel-letters", "dry-erase", "magnets"] },
  { id: "banners", label: "Banners & Flags", categories: ["banners", "flags", "banner-stands"] },
  { id: "events", label: "Events", categories: ["trade-show-booths", "displays", "tents", "table-covers", "hardware"] },
  { id: "graphics", label: "Graphics", categories: ["window-graphics", "wall-graphics", "floor-graphics", "vehicle-graphics", "transfers", "posters"] },
  { id: "print", label: "Print & Merch", categories: ["print", "custom-merch", "wall-art", "canvas", "custom-art", "supplies"] },
  { id: "help", label: "Help", categories: [] },
];

export function searchTab(id: string | null | undefined): SearchTab {
  return SEARCH_TABS.find((tab) => tab.id === id) ?? SEARCH_TABS[0];
}

/** Display names for product category slugs (product_categories is empty). */
export const CATEGORY_LABELS: Record<string, string> = {
  "rigid-signs": "Rigid signs",
  signage: "Signage",
  "yard-signs": "Yard signs",
  "real-estate": "Real estate signs",
  "reflective-signs": "Reflective signs",
  "channel-letters": "Channel letters",
  "dry-erase": "Dry-erase boards",
  magnets: "Magnets",
  banners: "Banners",
  flags: "Flags",
  "banner-stands": "Banner stands",
  "trade-show-booths": "Trade show booths",
  displays: "Displays",
  tents: "Event tents",
  "table-covers": "Table covers",
  hardware: "Hardware & stands",
  "window-graphics": "Window graphics",
  "wall-graphics": "Wall graphics",
  "floor-graphics": "Floor graphics",
  "vehicle-graphics": "Vehicle graphics",
  transfers: "Transfers",
  posters: "Posters",
  print: "Business cards & print",
  "custom-merch": "Custom merch",
  "wall-art": "Wall art",
  canvas: "Canvas prints",
  "custom-art": "Custom art",
  supplies: "Supplies",
};

export function categoryLabel(slug: string | null | undefined): string {
  if (!slug) return "Product";
  return CATEGORY_LABELS[slug] ?? slug.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase());
}

/** The shop filtered to one category. */
export function categoryHref(slug: string): string {
  return `/shop?category=${encodeURIComponent(slug)}`;
}

/** Which tab a category belongs to ("all" when none claims it). */
export function tabForCategory(slug: string | null | undefined): SearchTabId {
  return SEARCH_TABS.find((tab) => tab.categories.includes(slug ?? ""))?.id ?? "all";
}

export type SitePage = {
  href: string;
  title: string;
  desc: string;
  /** Extra words people might type. */
  keywords: string;
  icon: "studio" | "design" | "templates" | "designer" | "faq" | "resources" | "contact" | "shop" | "blog" | "about" | "quote";
  help?: boolean;
};

export const SITE_PAGES: SitePage[] = [
  { href: "/shop", title: "Shop all products", desc: "Banners, signs, displays, print and more", keywords: "catalog products browse store buy order", icon: "shop" },
  { href: "/studio", title: "Wall Studio", desc: "See wraps, wallpaper and window film on your wall", keywords: "wall wrap wallpaper window film preview install room", icon: "studio" },
  { href: "/designer.html", title: "Design online", desc: "Make your design in the browser, with AI help", keywords: "designer editor create design ai artwork customize customizer", icon: "design" },
  { href: "/templates", title: "Templates", desc: "Ready-made styles to start from", keywords: "template style layout starter examples", icon: "templates" },
  { href: "/designers", title: "Hire a designer", desc: "Book a designer to make it for you", keywords: "designer hire book custom design help graphic artist", icon: "designer" },
  { href: "/contact", title: "Get a quote", desc: "Custom sizes, bulk orders and installs", keywords: "quote bulk custom install installation price estimate wholesale", icon: "quote" },
  { href: "/faq", title: "FAQ", desc: "Turnaround, shipping, files and returns", keywords: "help questions turnaround shipping pickup returns reprint payment tax", icon: "faq", help: true },
  { href: "/resources", title: "File prep guides", desc: "Sizes, bleed, resolution and downloads", keywords: "file prep artwork bleed dpi resolution cmyk pdf guide download", icon: "resources", help: true },
  { href: "/contact", title: "Contact us", desc: "Talk with our team in Chandler, AZ", keywords: "contact phone email support help talk address location pickup", icon: "contact", help: true },
  { href: "/blog", title: "Blog", desc: "Trends, tips and stories", keywords: "blog articles tips ideas news", icon: "blog", help: true },
  { href: "/about", title: "About Ctrl+P", desc: "Made in Chandler, Arizona", keywords: "about company team mission local arizona chandler", icon: "about", help: true },
];

/** Facts the Ask AI answer may use (from the FAQ page). Keep in step with app/(site)/faq. */
export const SITE_FACTS = [
  "Ctrl+P (controlp.io) is a print shop in Chandler, Arizona. Products are made there.",
  "Most products ship within 3-5 business days from proof approval. Rush 1-2 business day turnaround is available on select products.",
  "Shipping is to all 50 states via UPS and FedEx. Shipping is free on orders over $75.",
  "Local pickup is available in Chandler, AZ; orders placed early in the day are often ready the same day (contact us to confirm).",
  "Customers get SMS and email updates from proof approval through delivery, and can track orders in their account dashboard.",
  "If an order arrives damaged or doesn't match the approved proof, it is reprinted free; send a photo within 7 days of delivery.",
  "Accepted files: PDF, AI, EPS, PSD, PNG and JPG. Print-ready PDF with embedded fonts in CMYK works best.",
  "Resolution: 300 DPI for business cards and small items, 150 DPI for most banners and signs, 100 DPI for very large prints seen from 8 ft or more.",
  "Outdoor inks are UV-stable and rated 2-5+ years outdoors depending on the material.",
  "Material samples: email hello@controlp.io.",
  "Every product has an online customizer: choose size, material and finishing, upload artwork and see a live price before checkout. There is also an online designer with AI help, templates, and designers for hire.",
  "Professional installation of vehicle wraps, large signs and window graphics is offered around Phoenix and Chandler, AZ; contact us for an install quote.",
  "Large prints up to 10 ft x 20 ft for trade show displays and backdrops; bigger projects by custom quote.",
  "Vehicle wraps use 3M and Avery cast vinyl and typically last 5-7 years. Tesla wraps are a specialty.",
  "Payment: Visa, Mastercard, Amex, Discover, Apple Pay, Google Pay, and ACH for larger orders.",
  "Arizona sales tax applies to local orders; orders shipped out of state are generally exempt.",
  "Quantity and repeat-customer discounts are available: request a quote.",
  "Wall Studio lets customers preview wraps, wallpaper and window film on a photo of their own wall, then order and book install.",
];

export type PopularCard = { href: string; title: string; desc: string; icon: string };

/** Cards shown before anything is typed, per tab. */
export const POPULAR: Record<SearchTabId, PopularCard[]> = {
  all: [
    { href: categoryHref("banners"), title: "Banners", desc: "Vinyl, mesh and fabric banners in any size", icon: "banners" },
    { href: categoryHref("rigid-signs"), title: "Signs", desc: "Coroplast, aluminum, foam board and more", icon: "signs" },
    { href: categoryHref("trade-show-booths"), title: "Trade show booths", desc: "Backdrops, booths and table covers", icon: "events" },
    { href: categoryHref("window-graphics"), title: "Window graphics", desc: "Storefront decals, perforated and frosted film", icon: "graphics" },
    { href: "/designer.html", title: "Design online", desc: "Make it in the browser, with AI help", icon: "design" },
    { href: "/studio", title: "Wall Studio", desc: "See a wrap or wallpaper on your own wall", icon: "studio" },
    { href: categoryHref("print"), title: "Business cards", desc: "Standard, thick and premium stocks", icon: "print" },
    { href: "/designers", title: "Hire a designer", desc: "We'll design it for you", icon: "designer" },
  ],
  signs: [],
  banners: [],
  events: [],
  graphics: [],
  print: [],
  help: SITE_PAGES.filter((page) => page.help).map((page) => ({ href: page.href, title: page.title, desc: page.desc, icon: page.icon })),
};

/** Pages that match every word typed (title, description or keywords). */
export function matchPages(query: string, tab: SearchTabId, limit = 4): SitePage[] {
  const words = searchWords(query);
  if (!words.length) return [];
  const pool = tab === "help" ? SITE_PAGES.filter((page) => page.help) : tab === "all" ? SITE_PAGES : [];
  return pool
    .map((page) => {
      const title = page.title.toLowerCase();
      const hay = `${title} ${page.desc} ${page.keywords}`.toLowerCase();
      if (!words.every((word) => hay.includes(word))) return null;
      return { page, score: words.filter((word) => title.includes(word)).length };
    })
    .filter((hit): hit is { page: SitePage; score: number } => hit !== null)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((hit) => hit.page);
}

const STOP_WORDS = new Set(["a", "an", "and", "are", "can", "do", "does", "for", "how", "i", "in", "is", "it", "me", "my", "of", "on", "or", "the", "to", "what", "with", "you", "your", "we", "need", "want", "get", "some"]);

/** Lower-cased words worth matching, with PostgREST-unsafe characters removed. */
export function searchWords(query: string, max = 6): string[] {
  const words = query
    .toLowerCase()
    .replace(/[^a-z0-9'\s-]/g, " ")
    .split(/\s+/)
    .map((word) => word.replace(/^['-]+|['-]+$/g, ""))
    .filter((word) => word.length > 1 && !STOP_WORDS.has(word));
  return [...new Set(words)].slice(0, max);
}

/** Simple singular form so "banners" also finds "Banner". */
export function stem(word: string): string {
  if (word.length > 4 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}

export type ProductHit = {
  slug: string;
  name: string;
  category: string | null;
  tagline: string | null;
  image: string | null;
};

export const ACCESSORY_CATEGORIES = new Set(["hardware", "supplies"]);

type Rankable = { name: string; category: string | null; tagline?: string | null; short_description?: string | null };

/** Higher is better; 0 means not every word matched. */
export function rankProduct(product: Rankable, words: string[]): number {
  if (!words.length) return 1;
  const name = product.name.toLowerCase();
  const category = `${product.category ?? ""} ${categoryLabel(product.category)}`.toLowerCase();
  const rest = `${product.tagline ?? ""} ${product.short_description ?? ""}`.toLowerCase();
  let score = 0;
  for (const raw of words) {
    const word = stem(raw);
    const inCategory = category.includes(word);
    if (name.startsWith(word)) score += 6;
    else if (new RegExp(`\\b${escapeRegExp(word)}`).test(name)) score += 4;
    else if (name.includes(word)) score += 3;
    else if (inCategory) score += 2;
    else if (rest.includes(word)) score += 1;
    else return 0;
    // "banner" should find banners before banner hardware.
    if (inCategory) score += 3;
  }
  // Accessories and spare parts after the products they belong to.
  if (ACCESSORY_CATEGORIES.has(product.category ?? "") || /hardware only|replacement|carry(ing)? bag|\bcase\b/.test(name)) score -= 4;
  return Math.max(1, score);
}

function escapeRegExp(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
