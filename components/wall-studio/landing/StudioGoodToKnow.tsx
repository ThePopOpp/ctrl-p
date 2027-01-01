import { BadgeDollarSign, Package, Ruler, Scissors, Share2, SquareDashed } from "lucide-react";

import { SectionHeading, WS_CONTAINER } from "@/components/wall-studio/landing/SectionHeading";
import { cn } from "@/lib/utils";
import { money } from "@/lib/wall-studio/pricing";
import type { PricingRules } from "@/lib/wall-studio/types";

/** Short facts about pricing and the visualizer. Everything here is how the studio works today. */
export function StudioGoodToKnow({ rules }: { rules: PricingRules }) {
  const items = [
    {
      icon: BadgeDollarSign,
      title: "Priced by the square foot",
      body: "Every design shows its price per square foot. Enter your wall's width and height and the cart does the math.",
    },
    {
      icon: SquareDashed,
      title: `${rules.minSqft} sq ft minimum`,
      body: `Walls under ${rules.minSqft} sq ft are billed at ${rules.minSqft} sq ft per panel. Bigger walls pay only for their size.`,
    },
    {
      icon: Scissors,
      title: "Cutouts are free",
      body: "Cut around windows, doors and fixtures in the visualizer. Cutouts never change the price.",
    },
    {
      icon: Ruler,
      title: "Slats shown true to size",
      body: "Slat, fluted and tambour panels are drawn at their real width for the wall you measure, so what you see is what goes up.",
    },
    {
      icon: Share2,
      title: "Save and share a look",
      body: "Save your wall with its design and send the link to a partner, client or landlord before you order.",
    },
    {
      icon: Package,
      title: "Installation is optional",
      body: `Order the material on its own, or add installation. Install visits have a ${money(rules.serviceFloor)} minimum.`,
    },
  ];

  return (
    <section aria-labelledby="ws-faq-title" className="border-t border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900/40">
      <div className={cn(WS_CONTAINER, "py-14 lg:py-20")}>
        <SectionHeading eyebrow="Good to know" title={<span id="ws-faq-title">The short version</span>} />
        <dl className="grid gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((it) => {
            const Icon = it.icon;
            return (
              <div key={it.title} className="flex gap-3.5">
                <Icon className="ws-accent-text mt-0.5 h-5 w-5 shrink-0" strokeWidth={1.75} aria-hidden />
                <div>
                  <dt className="text-[15px] font-semibold text-zinc-900 dark:text-zinc-100">{it.title}</dt>
                  <dd className="mt-1 text-[13.5px] leading-relaxed text-zinc-600 dark:text-zinc-400">{it.body}</dd>
                </div>
              </div>
            );
          })}
        </dl>
      </div>
    </section>
  );
}
