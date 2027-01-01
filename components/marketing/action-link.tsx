import Link from "next/link";
import type { LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { inkBtn, limeBtn, outlineBtn } from "@/components/marketing/brand";

export type MarketingAction = {
  label: string;
  href: string;
  /** lime: the brand "key" button. ink: solid black/white. outline: bordered. */
  variant?: "lime" | "ink" | "outline";
  icon?: LucideIcon;
  /** Icon after the label instead of before it. */
  iconAfter?: boolean;
};

// On the always-dark CTA surface the lime button gets a white edge and the
// outline button light borders, in both color modes.
const ON_DARK: Record<NonNullable<MarketingAction["variant"]>, string> = {
  lime: "border-white shadow-[3px_3px_0_#fff] hover:shadow-[2px_2px_0_#fff] dark:border-white",
  ink: "border-white bg-white text-zinc-900 hover:bg-zinc-200",
  outline: "border-zinc-600 bg-transparent text-white hover:border-white dark:border-zinc-600 dark:hover:border-white",
};

const BASE: Record<NonNullable<MarketingAction["variant"]>, string> = { lime: limeBtn, ink: inkBtn, outline: outlineBtn };

/** Internal pages go through next/link; tel:, mailto:, static .html and absolute URLs use <a>. */
function isRoute(href: string) {
  return href.startsWith("/") && !href.startsWith("//") && !/\.html(\?|#|$)/.test(href);
}

export function ActionLink({ action, onDark = false, className }: { action: MarketingAction; onDark?: boolean; className?: string }) {
  const variant = action.variant ?? "outline";
  const Icon = action.icon;
  const classes = cn(BASE[variant], onDark && ON_DARK[variant], "max-sm:w-full", className);
  const body = (
    <>
      {Icon && !action.iconAfter && <Icon className="h-4 w-4 shrink-0" aria-hidden />}
      {action.label}
      {Icon && action.iconAfter && <Icon className="h-4 w-4 shrink-0" aria-hidden />}
    </>
  );
  if (isRoute(action.href)) {
    return (
      <Link href={action.href} className={classes}>
        {body}
      </Link>
    );
  }
  return (
    <a href={action.href} className={classes}>
      {body}
    </a>
  );
}
