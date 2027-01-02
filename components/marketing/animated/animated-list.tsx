"use client";

import { useRef, useState } from "react";

import { cn } from "@/lib/utils";

import { useInView, usePrefersReducedMotion, useTicker } from "./hooks";
import { listWindow } from "./sequence";
import { AnimatedKitStyles } from "./styles";

export type AnimatedListItem = { id: string; content: React.ReactNode };

export type AnimatedListProps = {
  items: AnimatedListItem[];
  /** How many items show at once. Default 4 (capped at one less than the item count so the feed can move). */
  visible?: number;
  /** Milliseconds between new items. Default 2400. */
  interval?: number;
  /** Stop while the pointer is over the list or focus is inside it. Default true. */
  pauseOnHover?: boolean;
  /** Fade the bottom edge (where old items slide out). Default true. */
  fade?: boolean;
  /** Give the list a fixed height here (e.g. h-[360px]) so it never moves the layout. */
  className?: string;
  /** Classes for each item's padding box (space between items lives here). */
  itemClassName?: string;
  "aria-label"?: string;
};

/**
 * A feed where a new item drops in at the top every `interval` ms, pushing
 * the rest down; the oldest slides out under the bottom fade, and the items
 * loop forever. The first render shows a full, still list (same on server and
 * client); it only starts moving on screen, in a visible tab, without reduced
 * motion, and pauses on hover / focus.
 */
export function AnimatedList({
  items,
  visible = 4,
  interval = 2400,
  pauseOnHover = true,
  fade = true,
  className,
  itemClassName,
  "aria-label": ariaLabel,
}: AnimatedListProps) {
  const ref = useRef<HTMLUListElement>(null);
  const shown = Math.max(1, Math.min(visible, items.length - 1));
  const [count, setCount] = useState(shown);
  const [held, setHeld] = useState(false);
  const inView = useInView(ref);
  const reduced = usePrefersReducedMotion();
  const canMove = items.length > 1;

  useTicker(canMove && inView && !reduced && !held, interval, () => setCount((c) => c + 1));

  const slots = listWindow(count, items.length, shown);

  return (
    <>
      <AnimatedKitStyles />
      <ul
        ref={ref}
        aria-label={ariaLabel}
        onPointerEnter={pauseOnHover ? () => setHeld(true) : undefined}
        onPointerLeave={pauseOnHover ? () => setHeld(false) : undefined}
        onFocus={pauseOnHover ? () => setHeld(true) : undefined}
        onBlur={pauseOnHover ? () => setHeld(false) : undefined}
        className={cn(
          "relative flex flex-col overflow-hidden",
          fade && "[mask-image:linear-gradient(to_bottom,#000_72%,transparent)]",
          className,
        )}
      >
        {slots.map((slot, i) => {
          const item = items[slot.index];
          const leaving = i >= shown;
          return (
            <li
              key={slot.seq}
              aria-hidden={leaving || undefined}
              className={cn("ak-list-item", slot.seq >= shown && "ak-list-enter", leaving && "ak-list-leave")}
            >
              <div className={cn("px-1 pb-3 pt-1", itemClassName)} inert={leaving || undefined}>
                {item.content}
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
