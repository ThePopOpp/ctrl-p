"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { ArrowRight, ChevronDown, Clock, LifeBuoy, Mail, MapPin, MessageSquare, MessageSquareText, Phone, Search } from "lucide-react";

import { CONTAINER, PHONE } from "@/components/marketing/brand";
import { CtaSection } from "@/components/marketing/cta-section";
import { PageHero } from "@/components/marketing/page-hero";
import { HOW_TO_SECTIONS } from "@/lib/site-search";
import { cn } from "@/lib/utils";

const FAQ_SECTIONS = [
  {
    id: "orders",
    title: "Orders & Shipping",
    items: [
      {
        q: "What's your typical turnaround time?",
        a: "Most products ship within 3–5 business days from proof approval. Rush options are available for 1–2 business day turnaround on select products. Same-day local pickup is available in Chandler, AZ for orders placed before 2 PM MST.",
      },
      {
        q: "Do you ship nationwide?",
        a: "Yes. We ship to all 50 states via UPS and FedEx. Free shipping is included on all orders over $75.",
      },
      {
        q: "Can I pick up my order locally?",
        a: "Absolutely. Local pickup is available at our Chandler, AZ location. Orders placed before 2 PM MST are typically ready same-day.",
      },
      {
        q: "How do I track my order?",
        a: "You'll receive SMS and email updates at every stage — from proof approval through shipping and delivery. You can also check live order status in your account dashboard.",
      },
      {
        q: "What if something arrives damaged or wrong?",
        a: "We stand behind our work. If your order arrives damaged or doesn't match your approved proof, we'll reprint it for free. Just send us a photo within 7 days of delivery.",
      },
      {
        q: "How do I place an order?",
        a: "You can order directly through our online shop — configure your product, upload your artwork, and check out. For complex or custom requests, contact us and we'll walk you through it.",
      },
    ],
  },
  {
    id: "files",
    title: "File Preparation",
    items: [
      {
        q: "What file formats do you accept?",
        a: "We accept PDF, AI, EPS, PSD, PNG, and JPG. For best results, submit print-ready PDF files with embedded fonts and CMYK color space.",
      },
      {
        q: "What resolution should my artwork be?",
        a: "300 DPI for business cards, flyers, and small-format items. 150 DPI for most banners and signs. 100 DPI is acceptable for very large-format prints viewed from a distance (8ft+).",
      },
      {
        q: "Do I need to add bleed to my files?",
        a: "Yes — 0.125\" (⅛ inch) bleed for business cards and flyers; 0.25\" for banners, signs, and most other products. This prevents white edges after cutting.",
      },
      {
        q: "CMYK or RGB?",
        a: "Always use CMYK for print files. RGB colors can shift noticeably when converted to print. If you submit an RGB file, we'll convert it and notify you if any significant color changes occur.",
      },
      {
        q: "Should I outline my fonts?",
        a: "Yes — converting text to outlines (or embedding fonts) ensures your typography prints exactly as designed, even if we don't have your specific font installed.",
      },
    ],
  },
  {
    id: "products",
    title: "Products & Materials",
    items: [
      {
        q: "What's the difference between 13oz, 15oz, and 18oz vinyl?",
        a: "Weight indicates density and durability. 13oz is our standard indoor/short-term outdoor vinyl. 15oz is heavier and more durable for extended outdoor use. 18oz is our heavy-duty option that also blocks light — ideal for long-term outdoor banners.",
      },
      {
        q: "Are your materials outdoor-safe?",
        a: "Yes. All our print inks are UV-stable and rated for 2–5+ years of outdoor exposure depending on the material. We'll recommend the right material for your specific application.",
      },
      {
        q: "Can I request a physical sample before ordering?",
        a: "Yes. Email us at hello@controlp.io and we'll send you material samples so you can see and feel the difference before committing to a large order.",
      },
      {
        q: "Can I customize my own products in real-time?",
        a: "Yes — every product on controlp.io has a built-in online customizer. Select your size, material, and finishing options, upload your artwork, and see a live price update before checkout.",
      },
      {
        q: "Do you offer installation for signs and wraps?",
        a: "Yes. We offer professional installation for vehicle wraps, large-format signs, and window graphics throughout the greater Phoenix/Chandler, AZ area. Contact us for installation quotes.",
      },
      {
        q: "What sizes do banners come in?",
        a: "We offer standard sizes from 2'×4' up to 6'×12' and larger. Custom sizes are also available. Use our online configurator to enter your exact dimensions and get an instant price.",
      },
      {
        q: "What is the difference between matte and gloss?",
        a: "Gloss finishes are shiny and vibrant — great for photos and bold colors. Matte finishes are flat with no glare — easier to read in bright environments and more professional-looking for text-heavy designs.",
      },
      {
        q: "Do you offer same-day printing?",
        a: "Yes, for select products with local pickup. Order before 10 AM MST and we can often have standard products ready by end of day. Contact us to confirm availability for your specific order.",
      },
      {
        q: "What's your largest print size?",
        a: "We regularly produce prints up to 10'×20' for trade show displays and event backdrops. For truly oversized projects, contact us for a custom quote.",
      },
    ],
  },
  {
    id: "vehicles",
    title: "Vehicle Wraps",
    items: [
      {
        q: "How long does a vehicle wrap take?",
        a: "Full wraps typically take 3–5 business days (1–2 days for installation, plus design/production time). Partial wraps and spot graphics can often be done in 1–2 days.",
      },
      {
        q: "Can you wrap a Tesla?",
        a: "Yes — Tesla wraps are our specialty. We've wrapped over 180 Teslas across all models including Model 3, Y, S, and X. Our installers are trained on Tesla's unique panel geometry and glass roofs.",
      },
      {
        q: "Will a wrap damage my paint?",
        a: "No — when properly installed and removed, quality vinyl actually protects your paint. We use 3M and Avery cast vinyl products with a clean-release adhesive designed to remove without damage.",
      },
      {
        q: "How long does a vehicle wrap last?",
        a: "A professionally installed wrap using quality cast vinyl typically lasts 5–7 years with proper care. Color-change wraps may show some fading after 3–5 years depending on sun exposure.",
      },
    ],
  },
  {
    id: "billing",
    title: "Billing & Payment",
    items: [
      {
        q: "What payment methods do you accept?",
        a: "We accept all major credit cards (Visa, Mastercard, Amex, Discover), Apple Pay, Google Pay, and ACH bank transfer for larger orders.",
      },
      {
        q: "Do you charge sales tax?",
        a: "Arizona sales tax (8.6%) applies to all local orders. Out-of-state orders shipped outside Arizona are generally exempt from sales tax.",
      },
      {
        q: "Do you offer bulk or volume discounts?",
        a: "Yes. Significant discounts are available for large quantity orders and repeat customers. Contact us or request a quote and we'll provide tiered pricing for your order volume.",
      },
    ],
  },
  // Design tools, Apparel printing, Vision Art Chart: shared with site search,
  // Ask AI and the knowledge base (lib/site-search.ts).
  ...HOW_TO_SECTIONS,
];

// Questions matching a search, across every section. Each word of the query
// must appear in the question or the answer.
function searchFaq(query: string) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  return FAQ_SECTIONS.map((section) => ({
    ...section,
    items: section.items.filter((item) => {
      const text = `${item.q} ${item.a}`.toLowerCase();
      return words.every((w) => text.includes(w));
    }),
  })).filter((section) => section.items.length > 0);
}

function AccordionItem({ q, a, defaultOpen = false }: { q: string; a: string; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <div className="border-b border-zinc-100 last:border-0 dark:border-zinc-800">
      <h3>
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-controls={`${id}-panel`}
          id={`${id}-button`}
          className="group flex w-full items-start justify-between gap-4 py-4 text-left focus-visible:outline-none"
        >
          <span className="font-medium text-zinc-900 decoration-[#aeff00] decoration-2 underline-offset-4 group-hover:underline group-focus-visible:underline dark:text-zinc-100">
            {q}
          </span>
          <span
            className={cn(
              "mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full border border-zinc-200 text-zinc-500 transition-[transform,background-color,border-color,color] duration-200 dark:border-zinc-700",
              open && "rotate-180 border-zinc-900 bg-[#aeff00] text-zinc-900 dark:border-[#aeff00]",
            )}
          >
            <ChevronDown className="h-4 w-4" aria-hidden />
          </span>
        </button>
      </h3>
      <div
        id={`${id}-panel`}
        role="region"
        aria-labelledby={`${id}-button`}
        className={cn(
          "grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none",
          open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
        )}
        inert={!open}
      >
        <div className="overflow-hidden">
          <div className="pb-4 pr-10 text-[15px] leading-relaxed text-zinc-600 dark:text-zinc-400">{a}</div>
        </div>
      </div>
    </div>
  );
}

export default function FAQPage() {
  const [activeSection, setActiveSection] = useState("orders");
  const [query, setQuery] = useState("");
  const results = useMemo(() => searchFaq(query), [query]);
  const searching = query.trim().length > 0;
  const resultCount = results.reduce((n, s) => n + s.items.length, 0);

  // Open the section named in the link (/faq#apparel), e.g. from site search.
  useEffect(() => {
    const fromHash = () => {
      const id = decodeURIComponent(window.location.hash.slice(1));
      if (FAQ_SECTIONS.some((section) => section.id === id)) {
        setActiveSection(id);
        setQuery("");
      }
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);

  return (
    <div className="min-h-screen bg-white dark:bg-zinc-950">
      <PageHero
        size="compact"
        eyebrow="Help center"
        eyebrowIcon={LifeBuoy}
        title="How can we"
        accent="help?"
        description={
          <p>
            Answers on orders, file prep, materials, design tools and more. Can&apos;t find it? A real person replies within
            4 business hours.
          </p>
        }
        aside={<HelpCard />}
      >
        <form role="search" onSubmit={(e) => e.preventDefault()} className="max-w-[560px]">
          <label htmlFor="faq-search" className="sr-only">
            Search the FAQ
          </label>
          <div className="group relative">
            <Search
              className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-zinc-400 transition-colors group-focus-within:text-zinc-900 dark:group-focus-within:text-zinc-100"
              aria-hidden
            />
            <input
              id="faq-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search questions and answers"
              autoComplete="off"
              className="h-14 w-full rounded-xl border-2 border-zinc-200 bg-white pl-12 pr-24 text-[16px] [&::-webkit-search-cancel-button]:appearance-none text-zinc-900 shadow-[0_10px_30px_-20px_rgba(24,24,27,0.4)] transition-[border-color,box-shadow] placeholder:text-zinc-400 focus:border-zinc-900 focus:shadow-[3px_3px_0_#aeff00] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:border-[#aeff00] dark:focus:shadow-none"
            />
            {searching && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md px-2.5 py-1 text-[13px] font-medium text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
              >
                Clear
              </button>
            )}
          </div>
        </form>
        <div className="mt-4 flex flex-wrap items-center gap-2 text-[13px]">
          <span className="text-zinc-500">Popular:</span>
          {["Turnaround", "Bleed", "File formats", "Installation", "Wall Studio"].map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setQuery(t)}
              className="rounded-full border border-zinc-200 bg-white/70 px-3 py-1 font-medium text-zinc-700 transition-colors hover:border-zinc-900 hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900/70 dark:text-zinc-300 dark:hover:border-zinc-400 dark:hover:text-zinc-100"
            >
              {t}
            </button>
          ))}
        </div>
      </PageHero>

      <div className={cn(CONTAINER, "py-12 lg:py-16")}>
        <div className="flex flex-col gap-8 lg:flex-row lg:gap-12">
          {/* Sidebar nav */}
          <aside className="shrink-0 lg:w-60">
            <nav aria-label="FAQ topics" className="sticky top-24 flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
              {FAQ_SECTIONS.map((section) => {
                const active = !searching && activeSection === section.id;
                return (
                  <button
                    key={section.id}
                    type="button"
                    onClick={() => {
                      setActiveSection(section.id);
                      setQuery("");
                    }}
                    aria-current={active ? "true" : undefined}
                    className={cn(
                      "shrink-0 whitespace-nowrap rounded-lg px-4 py-2.5 text-left text-[14px] font-medium transition-colors lg:w-full",
                      active
                        ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                        : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800",
                    )}
                  >
                    {section.title}
                  </button>
                );
              })}
            </nav>
          </aside>

          {/* FAQ content */}
          <div className="min-w-0 flex-1">
            <p className="sr-only" role="status" aria-live="polite">
              {searching ? `${resultCount} ${resultCount === 1 ? "answer" : "answers"} found` : ""}
            </p>
            {searching ? (
              <>
                <p className="mb-6 text-[15px] text-zinc-500 dark:text-zinc-400">
                  {resultCount === 0 ? (
                    <>No questions match &ldquo;{query.trim()}&rdquo;. Try another word, or ask us directly below.</>
                  ) : (
                    <>
                      {resultCount} {resultCount === 1 ? "answer" : "answers"} for &ldquo;{query.trim()}&rdquo;
                    </>
                  )}
                </p>
                <div className="space-y-10">
                  {results.map((section) => (
                    <div key={section.id}>
                      <h2 className="mb-4 text-[13px] font-semibold uppercase tracking-[0.14em] text-zinc-500 dark:text-zinc-400">
                        {section.title}
                      </h2>
                      <div className="rounded-xl border border-zinc-200 bg-white px-6 dark:border-zinc-800 dark:bg-zinc-900">
                        {section.items.map((item) => (
                          <AccordionItem key={`${query}-${item.q}`} q={item.q} a={item.a} defaultOpen={resultCount <= 3} />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              FAQ_SECTIONS.filter((s) => s.id === activeSection).map((section) => (
                <div key={section.id}>
                  <h2 className="mb-6 text-2xl font-bold text-zinc-900 dark:text-zinc-100">{section.title}</h2>
                  <div className="rounded-xl border border-zinc-200 bg-white px-6 dark:border-zinc-800 dark:bg-zinc-900">
                    {section.items.map((item) => (
                      <AccordionItem key={item.q} q={item.q} a={item.a} />
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Popular resources */}
        <div className="mt-16">
          <h2 className="mb-4 text-lg font-semibold text-zinc-900 dark:text-zinc-100">Popular resources</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              { title: "File prep guide: getting your artwork print-ready", href: "/resources" },
              { title: "Start from a design template", href: "/templates" },
              { title: "See wall finishes on your own wall in Wall Studio", href: "/studio" },
              { title: "Rush orders: what's possible and how to request one", href: "/contact" },
            ].map((article) => (
              <a
                key={article.title}
                href={article.href}
                className="group flex items-center gap-3 rounded-lg border border-zinc-200 p-4 text-sm font-medium text-zinc-700 transition-colors hover:border-zinc-900 hover:text-zinc-900 dark:border-zinc-800 dark:text-zinc-300 dark:hover:border-zinc-500 dark:hover:text-zinc-100"
              >
                <span className="flex-1">{article.title}</span>
                <ArrowRight className="h-4 w-4 text-zinc-400 transition-transform group-hover:translate-x-0.5" aria-hidden />
              </a>
            ))}
          </div>
        </div>
      </div>

      <CtaSection
        className="pt-0 lg:pt-0"
        eyebrow="Still have questions?"
        title="Ask a real person."
        accent="We pick up."
        description="Call, text or send us a message and we'll reply within 4 business hours. Or skip ahead and start your order with live pricing."
        actions={[
          { label: "Start an order", href: "/shop", variant: "lime" },
          { label: "Contact us", href: "/contact", variant: "outline", icon: MessageSquare },
        ]}
      />
    </div>
  );
}

/** Hero visual: how to reach a person, with floating line-icon chips. */
function HelpCard() {
  const rows = [
    { icon: Phone, label: "Call", value: PHONE.label, href: PHONE.tel },
    { icon: MessageSquareText, label: "Text", value: PHONE.label, href: PHONE.sms },
    { icon: Mail, label: "Email", value: "hello@controlp.io", href: "mailto:hello@controlp.io" },
  ];
  return (
    <div className="relative mx-auto w-full max-w-[460px] pt-6">
      <div className="mk-float absolute -left-3 top-0 z-10 flex items-center gap-2 rounded-full border border-zinc-200 bg-white py-1.5 pl-1.5 pr-3.5 text-[13px] font-medium text-zinc-800 shadow-[0_8px_20px_-12px_rgba(24,24,27,0.35)] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200" style={{ ["--mk-i" as string]: 1 } as React.CSSProperties}>
        <span className="grid h-7 w-7 place-items-center rounded-full bg-[#aeff00] text-zinc-900">
          <Clock className="h-3.5 w-3.5" aria-hidden />
        </span>
        Replies within 4 business hours
      </div>
      <div className="rounded-[24px] border border-zinc-200 bg-white/85 p-6 pt-8 shadow-[0_30px_60px_-40px_rgba(24,24,27,0.45)] backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/80">
        <p className="text-[13px] font-semibold uppercase tracking-[0.14em] text-zinc-500 dark:text-zinc-400">Talk to a person</p>
        <ul className="mt-4 space-y-2">
          {rows.map((r) => {
            const Icon = r.icon;
            return (
              <li key={r.label}>
                <a
                  href={r.href}
                  className="group flex items-center gap-4 rounded-xl border border-transparent p-3 transition-colors hover:border-zinc-200 hover:bg-zinc-50 dark:hover:border-zinc-700 dark:hover:bg-zinc-800/60"
                >
                  <span className="grid h-10 w-10 place-items-center rounded-lg border border-zinc-200 text-zinc-900 transition-colors group-hover:border-zinc-900 group-hover:bg-[#aeff00] dark:border-zinc-700 dark:text-[#aeff00] dark:group-hover:border-[#aeff00] dark:group-hover:text-zinc-900">
                    <Icon className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[12.5px] text-zinc-500 dark:text-zinc-400">{r.label}</span>
                    <span className="block truncate text-[15px] font-semibold text-zinc-900 dark:text-zinc-100">{r.value}</span>
                  </span>
                  <ArrowRight className="h-4 w-4 text-zinc-300 transition-[transform,color] group-hover:translate-x-0.5 group-hover:text-zinc-900 dark:text-zinc-600 dark:group-hover:text-zinc-100" aria-hidden />
                </a>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="mk-float absolute -bottom-4 right-4 flex items-center gap-2 rounded-full border border-zinc-200 bg-white py-1.5 pl-1.5 pr-3.5 text-[13px] font-medium text-zinc-800 shadow-[0_8px_20px_-12px_rgba(24,24,27,0.35)] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200" style={{ ["--mk-i" as string]: 3 } as React.CSSProperties}>
        <span className="grid h-7 w-7 place-items-center rounded-full bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-[#aeff00]">
          <MapPin className="h-3.5 w-3.5" aria-hidden />
        </span>
        Chandler, Arizona
      </div>
    </div>
  );
}
