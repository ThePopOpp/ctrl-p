// Shared class names for the second homepage option (/home-2). The look comes
// from the owner's mockup (docs/homepage-moo-style): ink #18181b, lime #a8ff00,
// chunky "key" buttons with a hard offset shadow, 1320px content width.

const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");
export { cx };

/** Content column: 1320px max with 20px gutters. */
export const wrap = "mx-auto w-full max-w-[1320px] px-5";

/** Section vertical rhythm. */
export const sectionY = "py-[clamp(48px,5vw,72px)]";

/** Section heading (h2). */
export const h2 = "m-0 text-[clamp(32px,3.6vw,50px)] font-extrabold leading-[1.06] tracking-[-0.03em] [text-wrap:balance]";

/** Underlined text link with a 44px touch target. */
export const textLink = "inline-flex min-h-[44px] items-center font-semibold underline underline-offset-4 hover:decoration-2";

const base =
  "inline-flex min-h-[50px] items-center justify-center gap-2.5 whitespace-nowrap rounded-[10px] px-[18px] text-base font-bold transition-[transform,box-shadow,background-color,border-color] duration-150 md:px-6 max-md:w-full";

/**
 * The lime "key" button. `onDark`: on an always-dark band (white edge). On the
 * light sections the edge turns white too when the site is in dark mode.
 */
export function keyBtn(onDark = false) {
  return cx(
    base,
    "border-2 bg-[#a8ff00] text-zinc-900 hover:translate-x-[2px] hover:translate-y-[2px] active:translate-x-1 active:translate-y-1 active:shadow-none",
    onDark
      ? "border-white shadow-[4px_4px_0_#fff] hover:shadow-[2px_2px_0_#fff]"
      : "border-zinc-900 shadow-[4px_4px_0_#18181b] hover:shadow-[2px_2px_0_#18181b] dark:border-white dark:shadow-[4px_4px_0_#fff] dark:hover:shadow-[2px_2px_0_#fff]",
  );
}

/** Outline button. */
export function ghostBtn(onDark = false) {
  return cx(
    base,
    "border-2",
    onDark
      ? "border-zinc-600 bg-transparent text-white hover:border-white"
      : "border-zinc-300 bg-white text-zinc-900 hover:border-zinc-900 dark:border-zinc-600 dark:bg-transparent dark:text-white dark:hover:border-white",
  );
}

/** Solid ink button. */
export const inkBtn = cx(
  base,
  "border-2 border-zinc-900 bg-zinc-900 text-white hover:bg-zinc-700 dark:border-white dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200",
);

/** Selectable pill (product / size / quantity pickers). */
export function chip(selected: boolean) {
  return cx(
    "min-h-[46px] rounded-[9px] border-2 px-3.5 text-[15px] font-semibold transition-colors",
    selected
      ? "border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-900"
      : "border-zinc-300 bg-white text-zinc-900 hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:border-zinc-400",
  );
}

/** Horizontal snap row with hidden scrollbar. */
export const snapRow =
  "flex snap-x snap-mandatory gap-5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&>*]:flex-none [&>*]:snap-start";

export const money = (n: number) => `$${n.toFixed(2).replace(/\.00$/, "")}`;
export const moneyCents = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const PHONE = { label: "(480) 999-9906", tel: "tel:+14809999906", sms: "sms:+14809999906" };

/** The shop's own vehicle-wrap photo (also used by the current homepage). */
export const WRAP_PHOTO = "https://kwyzxqlbwraiqftfjgjj.supabase.co/storage/v1/object/public/artwork/site/home/vehicle-wraps-1798662359942.jpg";
