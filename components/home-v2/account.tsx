"use client";

import Link from "next/link";
import { useState } from "react";

import { DownloadAppButton } from "@/components/pwa/download-app-button";
import { cx, ghostBtn, h2, inkBtn, keyBtn, sectionY, wrap } from "@/components/home-v2/ui";

const STAGES = ["Proof", "Printing", "Finishing", "On its way"];

/**
 * "Every order, proof and file in one place." The card on the right is a
 * labelled sample of the customer dashboard: "Approve proof" walks it through
 * the stages so visitors can see how tracking works. Nothing is submitted.
 */
export function AccountBand({ proofImage }: { proofImage: string | null }) {
  const [stage, setStage] = useState(0);
  const approved = stage > 0;

  return (
    <section className="bg-[#f1f3ec] dark:bg-zinc-900">
      <div className={cx(wrap, sectionY, "grid items-center gap-x-[72px] gap-y-10 lg:grid-cols-2")}>
        <div className="min-w-0">
          <h2 className={h2}>Every order, proof and file in one place.</h2>
          <p className="mb-0 mt-[18px] max-w-[32em] text-lg text-zinc-700 dark:text-zinc-300">
            Approve proofs from your phone, follow each job through the shop, and reorder last month&apos;s signs without starting over.
          </p>
          <div className="mt-[30px] flex flex-wrap gap-x-4 gap-y-3.5">
            <Link href="/register" className={keyBtn()}>Create free account</Link>
            <DownloadAppButton label="Get the app" className={ghostBtn()} />
          </div>
        </div>

        <div className="min-w-0 rounded-[18px] border-2 border-zinc-900 bg-white p-[clamp(18px,2.4vw,30px)] text-zinc-900 shadow-[8px_8px_0_#18181b] dark:border-zinc-500 dark:shadow-[8px_8px_0_#52525b]">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1.5">
            <strong className="text-[19px]">Yard signs, 24 × 18 in</strong>
            <span className="text-sm text-zinc-600">Sample order, 50 signs</span>
          </div>
          <div className="my-5 grid grid-cols-[clamp(84px,22%,112px)_1fr] items-center gap-[18px] rounded-xl bg-zinc-100 p-3.5">
            {proofImage ? (
              // eslint-disable-next-line @next/next/no-img-element -- remote catalog photo
              <img src={proofImage} alt="Yard sign proof" loading="lazy" className="block aspect-square w-full rounded-lg object-cover" />
            ) : (
              <span className="block aspect-square w-full rounded-lg bg-zinc-200" />
            )}
            <div aria-live="polite">
              <div className="mb-2.5 font-semibold">{approved ? (stage >= STAGES.length - 1 ? "On its way to you" : `Now: ${STAGES[stage].toLowerCase()}`) : "Your proof is ready to review"}</div>
              <button
                type="button"
                onClick={() => setStage((s) => (s >= STAGES.length - 1 ? 0 : s + 1))}
                className={cx(inkBtn, "min-h-[46px] w-auto text-[15px] max-md:w-auto dark:border-zinc-900 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-700")}
              >
                {!approved ? "Approve proof" : stage >= STAGES.length - 1 ? "Replay" : "Next step"}
              </button>
            </div>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {STAGES.map((s, i) => (
              <div key={s}>
                <div className={cx("h-2.5 rounded border transition-colors duration-300", i <= stage ? "border-zinc-900 bg-[#a8ff00]" : "border-zinc-400 bg-white")} />
                <div className={cx("mt-2 text-[13px] font-semibold", i <= stage ? "text-zinc-900" : "text-zinc-600")}>{s}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
