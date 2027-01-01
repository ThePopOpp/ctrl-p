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
  {
    href: "/studio",
    title: "Wall Studio",
    desc: "See wraps, wallpaper and window film on your wall",
    keywords: "wall wrap wallpaper window film mural preview visualizer install room photo corners cutout cutouts windows doors slat slats panels fluted acoustic shou sugi ban cladding paint color match scale height band wainscot take the tour walkthrough",
    icon: "studio",
  },
  {
    href: "/designer.html",
    title: "Design online",
    desc: "Make your design in the browser, with AI help",
    keywords: "designer editor create design ai artwork customize customizer templates styles text upload logo t-shirt tshirt tee shirt apparel print locations full front full back print edge-to-edge all-over take the tour walkthrough",
    icon: "design",
  },
  {
    href: "/vision-art-chart.html",
    title: "Vision Art Chart Builder",
    desc: "Eye-chart art made from your state's cities",
    keywords: "vision art chart eye chart snellen optometry optometrist state cities sizes materials paper canvas metal styrene coroplast yard sign foam board acrylic frame framed framing float",
    icon: "design",
  },
  { href: "/templates", title: "Templates", desc: "Ready-made styles to start from", keywords: "template style layout starter examples", icon: "templates" },
  { href: "/designers", title: "Hire a designer", desc: "Book a designer to make it for you", keywords: "designer hire book custom design help graphic artist", icon: "designer" },
  { href: "/contact", title: "Get a quote", desc: "Custom sizes, bulk orders and installs", keywords: "quote bulk custom install installation price estimate wholesale", icon: "quote" },
  { href: "/faq", title: "FAQ", desc: "Turnaround, shipping, files and returns", keywords: "help questions turnaround shipping pickup returns reprint payment tax", icon: "faq", help: true },
  {
    href: "/faq#design-tools",
    title: "How-to: Wall Studio & designer",
    desc: "Tours, corners, cutouts, scale, height and pricing",
    keywords: "help how to guide wall studio online designer take the tour walkthrough photo corners type style filter adjust scale height handle band cutout cutouts windows doors paint color match slats true size shou sugi ban price estimate add to cart templates styles text upload ai design",
    icon: "faq",
    help: true,
  },
  {
    href: "/faq#apparel",
    title: "T-shirt printing help",
    desc: "Ordering steps, print locations and full prints",
    keywords: "help how to apparel t-shirt tshirt tee shirt order steps print locations front back chest sleeve neck label full front full back print edge-to-edge all-over dtg dtf screen printing artwork hire designer",
    icon: "faq",
    help: true,
  },
  {
    href: "/faq#vision-art-chart",
    title: "Vision Art Chart help",
    desc: "Sizes, materials and framing",
    keywords: "help vision art chart eye chart sizes materials paper canvas metal styrene coroplast yard sign foam board acrylic banner frame framed framing float custom frame quote",
    icon: "faq",
    help: true,
  },
  { href: "/resources", title: "File prep guides", desc: "Sizes, bleed, resolution and downloads", keywords: "file prep artwork bleed dpi resolution cmyk pdf guide download", icon: "resources", help: true },
  { href: "/contact", title: "Contact us", desc: "Talk with our team in Chandler, AZ", keywords: "contact phone email support help talk address location pickup", icon: "contact", help: true },
  { href: "/blog", title: "Blog", desc: "Trends, tips and stories", keywords: "blog articles tips ideas news", icon: "blog", help: true },
  { href: "/about", title: "About Ctrl+P", desc: "Made in Chandler, Arizona", keywords: "about company team mission local arizona chandler", icon: "about", help: true },
];

export type HelpSection = { id: string; title: string; items: Array<{ q: string; a: string }> };

/**
 * How-to answers for the design tools and apparel. One source for the FAQ
 * page (app/(site)/faq, shown as extra sections, linked as /faq#<id>), the
 * Ask AI facts below and the admin knowledge base (lib/admin/knowledge).
 * Plain customer words; no prices that aren't set.
 */
export const HOW_TO_SECTIONS: HelpSection[] = [
  {
    id: "design-tools",
    title: "Design tools",
    items: [
      {
        q: "How do I see a design on my own wall in Wall Studio?",
        a: "Open Wall Studio and upload or take a photo of your wall (or start with a sample room). Drag the four round corners onto the corners of your wall, or let the AI helper find them. Then open Designs, narrow the list with the Type filter (wallpaper, wall wraps, wall panels, cladding, window film and more) and the Style filter, and click a design to put it on the wall.",
      },
      {
        q: "How do I change the size or height of a design in Wall Studio?",
        a: "Open the Adjust panel. Pattern scale makes the pattern bigger or smaller. Height on the wall sets how much of the wall it covers: choose Floor up or Ceiling down, pick a preset, or fine-tune the Top edge and Bottom edge sliders. You can also move, rotate and brighten it there. For an exact price and true-to-life size, set your wall's size in Measure: type it, or measure against a door or outlet in your photo.",
      },
      {
        q: "Can a design stop partway up the wall, or hang down from the ceiling?",
        a: "Yes. Drag the handle on the top edge of the design down to stop it below the ceiling, so it runs up from the floor like a wainscot. Drag the handle on the bottom edge up to lift it off the floor, so it runs down from the ceiling. Use both to make a band across the middle of the wall. You can do the same with Floor up, Ceiling down and the edge sliders under Height on the wall in the Adjust panel. The price follows the height you cover.",
      },
      {
        q: "How do I keep windows and doors clear in Wall Studio?",
        a: "Open Cutouts and draw a rectangle (quickest for windows and doors) or an outline for any other shape. The AI helper can also find windows and doors for you. Each cutout is numbered on the wall and in the list, so you can see which is which and remove the right one. Cutouts don't change the price: we print the full wall and trim on site.",
      },
      {
        q: "How do I choose a paint color for color-match slats?",
        a: "Pick a Color-Match Slat design and the Paint color panel opens. Choose a swatch, pick any color or type its hex code, or use the eyedropper (where your browser has one) to match a color already in your photo. The slats and the wall behind them are painted the same color. Screens vary, so we confirm the exact paint match with you before we make your slats.",
      },
      {
        q: "Are slat panels shown at their real size? What is Shou Sugi Ban?",
        a: "Slat, fluted and tambour wall panels are drawn at true size for the wall you measured, so the slats look the same width on a small wall as on a large one. Pattern scale shows \"True size\" or a percentage of it. Shou Sugi Ban is a Japanese charred-wood look; our Acoustic Slat · Shou Sugi Ban design gives you deep charred-black slats. Find it under Wall panels in Designs.",
      },
      {
        q: "How is my Wall Studio price worked out, and how do I order?",
        a: "The bar under the tools shows the area in square feet, the materials price and an install estimate, and it updates as you change walls, sizes and designs. Click Add to cart to check each wall's width and height, then add it to your cart. Small walls are billed at a minimum area. Installation is priced separately: use Install quote or Book install. Custom AI patterns aren't priced in the studio, so ask us for a quote.",
      },
      {
        q: "Is there a walkthrough for Wall Studio or the online designer?",
        a: "Yes. Click Take the tour in Wall Studio or in the online designer for a short step-by-step walkthrough of the main tools. You can take it again whenever you like.",
      },
      {
        q: "What can I do in the online designer?",
        a: "The online designer works in your browser. Start from Templates (ready-made layouts) or Styles (looks like monogram, vintage or retro that add layers you can edit). Add text, upload your own images or logo with Add Image, or open AI Design, describe what you want and let AI make it (sign in to use AI Design). Everything stays editable, and My Designs keeps your saved work.",
      },
    ],
  },
  {
    id: "apparel",
    title: "Apparel printing",
    items: [
      {
        q: "How do I order custom T-shirts?",
        a: "Ordering takes four steps. 1) Options: shirt style, print method, color, sizes and quantity. 2) Print locations and extras: each location is drawn on the shirt so you can see where it goes. 3) Turnaround and shipping: you'll see the date it ships. 4) Artwork: upload your file, make it in the online designer, or hire one of our designers. You can also send your file after you order.",
      },
      {
        q: "Where on a shirt can you print?",
        a: "Front print: standard up to 12″ × 14″ (included in the shirt price), oversize up to 14″ × 16″, jumbo up to 16″ × 20″, or a left or right chest logo up to 4″ × 4″. Front bottom: up to 12″ × 4″. Front zone 2, a second print under the front one: up to 10″ × 4″. Left and right sleeves: up to 3.5″ × 3.5″ each. Back top, just below the collar: up to 12″ × 4″. Back print: up to 12″ × 14″, or oversize 14″ × 16″ and jumbo 16″ × 20″. Back bottom: up to 12″ × 4″. Printed neck label inside the collar: 3″ × 2″. Add as many locations as you like; each gets its own design.",
      },
      {
        q: "What is a Full front or Full back print?",
        a: "An edge-to-edge print that covers the whole front or back of the shirt. In the online designer, choose Full front or Full back and make your design as big as you like: anything past the edge of the shirt is trimmed off. The preview shows the shirt's folds and shadows through your art, so you can see how it will look on the fabric. Full prints may cost extra; we confirm the price with your proof.",
      },
      {
        q: "How do I design more than one print location?",
        a: "In the online designer, open Print Locations and add the ones you want. Each location has its own canvas: click a dashed area on the shirt, or the Front, Back, Sleeves or Label tab, to design it.",
      },
      {
        q: "Which print method should I choose for shirts?",
        a: "DTG (direct-to-garment) and DTF (direct-to-film) print in full color and start at one shirt, so they suit photos, detailed art and small runs. Screen printing (1 or 2 colors) suits larger runs of simple designs and has a 24-piece minimum. Not sure? Ask us and we'll recommend one.",
      },
    ],
  },
  {
    id: "vision-art-chart",
    title: "Vision Art Chart",
    items: [
      {
        q: "What is the Vision Art Chart Builder?",
        a: "The Vision Art Chart is eye-chart wall art that swaps the classic letters for the cities of your state, set on the traditional eye-chart scale. In the builder you pick your state, edit the city names, type and colors, then choose a size, a material and a frame. It's popular for optometry offices, vision clinics and as a state-pride gift.",
      },
      {
        q: "What sizes and materials does the Vision Art Chart come in?",
        a: "Square and portrait sizes from 16″ × 16″ up to 72″ × 72″. Materials: paper, canvas, metal, styrene, coroplast (yard sign), foam board and acrylic. The builder shows the options for the size and material you pick.",
      },
      {
        q: "Can I get my Vision Art Chart framed?",
        a: "It depends on the material. Canvas takes a float frame, or no frame. Metal prints don't take a standard frame. Coroplast (yard sign), banner and acrylic prints can't be framed. Paper, styrene and foam board prints can be framed. Want a custom frame? Contact us for a quote.",
      },
    ],
  },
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
  "Wall Studio (/studio) lets customers preview wallpaper, wall wraps, wall panels, cladding and window film on a photo of their own wall, then order and book install.",
  "The online designer (/designer.html) has Templates, Styles, text, image uploads and AI Design; T-shirts can have several print locations and Full front / Full back edge-to-edge prints.",
  "The Vision Art Chart Builder (/vision-art-chart.html) makes eye-chart wall art from a state's cities; its prices are not listed here, so point shoppers to the builder or a quote.",
  // The how-to answers, word for word.
  ...HOW_TO_SECTIONS.flatMap((section) => section.items.map((item) => `${item.q} ${item.a}`)),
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
