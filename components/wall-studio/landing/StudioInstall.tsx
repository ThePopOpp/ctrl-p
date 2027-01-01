import { CalendarClock, MapPin, ReceiptText, Wrench } from "lucide-react";

import type { Family } from "@/components/wall-studio/landing/families";
import { SectionHeading, WS_CONTAINER } from "@/components/wall-studio/landing/SectionHeading";
import { StudioActionButton } from "@/components/wall-studio/landing/StudioActions";
import { cn } from "@/lib/utils";
import { money } from "@/lib/wall-studio/pricing";
import type { PricingRules } from "@/lib/wall-studio/types";

const pct = (f: number) => `${Math.round(f * 100)}%`;

/** Installation and services: who installs, how it's priced (from ws_pricing_rules), and the ways to book. */
export function StudioInstall({ families, rules }: { families: Family[]; rules: PricingRules }) {
  const points = [
    {
      icon: MapPin,
      title: "Local to the Valley",
      body: `Installed by our crew from Chandler, AZ, across the greater Phoenix area. The first ${rules.travelFreeMiles} miles of travel are included, then ${money(rules.travelPerMile)} a mile.`,
    },
    {
      icon: ReceiptText,
      title: "A quote built from your cart",
      body: "Wall size, height and finish set the labor. Add interior or exterior, surface condition, removal of old material and prep, and see the total before you book.",
    },
    {
      icon: CalendarClock,
      title: "Pick a time window",
      body: `Choose a morning, midday or afternoon window. Need it within ${rules.rushWindowDays} days? Rush scheduling is +${pct(rules.rushPct)}.`,
    },
    {
      icon: Wrench,
      title: "Tall walls handled",
      body: `Walls over ${rules.heightLadderThreshold} ft add ${pct(rules.heightLadderPct)}; over ${rules.heightLiftThreshold} ft we bring a lift or scaffold (+${pct(rules.heightLiftPct)} and ${money(rules.heightLiftFlat)}).`,
    },
  ];

  return (
    <section aria-labelledby="ws-install-title" className={cn(WS_CONTAINER, "py-14 lg:py-20")}>
      <div className="grid gap-10 lg:grid-cols-[1.1fr_1fr] lg:gap-14">
        <div>
          <SectionHeading
            className="mb-6"
            eyebrow="Installation"
            title={<span id="ws-install-title">Ordered online, installed by our local crew</span>}
            intro="Every Wall Studio finish can be installed for you. Build a quote from what's in your cart, then book a visit."
          />

          <ul className="grid gap-5 sm:grid-cols-2">
            {points.map((p) => {
              const Icon = p.icon;
              return (
                <li key={p.title} className="flex gap-3.5">
                  <span className="ws-accent-text mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-zinc-200 dark:border-zinc-800">
                    <Icon className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden />
                  </span>
                  <div>
                    <h3 className="text-[15px] font-semibold text-zinc-900 dark:text-zinc-100">{p.title}</h3>
                    <p className="mt-1 text-[13.5px] leading-relaxed text-zinc-600 dark:text-zinc-400">{p.body}</p>
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="mt-8 flex flex-wrap gap-3">
            <StudioActionButton
              action="install"
              className="inline-flex items-center rounded-md px-5 py-2.5 text-[15px] font-semibold text-white transition-opacity hover:opacity-90"
              style={{ backgroundColor: "var(--ws-accent)" }}
            >
              Installation quote
            </StudioActionButton>
            <StudioActionButton
              action="booking"
              className="inline-flex items-center rounded-md border border-zinc-300 px-5 py-2.5 text-[15px] font-medium text-zinc-900 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-800"
            >
              Book installation
            </StudioActionButton>
          </div>
        </div>

        {/* Rate card, straight from the catalog and pricing rules. */}
        <div className="self-start overflow-hidden rounded-2xl border border-zinc-200 dark:border-zinc-800">
          <div className="border-b border-zinc-200 bg-zinc-50 px-5 py-4 dark:border-zinc-800 dark:bg-zinc-900/60">
            <h3 className="text-[15px] font-semibold text-zinc-900 dark:text-zinc-100">Pricing at a glance</h3>
            <p className="mt-0.5 text-[12.5px] text-zinc-500">Per square foot. Material and installation are priced separately.</p>
          </div>
          <table className="w-full text-left text-[13.5px]">
            <thead>
              <tr className="text-[11px] uppercase tracking-[0.08em] text-zinc-500">
                <th scope="col" className="px-5 pb-2 pt-4 font-medium">Finish</th>
                <th scope="col" className="px-3 pb-2 pt-4 text-right font-medium">Material from</th>
                <th scope="col" className="px-5 pb-2 pt-4 text-right font-medium">Install from</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
              {families.map((f) => (
                <tr key={f.category}>
                  <th scope="row" className="px-5 py-2.5 font-medium text-zinc-900 dark:text-zinc-100">
                    {f.label}
                  </th>
                  <td className="px-3 py-2.5 text-right tabular-nums text-zinc-700 dark:text-zinc-300">{money(f.fromPrice)}</td>
                  <td className="px-5 py-2.5 text-right tabular-nums text-zinc-700 dark:text-zinc-300">{money(f.installRate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="border-t border-zinc-200 px-5 py-3.5 text-[12px] leading-relaxed text-zinc-500 dark:border-zinc-800">
            {rules.minSqft} sq ft minimum per panel. Installation has a {money(rules.serviceFloor)} minimum service call; exterior
            walls add {pct(rules.exteriorPct)}.
          </p>
        </div>
      </div>
    </section>
  );
}
