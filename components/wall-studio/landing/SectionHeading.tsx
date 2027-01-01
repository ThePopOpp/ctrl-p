import { cn } from "@/lib/utils";

/** Eyebrow + heading + optional intro, in the Wall Studio hero's type scale. */
export function SectionHeading({
  eyebrow,
  title,
  intro,
  className,
  children,
}: {
  eyebrow: string;
  title: React.ReactNode;
  intro?: React.ReactNode;
  className?: string;
  /** Right-hand slot (e.g. a link), shown beside the heading on wide screens. */
  children?: React.ReactNode;
}) {
  return (
    <div className={cn("mb-8 flex flex-wrap items-end justify-between gap-x-8 gap-y-4", className)}>
      <div className="max-w-[62ch]">
        <p className="ws-accent-text mb-2 text-[11px] font-semibold uppercase tracking-[0.15em]">
          {eyebrow}
        </p>
        <h2 className="text-[28px] font-bold leading-[1.1] tracking-tight text-zinc-900 dark:text-zinc-50 lg:text-[36px]">
          {title}
        </h2>
        {intro && <p className="mt-3 text-[15px] leading-relaxed text-zinc-600 dark:text-zinc-400">{intro}</p>}
      </div>
      {children}
    </div>
  );
}

/** The page's content column: matches the nav container (1280px, 24px gutters). */
export const WS_CONTAINER = "mx-auto max-w-[1280px] px-6";
