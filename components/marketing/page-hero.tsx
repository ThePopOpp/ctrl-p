import type { LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { ActionLink, type MarketingAction } from "@/components/marketing/action-link";
import { CONTAINER } from "@/components/marketing/brand";
import { MarketingMotion, step } from "@/components/marketing/motion";

export type PageHeroProps = {
  /** Small label in a chip above the headline ("Our mission"). */
  eyebrow?: string;
  /** Line icon in the eyebrow chip; without one the chip shows a pulsing lime dot. */
  eyebrowIcon?: LucideIcon;
  /** Headline text before the accent phrase. */
  title: React.ReactNode;
  /** Accent phrase, marked with the animated lime underline. */
  accent?: React.ReactNode;
  /** Headline text after the accent phrase. */
  titleAfter?: React.ReactNode;
  description?: React.ReactNode;
  actions?: MarketingAction[];
  /** Extra content under the actions (a search box, a meta line). */
  children?: React.ReactNode;
  /** Right-hand visual on large screens (see HeroChipCloud). */
  aside?: React.ReactNode;
  /** Show the aside below the copy on small screens instead of hiding it. */
  asideOnMobile?: boolean;
  /** compact: less vertical padding and a smaller headline (FAQ, blog). */
  size?: "default" | "compact";
  /**
   * default: copy plus a 460px visual. balanced: two equal columns on large
   * screens (for the animated diagrams), stacked on small ones.
   */
  layout?: "default" | "balanced";
  className?: string;
};

/**
 * The shared hero for the marketing pages. Its content column is the nav bar's
 * container (max-w-[1280px] px-6), so the copy starts at the logo's left edge
 * and the visual ends at the "Download app" button's right edge.
 *
 * Works in server and client components (no hooks); all motion is CSS.
 */
export function PageHero({
  eyebrow,
  eyebrowIcon: EyebrowIcon,
  title,
  accent,
  titleAfter,
  description,
  actions,
  children,
  aside,
  asideOnMobile = false,
  size = "default",
  layout = "default",
  className,
}: PageHeroProps) {
  const compact = size === "compact";
  const balanced = layout === "balanced" && !!aside;
  let i = 0;
  return (
    <section
      className={cn(
        "relative isolate overflow-hidden border-b border-zinc-200 bg-[#fafaf9] dark:border-zinc-800 dark:bg-zinc-950",
        className,
      )}
    >
      <MarketingMotion />

      {/* Backdrop: drifting grid faded toward the edges, and a soft lime glow. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="mk-grid absolute inset-0 [mask-image:radial-gradient(ellipse_75%_80%_at_70%_20%,#000_25%,transparent_75%)]" />
        <div className="mk-glow absolute -right-[10%] -top-[30%] h-[520px] w-[620px] rounded-full bg-[radial-gradient(closest-side,rgba(174,255,0,0.32),rgba(174,255,0,0)_70%)] blur-2xl dark:bg-[radial-gradient(closest-side,rgba(174,255,0,0.14),rgba(174,255,0,0)_70%)]" />
        <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-b from-transparent to-[#fafaf9] dark:to-zinc-950" />
      </div>

      <div
        className={cn(
          CONTAINER,
          "grid items-center gap-12",
          compact ? "pb-12 pt-12 lg:pb-16 lg:pt-16" : "pb-16 pt-14 lg:pb-24 lg:pt-20",
          aside && !balanced && "lg:grid-cols-[minmax(0,1fr)_minmax(0,460px)] lg:gap-16",
          balanced && "lg:grid-cols-2 lg:gap-14",
        )}
      >
        <div className="min-w-0">
          {eyebrow && (
            <p
              className="mk-rise mb-5 inline-flex items-center gap-2 rounded-full border border-zinc-200 bg-white/80 px-3 py-1.5 text-[12px] font-semibold uppercase tracking-[0.16em] text-zinc-600 backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/80 dark:text-zinc-300"
              style={step(i++)}
            >
              {EyebrowIcon ? (
                <EyebrowIcon className="h-3.5 w-3.5 text-zinc-900 dark:text-[#aeff00]" strokeWidth={2} aria-hidden />
              ) : (
                <span aria-hidden className="relative flex h-2 w-2">
                  <span className="mk-ping absolute inline-flex h-full w-full rounded-full bg-[#aeff00]" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-[#aeff00] ring-1 ring-zinc-900/20" />
                </span>
              )}
              {eyebrow}
            </p>
          )}

          <h1
            className={cn(
              "mk-rise max-w-[20ch] font-bold tracking-[-0.035em] text-zinc-900 [text-wrap:balance] dark:text-zinc-50",
              compact
                ? "text-[38px] leading-[1.05] sm:text-[48px] lg:text-[56px]"
                : balanced
                  ? "text-[42px] leading-[1.03] sm:text-[54px] lg:text-[60px]"
                  : "text-[42px] leading-[1.02] sm:text-[56px] lg:text-[68px]",
            )}
            style={step(i++)}
          >
            {title}
            {accent && (
              <>
                {" "}
                <span className="mk-accent">{accent}</span>
              </>
            )}
            {titleAfter && <> {titleAfter}</>}
          </h1>

          {description && (
            <div
              className="mk-rise mt-6 max-w-[60ch] text-[17px] leading-relaxed text-zinc-600 [text-wrap:pretty] dark:text-zinc-400 sm:text-[19px]"
              style={step(i++)}
            >
              {description}
            </div>
          )}

          {actions && actions.length > 0 && (
            <div className="mk-rise mt-8 flex flex-wrap gap-3" style={step(i++)}>
              {actions.map((a) => (
                <ActionLink key={a.label} action={a} />
              ))}
            </div>
          )}

          {children && (
            <div className="mk-rise mt-8" style={step(i++)}>
              {children}
            </div>
          )}
        </div>

        {aside && (
          <div className={cn("mk-rise min-w-0", !asideOnMobile && "hidden lg:block")} style={step(i + 1)}>
            {aside}
          </div>
        )}
      </div>
    </section>
  );
}

export type HeroChip = { icon: LucideIcon; label: string };

// Spots around the center key for up to six chips (percent of the panel).
const CHIP_SPOTS: React.CSSProperties[] = [
  { left: "6%", top: "9%" },
  { right: "5%", top: "15%" },
  { left: "3%", top: "46%" },
  { right: "3%", top: "53%" },
  { left: "9%", bottom: "9%" },
  { right: "8%", bottom: "6%" },
];

/**
 * Hero visual: a lime "key" (the P key of the logo) with line-icon chips
 * floating around it.
 */
export function HeroChipCloud({
  chips,
  centerIcon: CenterIcon,
  centerLabel,
  centerCaption,
}: {
  chips: HeroChip[];
  centerIcon: LucideIcon;
  centerLabel: string;
  centerCaption?: string;
}) {
  return (
    <div className="relative mx-auto aspect-[10/9] w-full max-w-[460px] rounded-[28px] border border-zinc-200 bg-white/70 shadow-[0_30px_60px_-40px_rgba(24,24,27,0.45)] backdrop-blur-sm dark:border-zinc-800 dark:bg-zinc-900/60">
      <div aria-hidden className="mk-grid absolute inset-0 rounded-[28px] [mask-image:radial-gradient(circle_at_50%_50%,#000_20%,transparent_70%)]" />

      {/* Center key */}
      <div className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center text-center">
        <div className="mk-float grid h-28 w-28 place-items-center rounded-[26px] border-2 border-zinc-900 bg-[#aeff00] text-zinc-900 shadow-[5px_5px_0_#18181b] dark:border-white dark:shadow-[5px_5px_0_#fff]">
          <CenterIcon className="h-11 w-11" strokeWidth={1.6} aria-hidden />
        </div>
        <div className="mt-5 text-[15px] font-semibold text-zinc-900 dark:text-zinc-50">{centerLabel}</div>
        {centerCaption && <div className="mt-0.5 max-w-[22ch] text-[13px] text-zinc-500 dark:text-zinc-400">{centerCaption}</div>}
      </div>

      {chips.slice(0, CHIP_SPOTS.length).map((chip, i) => {
        const Icon = chip.icon;
        return (
          <div key={chip.label} className="absolute" style={CHIP_SPOTS[i]}>
            <div
              className="mk-float flex items-center gap-2 whitespace-nowrap rounded-full border border-zinc-200 bg-white py-1.5 pl-1.5 pr-3.5 text-[13px] font-medium text-zinc-800 shadow-[0_8px_20px_-12px_rgba(24,24,27,0.35)] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
              style={step(i)}
            >
              <span className="grid h-7 w-7 place-items-center rounded-full bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-[#aeff00]">
                <Icon className="h-3.5 w-3.5" strokeWidth={2} aria-hidden />
              </span>
              {chip.label}
            </div>
          </div>
        );
      })}
    </div>
  );
}
