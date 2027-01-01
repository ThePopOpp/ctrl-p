import type { Metadata } from "next";
import {
  ArrowRight,
  BadgeCheck,
  Calculator,
  FileCheck2,
  ImageIcon,
  MapPin,
  MessagesSquare,
  PanelsTopLeft,
  PenTool,
  PhoneCall,
  ReceiptText,
  ScanSearch,
  SlidersHorizontal,
  Sparkles,
  Target,
  Truck,
  Upload,
  Zap,
  type LucideIcon,
} from "lucide-react";

import { CardSlider } from "@/components/marketing/card-slider";
import { CtaSection } from "@/components/marketing/cta-section";
import { CONTAINER, EYEBROW, H2, PHONE, SECTION_Y } from "@/components/marketing/brand";
import { HeroChipCloud, PageHero } from "@/components/marketing/page-hero";

export const metadata: Metadata = {
  title: "Mission — controlp.io",
  description:
    "Ctrl+P makes professional print and custom products accessible to every business, brand and individual, with self-serve design tools backed by real people and local production in Chandler, Arizona.",
};

type Card = { icon: LucideIcon; title: string; desc: string };

const VALUES: Card[] = [
  {
    icon: BadgeCheck,
    title: "Quality is non-negotiable",
    desc: "The same materials, equipment and standards on a $30 order as on a $3,000 one. If something doesn't meet our standard, we fix it before you ever see it.",
  },
  {
    icon: Zap,
    title: "Speed matters",
    desc: "Local businesses often need things yesterday, so the whole workflow is built for fast turnaround. Most orders ship in 3–5 business days, with rush options when you truly need it.",
  },
  {
    icon: ReceiptText,
    title: "Fair, transparent pricing",
    desc: "No hidden fees and no setup charge buried in checkout. The price you see while you configure is the price you pay, and volume discounts apply automatically.",
  },
  {
    icon: PhoneCall,
    title: "Humans answer the phone",
    desc: `Call ${PHONE.label} and a real person picks up. Emails and texts get a reply within 4 business hours. It should be the bare minimum; apparently it's rare enough to mention.`,
  },
  {
    icon: ScanSearch,
    title: "Every file gets reviewed",
    desc: "Before anything goes to press, a person checks your artwork for resolution, bleed, color space and fonts. Most online print shops skip this. We think it's essential.",
  },
  {
    icon: MapPin,
    title: "Local first",
    desc: "Rooted in Chandler, Arizona and built around local businesses: same-day pickup, local installation, and showing up in person when it matters.",
  },
];

const OBJECTIVES = [
  {
    title: "Put the tools in your hands",
    desc: "Design, pricing, proofs and mockups used to live behind a print shop's counter. We put them online, so anyone can make something professional without waiting on a quote or an agency.",
  },
  {
    title: "Keep the price honest and visible",
    desc: "Every option you pick updates the price as you go. No call-for-pricing, no surprises at checkout, and discounts that apply on their own.",
  },
  {
    title: "Stay human, and stay local",
    desc: "Software does the busywork; people do the judgment. Every file is reviewed, the phone gets answered, and the work is produced, picked up and installed close to home.",
  },
];

const BUILDING: (Card & { href: string; cta: string })[] = [
  {
    icon: PenTool,
    title: "Online product designer",
    desc: "Start from a template or a blank canvas, add your logo and text, and see it on the actual product.",
    href: "/designer.html",
    cta: "Open the designer",
  },
  {
    icon: Sparkles,
    title: "AI Design",
    desc: "No designer? Describe what you need and the AI design tool drafts it, ready for print. Ask for changes in plain words.",
    href: "/designer.html?ai=1",
    cta: "Try AI Design",
  },
  {
    icon: Calculator,
    title: "Configurators with live pricing",
    desc: "Pick a size, material, finish and quantity, and the price updates with every choice. What you see is what you pay.",
    href: "/shop",
    cta: "Shop products",
  },
  {
    icon: ImageIcon,
    title: "Photoreal mockups",
    desc: "Start from a template or your own art and preview it on the product before it's printed, so the first time you see it isn't when the box arrives.",
    href: "/templates",
    cta: "Start from a template",
  },
  {
    icon: PanelsTopLeft,
    title: "Wall Studio",
    desc: "Put wallpaper, wall wraps, panels, Roman clay, Venetian plaster, cladding or window film on a photo of your wall in real perspective, then order and book installation.",
    href: "/studio",
    cta: "Open Wall Studio",
  },
  {
    icon: MessagesSquare,
    title: "AI assistant, real people",
    desc: "Ask the assistant about products, file prep or your order any time. When it matters, a person on our team takes it from there.",
    href: "/faq",
    cta: "Get answers",
  },
];

const HOW: Card[] = [
  { icon: Upload, title: "Design or upload", desc: "Use the designer or AI Design, start from a template, upload finished artwork, or hire one of our designers." },
  { icon: SlidersHorizontal, title: "See the price as you go", desc: "Configure size, material, finish and quantity. The price is live and final." },
  { icon: FileCheck2, title: "A person checks every file", desc: "Pre-press review for resolution, bleed, color and fonts before anything is printed." },
  { icon: Truck, title: "Made, shipped or installed", desc: "Produced for pickup in Chandler, shipped nationwide, or installed by our crew in the Phoenix area." },
];

export default function MissionPage() {
  return (
    <div className="min-h-screen bg-white dark:bg-zinc-950">
      <PageHero
        eyebrow="Our mission"
        title="Professional print and custom products,"
        accent="for everyone."
        description={
          <p>
            Ctrl+P puts the tools print shops keep behind the counter, from design and live pricing to proofs and mockups, in
            the hands of every business, brand and individual. Then we back them with real people and production in
            Chandler, Arizona.
          </p>
        }
        actions={[
          { label: "Start designing", href: "/designer.html", variant: "lime", icon: ArrowRight, iconAfter: true },
          { label: "Explore Wall Studio", href: "/studio", variant: "outline" },
        ]}
        aside={
          <HeroChipCloud
            centerIcon={Target}
            centerLabel="Customize anything"
            centerCaption="Self-serve tools, real people"
            chips={[
              { icon: PenTool, label: "Online designer" },
              { icon: Sparkles, label: "AI Design" },
              { icon: Calculator, label: "Live pricing" },
              { icon: PanelsTopLeft, label: "Wall Studio" },
              { icon: ScanSearch, label: "File review" },
              { icon: MapPin, label: "Made in Chandler" },
            ]}
          />
        }
      />

      {/* Mission statement + objectives */}
      <section className={SECTION_Y}>
        <div className={`${CONTAINER} grid gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-20`}>
          <div className="mk-reveal">
            <p className={EYEBROW}>Why we exist</p>
            <p className="mt-5 text-[26px] font-semibold leading-[1.25] tracking-[-0.02em] text-zinc-900 [text-wrap:balance] dark:text-zinc-50 sm:text-[32px]">
              Our mission is to make professional print and custom products accessible to everyone, not just those with big
              budgets or an agency on call.
            </p>
            <p className="mt-6 max-w-[56ch] text-[17px] leading-relaxed text-zinc-600 dark:text-zinc-400">
              If your brand deserves to look good, you shouldn&apos;t need a designer, a sales rep and three emails to get a
              price. You should be able to design it yourself, see exactly what it costs, and trust that a real person will
              make sure it comes out right.
            </p>
          </div>

          <ol className="space-y-4">
            {OBJECTIVES.map((o, i) => (
              <li
                key={o.title}
                className="mk-reveal flex gap-5 rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900/60"
              >
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border-2 border-zinc-900 bg-[#aeff00] text-[14px] font-bold text-zinc-900 dark:border-zinc-950">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <div>
                  <h3 className="text-[18px] font-semibold text-zinc-900 dark:text-zinc-50">{o.title}</h3>
                  <p className="mt-1.5 text-[15px] leading-relaxed text-zinc-600 dark:text-zinc-400">{o.desc}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Values slider */}
      <section className={`${SECTION_Y} border-y border-zinc-200 bg-[#fafaf9] dark:border-zinc-800 dark:bg-zinc-900/40`}>
        <div className={CONTAINER}>
          <CardSlider
            label="What we stand for"
            header={
              <>
                <p className={EYEBROW}>What we stand for</p>
                <h2 className={`${H2} mt-3`}>Six promises behind every order.</h2>
              </>
            }
          >
            {VALUES.map((v) => (
              <ValueCard key={v.title} {...v} />
            ))}
          </CardSlider>
        </div>
      </section>

      {/* What we're building */}
      <section className={SECTION_Y}>
        <div className={CONTAINER}>
          <div className="mk-reveal max-w-[720px]">
            <p className={EYEBROW}>What we&apos;re building</p>
            <h2 className={`${H2} mt-3`}>Technology that lets you customize anything yourself.</h2>
            <p className="mt-4 text-[17px] leading-relaxed text-zinc-600 dark:text-zinc-400">
              We&apos;re a print shop that builds its own software. Every tool below exists to take a step out of the
              back-and-forth and hand the controls to you.
            </p>
          </div>

          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {BUILDING.map((b) => {
              const Icon = b.icon;
              return (
                <a
                  key={b.title}
                  href={b.href}
                  className="mk-reveal group flex flex-col rounded-2xl border border-zinc-200 bg-white p-6 transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:border-zinc-900 hover:shadow-[0_18px_40px_-28px_rgba(24,24,27,0.5)] motion-reduce:hover:translate-y-0 dark:border-zinc-800 dark:bg-zinc-900/60 dark:hover:border-zinc-500"
                >
                  <span className="grid h-11 w-11 place-items-center rounded-xl border border-zinc-200 bg-zinc-50 text-zinc-900 transition-colors group-hover:border-zinc-900 group-hover:bg-[#aeff00] dark:border-zinc-700 dark:bg-zinc-800 dark:text-[#aeff00] dark:group-hover:border-[#aeff00] dark:group-hover:text-zinc-900">
                    <Icon className="h-5 w-5" strokeWidth={1.75} aria-hidden />
                  </span>
                  <h3 className="mt-5 text-[18px] font-semibold text-zinc-900 dark:text-zinc-50">{b.title}</h3>
                  <p className="mt-2 flex-1 text-[15px] leading-relaxed text-zinc-600 dark:text-zinc-400">{b.desc}</p>
                  <span className="mt-5 inline-flex items-center gap-1.5 text-[14px] font-semibold text-zinc-900 dark:text-zinc-100">
                    {b.cta}
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
                  </span>
                </a>
              );
            })}
          </div>
        </div>
      </section>

      {/* How we work */}
      <section className={`${SECTION_Y} border-y border-zinc-200 bg-[#fafaf9] dark:border-zinc-800 dark:bg-zinc-900/40`}>
        <div className={CONTAINER}>
          <div className="mk-reveal max-w-[720px]">
            <p className={EYEBROW}>How we work</p>
            <h2 className={`${H2} mt-3`}>Self-serve where it helps. Human where it counts.</h2>
          </div>
          <ol className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {HOW.map((s, i) => {
              const Icon = s.icon;
              return (
                <li key={s.title} className="mk-reveal relative rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
                  <div className="flex items-center justify-between">
                    <Icon className="h-6 w-6 text-zinc-900 dark:text-[#aeff00]" strokeWidth={1.75} aria-hidden />
                    <span className="text-[13px] font-semibold tabular-nums text-zinc-400">Step {i + 1}</span>
                  </div>
                  <h3 className="mt-6 text-[17px] font-semibold text-zinc-900 dark:text-zinc-50">{s.title}</h3>
                  <p className="mt-2 text-[15px] leading-relaxed text-zinc-600 dark:text-zinc-400">{s.desc}</p>
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      {/* Story */}
      <section className={SECTION_Y}>
        <div className={`${CONTAINER} grid gap-10 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)] lg:gap-20`}>
          <div className="mk-reveal">
            <p className={EYEBROW}>Why we started</p>
            <h2 className={`${H2} mt-3`}>Built by a designer who got tired of the gap.</h2>
          </div>
          <div className="mk-reveal max-w-[68ch] space-y-5 text-[17px] leading-relaxed text-zinc-600 dark:text-zinc-400">
            <p>
              In 2019, Jeremy Waters was running a small design agency and watching his clients get overcharged for print,
              sometimes three to four times what the same job cost through wholesale vendors. National print sites competed
              on price but delivered inconsistent quality. Local shops charged more and often couldn&apos;t turn work
              around fast.
            </p>
            <p>
              Professional-grade print was easy for agencies and large brands, and hard for the small business owner who
              needed 500 business cards or a storefront banner. controlp.io was built to close that gap: the same
              wholesale production agencies rely on, wrapped in a real quality-control process, transparent pricing and
              customer service that picks up the phone.
            </p>
            <p className="text-zinc-900 dark:text-zinc-100">
              Today that means building the tools, too: a designer, AI Design and Wall Studio, so anyone can customize
              products themselves, with our team right behind them.
            </p>
          </div>
        </div>
      </section>

      <CtaSection
        eyebrow="Let's make something"
        title="Your brand deserves to look good."
        accent="Let's print it."
        description="Design it yourself, browse products with live pricing, or talk to a person. We're here."
        actions={[
          { label: "Start my order", href: "/shop", variant: "lime" },
          { label: "Get a quote", href: "/contact", variant: "outline" },
        ]}
      />
    </div>
  );
}

function ValueCard({ icon: Icon, title, desc }: Card) {
  return (
    <article className="flex h-full flex-col rounded-2xl border border-zinc-200 bg-white p-7 dark:border-zinc-800 dark:bg-zinc-900">
      <span className="grid h-12 w-12 place-items-center rounded-xl border-2 border-zinc-900 bg-[#aeff00] text-zinc-900 shadow-[3px_3px_0_#18181b] dark:border-zinc-950 dark:shadow-[3px_3px_0_#000]">
        <Icon className="h-6 w-6" strokeWidth={1.75} aria-hidden />
      </span>
      <h3 className="mt-6 text-[19px] font-semibold text-zinc-900 dark:text-zinc-50">{title}</h3>
      <p className="mt-2.5 text-[15px] leading-relaxed text-zinc-600 dark:text-zinc-400">{desc}</p>
    </article>
  );
}
