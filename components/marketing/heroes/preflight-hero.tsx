"use client";

import { Check, FileText, type LucideIcon, Palette, Ruler, ScanSearch, Scissors, Type, Maximize, Droplets } from "lucide-react";

import { AnimatedList, RotatingWords, ShimmerText, type AnimatedListItem } from "@/components/marketing/animated";
import { HeroPanel } from "@/components/marketing/heroes/hero-panel";

type CheckItem = { icon: LucideIcon; title: string; detail: string };

// The checks our pre-press review runs, in the order the guides cover them.
const CHECKS: CheckItem[] = [
  { icon: Maximize, title: "300 DPI at full size", detail: "Sharp from across the room" },
  { icon: Scissors, title: '0.125" bleed on every side', detail: "No white slivers after trimming" },
  { icon: Palette, title: "CMYK color", detail: "What you see is what prints" },
  { icon: Type, title: "Fonts outlined", detail: "No surprise substitutions" },
  { icon: Ruler, title: "Safe zone clear", detail: "Text stays away from the cut" },
  { icon: Droplets, title: "Rich black set", detail: "Deep, even blacks on large areas" },
  { icon: ScanSearch, title: "A person double-checks it", detail: "Before anything goes to press" },
];

const FILES = ["banner-final.pdf", "yard-sign-v2.ai", "tesla-wrap.pdf", "menu-board.png"];

function CheckRow({ item }: { item: CheckItem }) {
  const Icon = item.icon;
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-zinc-200 bg-white p-3 shadow-[0_10px_24px_-20px_rgba(24,24,27,0.5)] dark:border-zinc-800 dark:bg-zinc-900">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-zinc-200 bg-zinc-50 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-[#aeff00]">
        <Icon className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14.5px] font-semibold text-zinc-900 dark:text-zinc-50">{item.title}</span>
        <span className="block truncate text-[12.5px] text-zinc-500 dark:text-zinc-400">{item.detail}</span>
      </span>
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full border-2 border-zinc-900 bg-[#aeff00] px-2 py-0.5 text-[11px] font-bold text-zinc-900 dark:border-[#aeff00]">
        <Check className="h-3 w-3" strokeWidth={3} aria-hidden /> Pass
      </span>
    </div>
  );
}

/**
 * /resources hero: a pre-press check running live. Each check the guides
 * teach (resolution, bleed, CMYK, fonts, safe zone, rich black, human review)
 * drops in and passes, one after another, on a rotating file.
 */
export function PreflightHero() {
  const items: AnimatedListItem[] = CHECKS.map((c) => ({ id: c.title, content: <CheckRow item={c} /> }));
  return (
    <HeroPanel
      title={
        <span className="inline-flex items-center gap-2">
          <FileText className="h-4 w-4 text-zinc-500 dark:text-zinc-400" aria-hidden />
          <RotatingWords words={FILES} interval={4200} />
        </span>
      }
      status={<span className="hidden sm:inline">Pre-press check</span>}
      footer={
        <div className="flex items-center justify-between gap-3 text-[12.5px]">
          <ShimmerText className="font-medium">Checking resolution, bleed and color…</ShimmerText>
          <span className="shrink-0 text-zinc-500 dark:text-zinc-400">Every file, every order</span>
        </div>
      }
    >
      <div className="px-4 pt-4 sm:px-5">
        <AnimatedList items={items} visible={4} interval={1700} className="h-[320px]" aria-label="Pre-press checks" />
      </div>
    </HeroPanel>
  );
}
