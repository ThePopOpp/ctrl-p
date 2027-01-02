"use client";

import Link from "next/link";
import { useState } from "react";

import { cx, ghostBtn, keyBtn, wrap } from "@/components/home-v2/ui";

/** One sign, changed twice in plain words. Cut-outs with no background: they sit right on the band (light grey, dark in dark mode). */
const STEPS = [
  { text: "Model home yard sign for The Lanterns, black and gold.", image: "/home-v2/ai-sign-black.webp", alt: "Black and gold Model Home Open yard sign" },
  { text: "Same sign, but on a white background.", image: "/home-v2/ai-sign-white.webp", alt: "The same yard sign on white" },
  { text: "Center the logo and show it from an angle.", image: "/home-v2/ai-sign-angle.webp", alt: "White yard sign with a centered logo, seen from an angle" },
];

/** "Say it. See it. Print it." Three prompts; picking one shows its result. */
export function AiDesign() {
  const [index, setIndex] = useState(0);
  return (
    <section className="bg-[#ecedef] text-zinc-900 dark:bg-[#0c100d] dark:text-white">
      <div className={cx(wrap, "grid items-center gap-[clamp(36px,5vw,80px)] py-[clamp(52px,5.6vw,80px)] lg:grid-cols-2")}>
        <div className="min-w-0">
          <h2 className="m-0 text-[clamp(34px,4.2vw,60px)] font-extrabold leading-[1.02] tracking-[-0.035em]">
            Say it. See it.
            <br />
            Print it.
          </h2>
          <p className="mb-7 mt-5 max-w-[30em] text-lg text-zinc-600 dark:text-zinc-300">
            No designer? Describe what you need and our AI design tool draws it, ready for print. Then ask for changes in plain words.
          </p>
          <div className="flex flex-col gap-2.5" role="group" aria-label="Example prompts">
            {STEPS.map((s, i) => (
              <button
                key={s.image}
                type="button"
                aria-pressed={i === index}
                onClick={() => setIndex(i)}
                className={cx(
                  "min-h-[58px] rounded-xl border-2 px-[18px] py-3.5 text-left text-base font-medium leading-snug transition-colors",
                  i === index
                    ? "border-zinc-900 bg-[#a8ff00] text-zinc-900 dark:border-[#a8ff00]"
                    : "border-zinc-300 bg-white text-zinc-900 hover:border-zinc-900 dark:border-zinc-700 dark:bg-transparent dark:text-white dark:hover:border-zinc-400",
                )}
              >
                “{s.text}”
              </button>
            ))}
          </div>
          <div className="mt-[30px] flex flex-wrap gap-x-4 gap-y-3.5">
            <a href="/designer.html?ai=1" className={keyBtn()}>Create my design</a>
            <Link href="/contact" className={ghostBtn()}>Hire a designer</Link>
          </div>
        </div>
        {/* No panel, border or background here: the band itself is the backdrop. */}
        <div className="relative aspect-[10/9] min-w-0">
          {STEPS.map((s, i) => (
            // eslint-disable-next-line @next/next/no-img-element -- local cut-outs
            <img
              key={s.image}
              src={s.image}
              alt={s.alt}
              aria-hidden={i !== index}
              loading="lazy"
              className={cx("absolute inset-0 h-full w-full object-contain transition-opacity duration-700", i === index ? "opacity-100" : "opacity-0")}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
