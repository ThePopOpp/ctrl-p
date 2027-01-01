import type { Metadata } from "next";
import {
  ArrowRight,
  Calculator,
  Clock,
  Package,
  Flag,
  IdCard,
  ImageIcon,
  MapPin,
  MessagesSquare,
  Palette,
  PanelsTopLeft,
  PenTool,
  PhoneCall,
  Presentation,
  ScanSearch,
  Shirt,
  SignpostBig,
  Sparkles,
  Store,
  Truck,
  Wrench,
  type LucideIcon,
} from "lucide-react";

import { CtaSection } from "@/components/marketing/cta-section";
import { CONTAINER, EYEBROW, H2, PHONE, SECTION_Y } from "@/components/marketing/brand";
import { HeroChipCloud, PageHero } from "@/components/marketing/page-hero";

export const metadata: Metadata = {
  title: "About — controlp.io",
  description:
    "Ctrl+P is a print shop in Chandler, Arizona: signs, banners, displays, flags, business cards, apparel and wall art, plus Wall Studio, an online designer with AI Design, and designers for hire.",
};

// "For now hide the Team & Mission section" (owner request). The data below
// stays so the sections can come back by flipping these flags.
const SHOW_TEAM = false;
const SHOW_MISSION = false;
// These figures are not verified; keep them hidden until confirmed.
const SHOW_STATS = false;

const STATS = [
  { value: "12,400+", label: "Projects completed" },
  { value: "7 years", label: "Serving Arizona" },
  { value: "342", label: "Vehicles wrapped" },
];

const TEAM = [
  {
    name: "Jeremy Waters",
    role: "Founder & CEO",
    bio: "Jeremy started controlp.io in 2019 after years of frustration watching local businesses get overcharged for mediocre print work. He built the platform, manages key vendor relationships with 4Over, B2Sign, and Max Pro Films, and still personally reviews every large job before it ships.",
    initials: "JW",
    color: "#a3e635",
  },
  {
    name: "Sofia Mendes",
    role: "Lead Designer",
    bio: "Sofia has 15 years of print design experience and has produced artwork for brands across retail, hospitality, and automotive. She leads our design services team and reviews every customer file for print quality before it goes to production.",
    initials: "SM",
    color: "#60a5fa",
  },
  {
    name: "Marcus Rivera",
    role: "Production Manager",
    bio: "Marcus oversees all production operations — from large-format printing to vehicle wrap installation. He trained at a leading Phoenix sign shop before joining controlp.io and has personally installed over 200 vehicle wraps.",
    initials: "MR",
    color: "#f472b6",
  },
];

type Service = { icon: LucideIcon; title: string; desc: string; href: string };

const SERVICES: Service[] = [
  { icon: SignpostBig, title: "Signs & banners", desc: "Yard signs, A-frames, rigid signs, and vinyl, mesh and fabric banners, indoor or out.", href: "/shop?category=signage" },
  { icon: Presentation, title: "Displays", desc: "Retractable banners, tension fabric and pop-up displays for events and trade shows.", href: "/shop?category=displays" },
  { icon: Flag, title: "Flags", desc: "Feather and teardrop flags and pole banners that move and get noticed.", href: "/shop?category=flags" },
  { icon: IdCard, title: "Business cards & print", desc: "Standard, ultra-thick and premium cards, plus the everyday print a business runs on.", href: "/shop?category=print" },
  { icon: Shirt, title: "Apparel & merch", desc: "Custom tees and branded merch for teams, events and businesses.", href: "/shop?category=custom-merch" },
  { icon: ImageIcon, title: "Wall art", desc: "Canvas, framed and photo prints for homes, offices and storefronts.", href: "/shop?category=wall-art" },
  {
    icon: PanelsTopLeft,
    title: "Wall Studio",
    desc: "Wallpaper, wall wraps, wall panels, Roman clay, Venetian plaster, cladding and window film, visualized on your wall and installed.",
    href: "/studio",
  },
  { icon: Palette, title: "Design hire", desc: "No artwork? Our designers create it for you, print-ready.", href: "/contact" },
];

const TOOLS: { icon: LucideIcon; title: string; desc: string }[] = [
  { icon: PenTool, title: "Online designer", desc: "Design on the real product, from a template or a blank canvas." },
  { icon: Sparkles, title: "AI Design", desc: "Describe it in plain words and get a print-ready draft." },
  { icon: Calculator, title: "Live pricing", desc: "Every option updates the price. What you see is what you pay." },
  { icon: MessagesSquare, title: "AI assistant", desc: "Answers about products, files and orders, with people behind it." },
];

const STEPS: { icon: LucideIcon; title: string; desc: string }[] = [
  { icon: Store, title: "Pick a product", desc: "Choose from the shop or start in Wall Studio." },
  { icon: PenTool, title: "Design or upload", desc: "Use the designer or AI Design, upload artwork, or hire a designer." },
  { icon: ScanSearch, title: "We review every file", desc: "A person checks resolution, bleed, color and fonts before print." },
  { icon: Truck, title: "Pickup, ship or install", desc: "Local pickup in Chandler, nationwide shipping, or installation by our crew." },
];

const VALUES = [
  {
    title: "Quality is non-negotiable",
    desc: "The same materials and standards on a $30 order as on a $3,000 one. Every job gets a pre-press check.",
  },
  {
    title: "Speed matters",
    desc: "A workflow built for fast turnaround without cutting corners. Most orders ship in 3–5 business days.",
  },
  {
    title: "Fair, transparent pricing",
    desc: "No hidden fees, no surprise charges at checkout. Volume discounts are automatic.",
  },
  {
    title: "Humans answer the phone",
    desc: `Call ${PHONE.label} and a real person picks up. No bots or ticket queues for basic questions.`,
  },
];

const LOCAL: { icon: LucideIcon; title: string; desc: string }[] = [
  { icon: MapPin, title: "Chandler, Arizona", desc: "Local pickup at our shop, same day on select products." },
  { icon: Wrench, title: "Installation", desc: "Wall finishes, signs, window graphics and wraps installed across the Phoenix area." },
  { icon: Clock, title: "Fast turnaround", desc: "Most orders ship in 3–5 business days, with rush options." },
  { icon: Package, title: "Free shipping over $75", desc: "We ship nationwide, free on orders over $75." },
];

export default function AboutPage() {
  return (
    <div className="min-h-screen bg-white dark:bg-zinc-950">
      <PageHero
        eyebrow="About Ctrl+P"
        title="A print shop that hands you"
        accent="the controls."
        description={
          <p>
            We make signs, banners, displays, flags, business cards, apparel and wall art, and we build the tools that let
            you design, price and preview them yourself. Everything is reviewed by a person and produced from our shop in
            Chandler, Arizona.
          </p>
        }
        actions={[
          { label: "Shop products", href: "/shop", variant: "lime", icon: ArrowRight, iconAfter: true },
          { label: "Talk to us", href: "/contact", variant: "outline" },
        ]}
        aside={
          <HeroChipCloud
            centerIcon={Store}
            centerLabel="Print, design & install"
            centerCaption="Chandler, Arizona"
            chips={[
              { icon: SignpostBig, label: "Signs & banners" },
              { icon: Shirt, label: "Apparel" },
              { icon: PanelsTopLeft, label: "Wall Studio" },
              { icon: Sparkles, label: "AI Design" },
              { icon: IdCard, label: "Business cards" },
              { icon: PhoneCall, label: "Real people" },
            ]}
          />
        }
      />

      {/* What we do */}
      <section className={SECTION_Y}>
        <div className={CONTAINER}>
          <div className="mk-reveal flex flex-wrap items-end justify-between gap-6">
            <div className="max-w-[720px]">
              <p className={EYEBROW}>What we do</p>
              <h2 className={`${H2} mt-3`}>Everything your brand puts in front of people.</h2>
            </div>
            <a href="/shop" className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-zinc-900 underline-offset-4 hover:underline dark:text-zinc-100">
              Browse the shop <ArrowRight className="h-4 w-4" aria-hidden />
            </a>
          </div>

          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {SERVICES.map((s) => {
              const Icon = s.icon;
              return (
                <a
                  key={s.title}
                  href={s.href}
                  className="mk-reveal group flex flex-col rounded-2xl border border-zinc-200 bg-white p-6 transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:border-zinc-900 hover:shadow-[0_18px_40px_-28px_rgba(24,24,27,0.5)] motion-reduce:hover:translate-y-0 dark:border-zinc-800 dark:bg-zinc-900/60 dark:hover:border-zinc-500"
                >
                  <span className="grid h-11 w-11 place-items-center rounded-xl border border-zinc-200 bg-zinc-50 text-zinc-900 transition-colors group-hover:border-zinc-900 group-hover:bg-[#aeff00] dark:border-zinc-700 dark:bg-zinc-800 dark:text-[#aeff00] dark:group-hover:border-[#aeff00] dark:group-hover:text-zinc-900">
                    <Icon className="h-5 w-5" strokeWidth={1.75} aria-hidden />
                  </span>
                  <h3 className="mt-5 text-[17px] font-semibold text-zinc-900 dark:text-zinc-50">{s.title}</h3>
                  <p className="mt-1.5 flex-1 text-[14.5px] leading-relaxed text-zinc-600 dark:text-zinc-400">{s.desc}</p>
                  <ArrowRight className="mt-4 h-4 w-4 text-zinc-400 transition-[transform,color] group-hover:translate-x-0.5 group-hover:text-zinc-900 dark:group-hover:text-zinc-100" aria-hidden />
                </a>
              );
            })}
          </div>
        </div>
      </section>

      {/* Tools */}
      <section className={`${SECTION_Y} border-y border-zinc-200 bg-[#fafaf9] dark:border-zinc-800 dark:bg-zinc-900/40`}>
        <div className={`${CONTAINER} grid gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] lg:gap-20`}>
          <div className="mk-reveal">
            <p className={EYEBROW}>Our technology</p>
            <h2 className={`${H2} mt-3`}>Self-serve tools, built in-house.</h2>
            <p className="mt-4 max-w-[52ch] text-[17px] leading-relaxed text-zinc-600 dark:text-zinc-400">
              Ordering print used to mean emailing for a quote and waiting on proofs. We built the tools so you can do it
              in one sitting, and see the result before anything is made.
            </p>
            <a href="/mission" className="mt-6 inline-flex items-center gap-1.5 text-[15px] font-semibold text-zinc-900 underline-offset-4 hover:underline dark:text-zinc-100">
              Why we build them <ArrowRight className="h-4 w-4" aria-hidden />
            </a>
          </div>
          <ul className="grid gap-4 sm:grid-cols-2">
            {TOOLS.map((t) => {
              const Icon = t.icon;
              return (
                <li key={t.title} className="mk-reveal rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
                  <Icon className="h-6 w-6 text-zinc-900 dark:text-[#aeff00]" strokeWidth={1.75} aria-hidden />
                  <h3 className="mt-4 text-[17px] font-semibold text-zinc-900 dark:text-zinc-50">{t.title}</h3>
                  <p className="mt-1.5 text-[14.5px] leading-relaxed text-zinc-600 dark:text-zinc-400">{t.desc}</p>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      {/* How ordering works */}
      <section className={SECTION_Y}>
        <div className={CONTAINER}>
          <div className="mk-reveal max-w-[720px]">
            <p className={EYEBROW}>How ordering works</p>
            <h2 className={`${H2} mt-3`}>Four steps, one price, no runaround.</h2>
          </div>
          <ol className="relative mt-12 grid gap-8 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
            <span aria-hidden className="absolute left-6 right-6 top-6 hidden h-px bg-zinc-200 dark:bg-zinc-800 lg:block" />
            {STEPS.map((s, i) => {
              const Icon = s.icon;
              return (
                <li key={s.title} className="mk-reveal relative">
                  <span className="relative grid h-12 w-12 place-items-center rounded-xl border-2 border-zinc-900 bg-white text-zinc-900 dark:border-zinc-600 dark:bg-zinc-950 dark:text-[#aeff00]">
                    <Icon className="h-5 w-5" strokeWidth={1.75} aria-hidden />
                  </span>
                  <p className="mt-5 text-[13px] font-semibold tabular-nums text-zinc-400">Step {i + 1}</p>
                  <h3 className="mt-1 text-[17px] font-semibold text-zinc-900 dark:text-zinc-50">{s.title}</h3>
                  <p className="mt-1.5 text-[14.5px] leading-relaxed text-zinc-600 dark:text-zinc-400">{s.desc}</p>
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      {/* Story + local */}
      <section className={`${SECTION_Y} border-y border-zinc-200 bg-[#fafaf9] dark:border-zinc-800 dark:bg-zinc-900/40`}>
        <div className={`${CONTAINER} grid gap-12 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:gap-20`}>
          <div className="mk-reveal">
            <p className={EYEBROW}>Our story</p>
            <h2 className={`${H2} mt-3`}>Born from a frustration with bad print.</h2>
            <div className="mt-6 max-w-[64ch] space-y-5 text-[16.5px] leading-relaxed text-zinc-600 dark:text-zinc-400">
              <p>
                In 2019, founder Jeremy Waters was running a small design agency and watching clients overpay for mediocre
                banners, signs and business cards, usually from large online print shops with no real quality control.
              </p>
              <p>
                He started controlp.io with a simple premise: use the same wholesale production the agencies use, add a
                proper pre-press review, and pass the savings on. No fluff, no upsells, no &ldquo;rush fee&rdquo; that
                still takes four days.
              </p>
              <p>
                Today we partner with <strong className="font-semibold text-zinc-900 dark:text-zinc-100">4Over</strong>,{" "}
                <strong className="font-semibold text-zinc-900 dark:text-zinc-100">B2Sign</strong> and{" "}
                <strong className="font-semibold text-zinc-900 dark:text-zinc-100">Max Pro Films</strong>, and build our own
                tools on top: the designer, AI Design and Wall Studio. Design services start at $85 when you&apos;d rather
                hand the artwork to us.
              </p>
            </div>
          </div>

          <div className="mk-reveal">
            <p className={EYEBROW}>Local production</p>
            <ul className="mt-5 divide-y divide-zinc-200 rounded-2xl border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
              {LOCAL.map((l) => {
                const Icon = l.icon;
                return (
                  <li key={l.title} className="flex gap-4 p-5">
                    <Icon className="mt-0.5 h-5 w-5 shrink-0 text-zinc-900 dark:text-[#aeff00]" strokeWidth={1.75} aria-hidden />
                    <div>
                      <h3 className="text-[15.5px] font-semibold text-zinc-900 dark:text-zinc-50">{l.title}</h3>
                      <p className="mt-0.5 text-[14.5px] leading-relaxed text-zinc-600 dark:text-zinc-400">{l.desc}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </section>

      {/* Values */}
      <section className={SECTION_Y}>
        <div className={CONTAINER}>
          <div className="mk-reveal max-w-[720px]">
            <p className={EYEBROW}>What we believe</p>
            <h2 className={`${H2} mt-3`}>The basics, done every time.</h2>
          </div>
          <div className="mt-12 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
            {VALUES.map((v) => (
              <div key={v.title} className="mk-reveal border-t-2 border-zinc-900 pt-5 dark:border-[#aeff00]">
                <h3 className="text-[17px] font-semibold text-zinc-900 dark:text-zinc-50">{v.title}</h3>
                <p className="mt-2 text-[14.5px] leading-relaxed text-zinc-600 dark:text-zinc-400">{v.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {SHOW_STATS && (
        <section className="border-y border-zinc-200 bg-zinc-50 py-12 dark:border-zinc-800 dark:bg-zinc-900/40">
          <div className={`${CONTAINER} grid grid-cols-2 gap-8 sm:grid-cols-3`}>
            {STATS.map((s) => (
              <div key={s.label} className="text-center">
                <div className="text-3xl font-bold text-zinc-900 dark:text-zinc-100">{s.value}</div>
                <div className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">{s.label}</div>
              </div>
            ))}
          </div>
        </section>
      )}

      {SHOW_TEAM && (
        <section id="team" className="border-t border-zinc-200 bg-zinc-50 py-14 dark:border-zinc-800 dark:bg-zinc-900/40">
          <div className={CONTAINER}>
            <h2 className="mb-8 text-2xl font-bold text-zinc-900 dark:text-zinc-100">The team</h2>
            <div className="grid gap-6 sm:grid-cols-3">
              {TEAM.map((member) => (
                <div key={member.name} className="rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
                  <div
                    className="mb-4 flex h-14 w-14 items-center justify-center rounded-full text-xl font-bold text-zinc-900"
                    style={{ backgroundColor: member.color }}
                  >
                    {member.initials}
                  </div>
                  <div className="mb-0.5 font-semibold text-zinc-900 dark:text-zinc-100">{member.name}</div>
                  <div className="mb-3 text-sm font-medium text-zinc-400">{member.role}</div>
                  <p className="text-[14px] leading-relaxed text-zinc-500 dark:text-zinc-400">{member.bio}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {SHOW_MISSION && (
        <section id="mission" className="py-14 text-center">
          <div className={`${CONTAINER} max-w-3xl`}>
            <h2 className="mb-4 text-2xl font-bold text-zinc-900 dark:text-zinc-100">Our mission</h2>
            <p className="mb-8 text-lg leading-relaxed text-zinc-500 dark:text-zinc-400">
              To make professional-quality print accessible to every local business, not just those with big marketing
              budgets or agency relationships. If your brand deserves to look good, we&apos;ll make it happen — fast, fairly
              priced, and without the runaround.
            </p>
            <a href="/mission" className="font-semibold text-zinc-900 underline dark:text-zinc-100">Read our mission</a>
          </div>
        </section>
      )}

      <CtaSection
        eyebrow="Work with us"
        title="Got a project in mind?"
        accent="Let's make it."
        description="Start an order with live pricing, send us your idea for a quote, or call and talk it through with a person."
        actions={[
          { label: "Start my order", href: "/shop", variant: "lime" },
          { label: "Request a quote", href: "/contact", variant: "outline" },
        ]}
      />
    </div>
  );
}
