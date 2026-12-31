"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { cx, ghostBtn, keyBtn, wrap } from "@/components/home-v2/ui";
import type { V2Style } from "@/lib/home/home-v2";

const CYCLE_MS = 5000;

/**
 * "Say it. See it. Print it." The examples are the shop's real design styles
 * (/templates): each chip is a style's own description and the picture is its
 * preview. Cycles on its own until someone picks one.
 */
export function AiDesign({ styles }: { styles: V2Style[] }) {
  const [index, setIndex] = useState(0);
  const [auto, setAuto] = useState(true);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setAuto(false);
  }, []);
  useEffect(() => {
    if (!auto || styles.length < 2) return;
    const t = setTimeout(() => setIndex((i) => (i + 1) % styles.length), CYCLE_MS);
    return () => clearTimeout(t);
  }, [auto, index, styles.length]);

  return (
    <section className="bg-[#0c100d] text-white">
      <div className={cx(wrap, "grid items-center gap-[clamp(36px,5vw,80px)] py-[clamp(52px,5.6vw,80px)] lg:grid-cols-2")}>
        <div className="min-w-0">
          <h2 className="m-0 text-[clamp(34px,4.2vw,60px)] font-extrabold leading-[1.02] tracking-[-0.035em]">
            Say it. See it.
            <br />
            Print it.
          </h2>
          <p className="mb-7 mt-5 max-w-[30em] text-lg text-zinc-300">
            No designer? Describe what you need and our AI design tool draws it, ready for print. Then ask for changes in plain words.
          </p>
          {styles.length > 0 && (
            <div className="flex flex-col gap-2.5" role="group" aria-label="Example styles">
              {styles.map((s, i) => (
                <button
                  key={s.slug}
                  type="button"
                  aria-pressed={i === index}
                  onClick={() => {
                    setIndex(i);
                    setAuto(false);
                  }}
                  className={cx(
                    "min-h-[58px] rounded-xl border-2 px-[18px] py-3.5 text-left text-base font-medium leading-snug transition-colors",
                    i === index ? "border-[#a8ff00] bg-[#a8ff00] text-zinc-900" : "border-zinc-700 bg-transparent text-white hover:border-zinc-400",
                  )}
                >
                  “{s.look}.”
                  <span className={cx("mt-0.5 block text-[13px] font-semibold", i === index ? "text-zinc-700" : "text-zinc-400")}>{s.name} style</span>
                </button>
              ))}
            </div>
          )}
          <div className="mt-[30px] flex flex-wrap gap-x-4 gap-y-3.5">
            <a href="/designer.html?ai=1" className={keyBtn(true)}>Create my design</a>
            <Link href="/contact" className={ghostBtn(true)}>Hire a designer</Link>
          </div>
        </div>

        {styles.length > 0 && (
          <div className="relative aspect-[10/9] min-w-0 overflow-hidden rounded-2xl bg-zinc-900">
            {styles.map((s, i) => (
              // eslint-disable-next-line @next/next/no-img-element -- remote style previews
              <img
                key={s.slug}
                src={s.image}
                alt={`${s.name} style example`}
                aria-hidden={i !== index}
                loading="lazy"
                className={cx("absolute inset-0 h-full w-full object-contain transition-opacity duration-700", i === index ? "opacity-100" : "opacity-0")}
              />
            ))}
            {styles[index]?.href && (
              <a
                href={styles[index].href!}
                className="absolute bottom-3.5 left-3.5 rounded-lg bg-white px-3 py-1.5 text-sm font-semibold text-zinc-900 hover:bg-[#a8ff00]"
              >
                Start with {styles[index].name}
              </a>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
