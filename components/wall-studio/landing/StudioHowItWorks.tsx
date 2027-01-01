import { CalendarCheck, Camera, Layers, Ruler } from "lucide-react";

import { SectionHeading, WS_CONTAINER } from "@/components/wall-studio/landing/SectionHeading";
import { StudioActionButton } from "@/components/wall-studio/landing/StudioActions";
import { cn } from "@/lib/utils";

const STEPS = [
  {
    icon: Camera,
    title: "Snap or upload your wall",
    body: "Take a photo, upload one, point the live camera at the wall, or start from one of our sample rooms.",
  },
  {
    icon: Layers,
    title: "Pick a design",
    body: "Drop any finish onto the wall in real perspective, with your room's lighting and shadows, then compare it with a before / after slider.",
  },
  {
    icon: Ruler,
    title: "Size it to your space",
    body: "Measure from the photo, set how high it runs on the wall, and cut around windows, doors and outlets. Cutouts never change the price.",
  },
  {
    icon: CalendarCheck,
    title: "Order and book install",
    body: "Add it to your cart, priced by the square foot, build an installation quote, and pick a time for our crew to install it.",
  },
] as const;

export function StudioHowItWorks() {
  return (
    <section aria-labelledby="ws-how-title" className="border-y border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900/40">
      <div className={cn(WS_CONTAINER, "py-14 lg:py-20")}>
        <SectionHeading
          eyebrow="How it works"
          title={<span id="ws-how-title">From photo to installed in four steps</span>}
          intro="Recent photos are kept only in your browser, and we don't store your photo unless you choose to save a look."
        >
          <StudioActionButton
            action="visualize"
            className="inline-flex items-center rounded-md bg-zinc-900 px-5 py-2.5 text-[15px] font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
          >
            Start with your wall
          </StudioActionButton>
        </SectionHeading>

        <ol className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s, i) => {
            const Icon = s.icon;
            return (
              <li
                key={s.title}
                className="group relative rounded-2xl border border-zinc-200 bg-white p-6 transition-colors duration-300 hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-950 dark:hover:border-zinc-700"
              >
                <div className="flex items-center justify-between">
                  <span className="ws-accent-text grid h-11 w-11 place-items-center rounded-xl border border-zinc-200 transition-transform duration-300 group-hover:-translate-y-0.5 dark:border-zinc-800">
                    <Icon className="h-5 w-5" strokeWidth={1.75} aria-hidden />
                  </span>
                  <span className="text-[13px] font-semibold tabular-nums text-zinc-300 dark:text-zinc-700" aria-hidden>
                    0{i + 1}
                  </span>
                </div>
                <h3 className="mt-5 text-[16px] font-semibold text-zinc-900 dark:text-zinc-100">
                  <span className="sr-only">Step {i + 1}: </span>
                  {s.title}
                </h3>
                <p className="mt-2 text-[13.5px] leading-relaxed text-zinc-600 dark:text-zinc-400">{s.body}</p>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
