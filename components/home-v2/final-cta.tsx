import Link from "next/link";

import { PHONE, cx, inkBtn, wrap } from "@/components/home-v2/ui";

const whiteBtn =
  "inline-flex min-h-[50px] items-center justify-center whitespace-nowrap rounded-[10px] border-2 border-zinc-900 bg-white px-[18px] text-base font-bold text-zinc-900 transition-colors hover:bg-zinc-100 md:px-6 max-md:w-full";

/**
 * The lime "Ready? Hit print." band. The mockup's SMS sign-up form is replaced
 * by text/email links: the site has no SMS opt-in endpoint yet, and a form
 * that silently does nothing would lose people's numbers.
 */
export function FinalCta() {
  return (
    <section className="border-y-2 border-zinc-900 bg-[#a8ff00] text-zinc-900">
      <div className={cx(wrap, "grid items-end gap-x-[72px] gap-y-10 py-[clamp(52px,6vw,84px)] lg:grid-cols-2")}>
        <div>
          <h2 className="m-0 text-[clamp(56px,8vw,112px)] font-extrabold leading-[0.9] tracking-[-0.05em]">
            Ready?
            <br />
            Hit print.
          </h2>
          <div className="mt-8 flex flex-wrap gap-x-4 gap-y-3.5">
            <Link href="/shop" className={cx(inkBtn, "dark:border-zinc-900 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-700")}>Start my order</Link>
            <a href={PHONE.tel} className={whiteBtn}>Call {PHONE.label}</a>
          </div>
        </div>
        <div>
          <div className="mb-3 text-xl font-bold">Rather text or email?</div>
          <p className="mb-4 mt-0 max-w-[30em] text-[15px] text-zinc-800">
            Send us a photo, a sketch or a question and we&apos;ll get back to you with options and a price.
          </p>
          <div className="flex flex-wrap gap-3">
            <a href={PHONE.sms} className={whiteBtn}>Text {PHONE.label}</a>
            <a href="mailto:hello@controlp.io" className={whiteBtn}>hello@controlp.io</a>
          </div>
        </div>
      </div>
    </section>
  );
}

/** Phones only: a bar that stays at the bottom of the screen until the footer. */
export function MobileOrderBar() {
  return (
    <div className="sticky bottom-0 z-20 flex gap-2.5 border-t border-zinc-200 bg-white/95 px-5 py-3 backdrop-blur md:hidden dark:border-zinc-800 dark:bg-zinc-950/95">
      <Link
        href="/shop"
        className="inline-flex min-h-[48px] flex-1 items-center justify-center rounded-[10px] border-2 border-zinc-900 bg-[#a8ff00] text-base font-bold text-zinc-900 shadow-[3px_3px_0_#18181b]"
      >
        Start my order
      </Link>
      <a
        href={PHONE.tel}
        className="inline-flex min-h-[48px] items-center justify-center rounded-[10px] border-2 border-zinc-300 bg-white px-5 text-base font-bold text-zinc-900 dark:border-zinc-600 dark:bg-transparent dark:text-white"
      >
        Call
      </a>
    </div>
  );
}
