import { Mail, MessageSquareText, Phone } from "lucide-react";

import { cn } from "@/lib/utils";
import { ActionLink, type MarketingAction } from "@/components/marketing/action-link";
import { CONTAINER, PHONE } from "@/components/marketing/brand";
import { MarketingMotion } from "@/components/marketing/motion";

export type CtaSectionProps = {
  eyebrow?: string;
  title: React.ReactNode;
  /** Accent phrase, shown in brand lime after the title. */
  accent?: React.ReactNode;
  description?: React.ReactNode;
  /** Buttons. The first is usually the lime "key" button. */
  actions: MarketingAction[];
  /** Show the call / text / email row. Default true. */
  showContact?: boolean;
  className?: string;
};

/**
 * Closing call to action for the marketing pages: a near-black card (in both
 * color modes) with the faint grid, a lime glow and the brand lime accent,
 * inside the nav-aligned container.
 */
export function CtaSection({ eyebrow, title, accent, description, actions, showContact = true, className }: CtaSectionProps) {
  return (
    <section className={cn("py-16 lg:py-24", className)}>
      <MarketingMotion />
      <div className={CONTAINER}>
        <div className="mk-reveal relative isolate overflow-hidden rounded-[28px] border border-zinc-900 bg-zinc-950 px-6 py-12 text-white sm:px-10 lg:px-14 lg:py-16 dark:border-zinc-800 dark:bg-zinc-900">
          <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
            <div className="mk-grid mk-grid-dark absolute inset-0 [mask-image:radial-gradient(ellipse_70%_90%_at_85%_10%,#000_15%,transparent_70%)]" />
            <div className="mk-glow absolute -right-24 -top-40 h-[420px] w-[520px] rounded-full bg-[radial-gradient(closest-side,rgba(174,255,0,0.28),rgba(174,255,0,0)_70%)] blur-2xl" />
          </div>

          <div className="grid items-end gap-10 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:gap-16">
            <div>
              {eyebrow && (
                <p className="mb-4 text-[12px] font-semibold uppercase tracking-[0.18em] text-[#aeff00]">{eyebrow}</p>
              )}
              <h2 className="max-w-[18ch] text-[34px] font-bold leading-[1.04] tracking-[-0.03em] [text-wrap:balance] sm:text-[46px] lg:text-[54px]">
                {title}
                {accent && (
                  <>
                    {" "}
                    <span className="text-[#aeff00]">{accent}</span>
                  </>
                )}
              </h2>
              {description && (
                <p className="mt-5 max-w-[52ch] text-[16px] leading-relaxed text-zinc-400 sm:text-[17px]">{description}</p>
              )}
            </div>

            <div className="flex flex-col gap-6">
              <div className="flex flex-wrap gap-3">
                {actions.map((a) => (
                  <ActionLink key={a.label} action={a} onDark />
                ))}
              </div>
              {showContact && (
                <ul className="grid gap-2 border-t border-white/10 pt-6 text-[14.5px] sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
                  <li>
                    <a href={PHONE.tel} className="group inline-flex items-center gap-2.5 text-zinc-300 transition-colors hover:text-white">
                      <Phone className="h-4 w-4 text-[#aeff00]" aria-hidden />
                      <span>
                        <span className="sr-only">Call </span>
                        {PHONE.label}
                      </span>
                    </a>
                  </li>
                  <li>
                    <a href={PHONE.sms} className="inline-flex items-center gap-2.5 text-zinc-300 transition-colors hover:text-white">
                      <MessageSquareText className="h-4 w-4 text-[#aeff00]" aria-hidden />
                      Text us
                    </a>
                  </li>
                  <li>
                    <a href="mailto:hello@controlp.io" className="inline-flex items-center gap-2.5 text-zinc-300 transition-colors hover:text-white">
                      <Mail className="h-4 w-4 text-[#aeff00]" aria-hidden />
                      hello@controlp.io
                    </a>
                  </li>
                </ul>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
