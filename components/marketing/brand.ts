// Shared tokens for the marketing pages (mission, about, FAQ, blog).
//
// BRAND_LIME is the fill of the "P" key in the ctrl+P logo
// (public/logos/logo-light-lime.svg: rgb(174,255,0)). Use it for accents so
// the pages match the logo exactly.

export const BRAND_LIME = "#aeff00";

/**
 * The nav bar's content column (components/site-nav.tsx: `max-w-[1280px]
 * mx-auto px-6`). Hero and section content sits inside this so it lines up
 * with the left edge of the logo and the right edge of "Download app".
 */
export const CONTAINER = "mx-auto w-full max-w-[1280px] px-6";

/** Vertical rhythm for content sections. */
export const SECTION_Y = "py-16 lg:py-24";

const btnBase =
  "inline-flex min-h-[46px] items-center justify-center gap-2 whitespace-nowrap rounded-lg px-5 text-[15px] font-semibold transition-[transform,box-shadow,background-color,border-color,color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-zinc-900 dark:focus-visible:ring-white dark:focus-visible:ring-offset-zinc-950";

/** Lime "key" button with the hard offset shadow the homepage uses. */
export const limeBtn = `${btnBase} border-2 border-zinc-900 bg-[#aeff00] text-zinc-900 shadow-[3px_3px_0_#18181b] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[2px_2px_0_#18181b] active:translate-x-[3px] active:translate-y-[3px] active:shadow-none dark:border-white dark:shadow-[3px_3px_0_#fff] dark:hover:shadow-[2px_2px_0_#fff]`;

/** Solid ink button. */
export const inkBtn = `${btnBase} border-2 border-zinc-900 bg-zinc-900 text-white hover:bg-zinc-700 dark:border-white dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200`;

/** Outline button. */
export const outlineBtn = `${btnBase} border-2 border-zinc-300 bg-white text-zinc-900 hover:border-zinc-900 dark:border-zinc-700 dark:bg-transparent dark:text-zinc-100 dark:hover:border-zinc-300`;

/** Small uppercase label above section headings. */
export const EYEBROW = "text-[12px] font-semibold uppercase tracking-[0.18em] text-zinc-500 dark:text-zinc-400";

/** Section heading (h2). */
export const H2 = "text-[30px] font-bold leading-[1.08] tracking-tight text-zinc-900 [text-wrap:balance] dark:text-zinc-50 sm:text-[38px]";

export const PHONE = { label: "(480) 999-9906", tel: "tel:+14809999906", sms: "sms:+14809999906" };
