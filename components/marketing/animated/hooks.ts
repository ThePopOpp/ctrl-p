"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

const REDUCE = "(prefers-reduced-motion: reduce)";

/**
 * True when the visitor asked for reduced motion. It is false on the server
 * and on the first client render (so markup matches), then follows the media
 * query. Start timers only from effects that check it.
 */
export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia(REDUCE);
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener?.("change", update);
    return () => mq.removeEventListener?.("change", update);
  }, []);
  return reduced;
}

/**
 * True while the element is on screen (and the tab is visible), so looping
 * timers can pause when nobody is looking. False until the first observation.
 */
export function useInView(ref: RefObject<Element | null>, rootMargin = "0px"): boolean {
  const [onScreen, setOnScreen] = useState(false);
  const [pageVisible, setPageVisible] = useState(true);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      setOnScreen(true);
      return;
    }
    const io = new IntersectionObserver(([entry]) => setOnScreen(entry?.isIntersecting ?? false), { rootMargin });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, rootMargin]);

  useEffect(() => {
    const update = () => setPageVisible(document.visibilityState !== "hidden");
    update();
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);

  return onScreen && pageVisible;
}

/**
 * Calls `onTick` every `ms` while `active`. The callback may change between
 * renders without restarting the timer.
 */
export function useTicker(active: boolean, ms: number, onTick: () => void) {
  const cb = useRef(onTick);
  useEffect(() => {
    cb.current = onTick;
  });
  useEffect(() => {
    if (!active || !(ms > 0)) return;
    const id = window.setInterval(() => cb.current(), ms);
    return () => window.clearInterval(id);
  }, [active, ms]);
}

/**
 * A counter that advances every `ms` while the element is on screen and
 * motion is allowed: drive step-by-step diagrams with `tick % steps`. Returns
 * `reduced` so callers can show a still, finished state instead.
 */
export function useStepper(ref: RefObject<Element | null>, ms: number): { tick: number; reduced: boolean } {
  const [tick, setTick] = useState(0);
  const inView = useInView(ref);
  const reduced = usePrefersReducedMotion();
  useTicker(inView && !reduced, ms, () => setTick((t) => t + 1));
  return { tick, reduced };
}
