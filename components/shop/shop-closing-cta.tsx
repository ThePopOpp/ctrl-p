import Link from "next/link";

import { PHONE, cx, inkBtn } from "@/components/home-v2/ui";

const whiteBtn =
  "inline-flex min-h-[50px] items-center justify-center whitespace-nowrap rounded-[10px] border-2 border-zinc-900 bg-white px-[18px] text-base font-bold text-zinc-900 transition-colors hover:bg-zinc-100 md:px-6 max-md:w-full";

/**
 * The shop's closing band, in the homepage's lime "Ready? Hit print." style, so
 * the catalog ends on a clear section before the site footer instead of running
 * from the pagination straight into a white-on-white footer.
 */
export function ShopClosingCta() {
  return (
    <section className="border-y-2 border-zinc-900 bg-[#aeff00] text-zinc-900">
      <div className="mx-auto grid w-full max-w-7xl items-end gap-x-16 gap-y-8 px-4 py-[clamp(44px,5vw,72px)] lg:grid-cols-2">
        <div>
          <h2 className="m-0 text-[clamp(40px,6vw,80px)] font-extrabold leading-[0.92] tracking-[-0.045em]">
            Don&apos;t see it?
            <br />
            We&apos;ll print it.
          </h2>
          <div className="mt-7 flex flex-wrap gap-x-4 gap-y-3">
            <Link href="/contact" className={cx(inkBtn, "dark:border-zinc-900 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-700")}>
              Request a custom quote
            </Link>
            <a href={PHONE.tel} className={whiteBtn}>
              Call {PHONE.label}
            </a>
          </div>
        </div>
        <div>
          <div className="mb-3 text-xl font-bold">Custom sizes, materials and one-off builds</div>
          <p className="mb-4 mt-0 max-w-[32em] text-[15px] text-zinc-800">
            Send us a photo, a sketch or a question and we&apos;ll get back to you with options and a price.
          </p>
          <div className="flex flex-wrap gap-3">
            <a href={PHONE.sms} className={whiteBtn}>
              Text {PHONE.label}
            </a>
            <a href="mailto:hello@controlp.io" className={whiteBtn}>
              hello@controlp.io
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
