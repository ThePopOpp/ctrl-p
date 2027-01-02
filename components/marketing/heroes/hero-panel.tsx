import { cn } from "@/lib/utils";
import { MarketingMotion } from "@/components/marketing/motion";

/**
 * The card the animated hero visuals sit in: a header row with a live dot,
 * a title and a right-hand status, a body on the faint graph-paper grid, and
 * an optional footer. Server-safe (no hooks).
 */
export function HeroPanel({
  title,
  status,
  footer,
  children,
  className,
  bodyClassName,
}: {
  title: React.ReactNode;
  status?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <div
      className={cn(
        "relative mx-auto w-full max-w-[600px] overflow-hidden rounded-[28px] border border-zinc-200 bg-white/85 shadow-[0_30px_60px_-40px_rgba(24,24,27,0.45)] backdrop-blur-sm dark:border-zinc-800 dark:bg-zinc-900/70 dark:shadow-[0_30px_60px_-40px_rgba(0,0,0,0.9)]",
        className,
      )}
    >
      <MarketingMotion />
      <div className="flex items-center justify-between gap-3 border-b border-zinc-200 px-5 py-3.5 dark:border-zinc-800">
        <div className="flex min-w-0 items-center gap-2.5 text-[13px] font-semibold text-zinc-900 dark:text-zinc-100">
          <span aria-hidden className="relative flex h-2 w-2 shrink-0">
            <span className="mk-ping absolute inline-flex h-full w-full rounded-full bg-[#aeff00]" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-[#aeff00] ring-1 ring-zinc-900/20" />
          </span>
          <span className="truncate">{title}</span>
        </div>
        {status && <div className="shrink-0 text-[12px] font-medium text-zinc-500 dark:text-zinc-400">{status}</div>}
      </div>
      <div className={cn("relative", bodyClassName)}>
        <div aria-hidden className="mk-grid pointer-events-none absolute inset-0 [mask-image:radial-gradient(ellipse_at_50%_45%,#000_15%,transparent_72%)]" />
        {children}
      </div>
      {footer && <div className="border-t border-zinc-200 px-5 py-3 dark:border-zinc-800">{footer}</div>}
    </div>
  );
}

/** A small rounded pill for panel headers and footers. */
export function HeroPill({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-2.5 py-1 text-[11.5px] font-semibold text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200",
        className,
      )}
    >
      {children}
    </span>
  );
}
