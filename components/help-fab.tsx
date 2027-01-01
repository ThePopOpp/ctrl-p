"use client";

// Site-wide help button (bottom-right of the viewport), on every page of the
// (site) layout. Collapsed it is a "Need help? Contact us" pill (from the sm
// breakpoint up; phones get just the button) beside a round headset button; open, a support card lists call, email, Ask AI, quote and
// Wall Studio. "Hide this button" shrinks it to a small tab on the right edge.
//
// It steps out of the way on its own: it lifts above fixed / sticky bars pinned
// to the bottom right (the home page's mobile order bar, the shop's cart
// button), and it hides while a modal dialog is open (Wall Studio editor,
// search, sheets).

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ComponentType } from "react";
import { ChevronLeft, ChevronRight, EyeOff, Headset, Mail, MessageSquareText, PaintRoller, Phone, Sparkles, X } from "lucide-react";

import { OPEN_SEARCH_EVENT } from "@/components/site-nav";

/** "1" while the button is hidden to the right-edge tab. */
export const HELP_FAB_HIDDEN_KEY = "ctrlp_help_fab_hidden";
/** "collapsed" once the pill's chevron has folded it down to the round button. */
export const HELP_FAB_PILL_KEY = "ctrlp_help_fab_pill";

// Same fallbacks as the contact page and footer.
const PHONE = { label: "(480) 999-9906", href: "tel:+14809999906" };
const EMAIL = "hello@controlp.io";
const HOURS = "Mon–Fri 8am–6pm · Sat 9am–2pm";

const BASE_OFFSET = 20; // px from the bottom edge
const GAP = 12; // px kept between the button and a bar it lifts above

type Row = {
  key: string;
  icon: ComponentType<{ className?: string }>;
  title: string;
  detail: string;
} & ({ href: string; external?: boolean } | { action: "ask" });

const ROWS: Row[] = [
  { key: "call", icon: Phone, title: `Call ${PHONE.label}`, detail: HOURS, href: PHONE.href, external: true },
  { key: "email", icon: Mail, title: `Email ${EMAIL}`, detail: "A real person replies within one business day", href: `mailto:${EMAIL}`, external: true },
  { key: "ask", icon: Sparkles, title: "Ask our AI assistant", detail: "Instant answers on products, pricing & file prep", action: "ask" },
  { key: "quote", icon: MessageSquareText, title: "Get a quote", detail: "Send your project details and files", href: "/contact" },
  { key: "studio", icon: PaintRoller, title: "Try Wall Studio", detail: "See wallpaper, wraps & film on your own wall", href: "/studio" },
];

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {}
}

/** A modal (or any dialog) outside the FAB is open, so the FAB should step aside. */
function dialogOpen(root: HTMLElement | null): boolean {
  if (document.body.hasAttribute("data-scroll-locked")) return true;
  const nodes = document.querySelectorAll<HTMLElement>('[role="dialog"], [role="alertdialog"], [aria-modal="true"]');
  for (const node of nodes) {
    if (root?.contains(node)) continue;
    const rect = node.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) continue;
    const style = getComputedStyle(node);
    if (style.visibility === "hidden" || style.display === "none") continue;
    return true;
  }
  return false;
}

function pinnedAncestor(el: Element | null): HTMLElement | null {
  for (let node = el; node && node !== document.body && node !== document.documentElement; node = node.parentElement) {
    const position = getComputedStyle(node).position;
    if (position === "fixed" || position === "sticky") return node as HTMLElement;
  }
  return null;
}

/** How far a fixed / sticky bar pinned to the bottom-right reaches up the viewport (px). */
function bottomObstacle(root: HTMLElement | null): number {
  const w = window.innerWidth;
  const h = window.innerHeight;
  let top = h;
  const points: Array<[number, number]> = [
    [w - 40, h - 8],
    [w - 40, h - 40],
    [w - 140, h - 8],
  ];
  for (const [x, y] of points) {
    const hit = document.elementsFromPoint(x, y).find((el) => !root?.contains(el));
    const bar = pinnedAncestor(hit ?? null);
    if (!bar) continue;
    const rect = bar.getBoundingClientRect();
    if (rect.height > h * 0.5) continue; // a full-screen layer, not a bar
    if (getComputedStyle(bar).position === "sticky" && rect.bottom < h - 2) continue; // not stuck to the bottom
    top = Math.min(top, rect.top);
  }
  return top < h ? Math.ceil(h - top) : 0;
}

export function HelpFab() {
  const pathname = usePathname();
  const [mounted, setMounted] = useState(false);
  const [entered, setEntered] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [pillCollapsed, setPillCollapsed] = useState(false);
  const [open, setOpen] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [lift, setLift] = useState(0);

  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const tabRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const focusAfter = useRef<"button" | "tab" | null>(null);

  useEffect(() => {
    setHidden(readStorage(HELP_FAB_HIDDEN_KEY) === "1");
    setPillCollapsed(readStorage(HELP_FAB_PILL_KEY) === "collapsed");
    setMounted(true);
    const t = window.setTimeout(() => setEntered(true), 350);
    return () => window.clearTimeout(t);
  }, []);

  // Keep clear of bottom bars and dialogs.
  useEffect(() => {
    if (!mounted) return;
    let frame = 0;
    const check = () => {
      frame = 0;
      const root = rootRef.current;
      // The phone nav menu (components/site-nav.tsx) fills the screen below the header.
      setBlocked(dialogOpen(root) || Boolean(document.getElementById("nav-mobile-menu")));
      setLift(bottomObstacle(root));
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(check);
    };
    check();
    const interval = window.setInterval(schedule, 800);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    document.addEventListener("click", schedule, true);
    // Portaled dialogs mount as direct children of <body>.
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, attributes: true, attributeFilter: ["data-scroll-locked", "style"] });
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      document.removeEventListener("click", schedule, true);
      observer.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [mounted]);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (blocked) setOpen(false);
  }, [blocked]);

  const close = useCallback((returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) buttonRef.current?.focus();
  }, []);

  // While open: Esc closes, a click or focus outside closes.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close(true);
      }
    };
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) close(false);
    };
    const onFocus = (e: FocusEvent) => {
      if (e.target instanceof Node && !rootRef.current?.contains(e.target)) close(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("focusin", onFocus);
    // Move focus into the card once it is showing.
    const frame = window.requestAnimationFrame(() => {
      panelRef.current?.querySelector<HTMLElement>("a, button")?.focus();
    });
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("focusin", onFocus);
      window.cancelAnimationFrame(frame);
    };
  }, [open, close]);

  // Focus the control that replaced the one the user just used.
  useEffect(() => {
    if (!focusAfter.current) return;
    const target = focusAfter.current === "tab" ? tabRef.current : buttonRef.current;
    focusAfter.current = null;
    target?.focus();
  }, [hidden]);

  function collapsePill() {
    setPillCollapsed(true);
    writeStorage(HELP_FAB_PILL_KEY, "collapsed");
    buttonRef.current?.focus();
  }

  function hide() {
    setOpen(false);
    setHidden(true);
    writeStorage(HELP_FAB_HIDDEN_KEY, "1");
    focusAfter.current = "tab";
  }

  function show() {
    setHidden(false);
    writeStorage(HELP_FAB_HIDDEN_KEY, null);
    focusAfter.current = "button";
  }

  function askAi() {
    setOpen(false);
    window.dispatchEvent(new Event(OPEN_SEARCH_EVENT));
  }

  if (!mounted) return null;

  const bottom = `calc(env(safe-area-inset-bottom, 0px) + ${lift ? lift + GAP : BASE_OFFSET}px)`;
  const stepAside = blocked ? "invisible opacity-0 pointer-events-none" : "";
  const enter = entered
    ? "opacity-100 translate-y-0"
    : "opacity-0 translate-y-3 motion-reduce:translate-y-0";

  if (hidden) {
    return (
      <div ref={rootRef} data-help-fab className={`fixed right-0 z-40 transition-[bottom,opacity] duration-300 motion-reduce:transition-none ${stepAside}`} style={{ bottom: `calc(${bottom} + 72px)` }}>
        <button
          ref={tabRef}
          type="button"
          onClick={show}
          aria-label="Show the help button"
          title="Need help? Contact us"
          className="flex flex-col items-center gap-1 rounded-l-xl bg-zinc-900 py-2.5 pl-1.5 pr-1 text-white shadow-lg ring-1 ring-black/10 transition-[padding,background-color] hover:bg-zinc-800 hover:pr-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white motion-reduce:transition-none"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          <Headset className="h-4 w-4" />
        </button>
      </div>
    );
  }

  return (
    <div
      ref={rootRef}
      data-help-fab
      className={`pointer-events-none fixed right-4 z-40 flex flex-col items-end gap-3 transition-[bottom,opacity,transform] duration-300 ease-out motion-reduce:transition-none sm:right-6 ${enter} ${stepAside}`}
      style={{ bottom }}
    >
      {/* Support card */}
      <div
        ref={panelRef}
        id="help-fab-panel"
        role="dialog"
        aria-modal="false"
        aria-labelledby="help-fab-title"
        aria-describedby="help-fab-subtitle"
        inert={!open}
        className={`w-[min(360px,calc(100vw-2rem))] origin-bottom-right overflow-hidden rounded-2xl border border-zinc-200 bg-white text-zinc-900 shadow-2xl dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 motion-reduce:transition-none ${
          open
            ? "pointer-events-auto visible translate-y-0 scale-100 opacity-100 [transition:opacity_200ms_ease-out,transform_200ms_ease-out,visibility_0s]"
            : "invisible translate-y-2 scale-95 opacity-0 motion-reduce:translate-y-0 motion-reduce:scale-100 [transition:opacity_150ms_ease-in,transform_150ms_ease-in,visibility_0s_linear_150ms]"
        }`}
      >
        <div className="flex items-start gap-3 border-b border-zinc-100 px-5 pb-4 pt-5 dark:border-zinc-800">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-lime text-zinc-900">
            <Headset className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h2 id="help-fab-title" className="text-[15px] font-semibold leading-tight">Ctrl+P Support</h2>
            <p id="help-fab-subtitle" className="mt-1 text-[13px] leading-snug text-zinc-500 dark:text-zinc-400">
              Call, email, or ask our AI assistant any time.
            </p>
          </div>
        </div>

        <ul className="p-2">
          {ROWS.map((row) => {
            const body = (
              <>
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-zinc-100 text-zinc-700 transition-colors group-hover/row:bg-brand-lime group-hover/row:text-zinc-900 group-focus-visible/row:bg-brand-lime group-focus-visible/row:text-zinc-900 dark:bg-zinc-800 dark:text-zinc-300">
                  <row.icon className="h-[18px] w-[18px]" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-semibold">{row.title}</span>
                  <span className="block text-[12.5px] leading-snug text-zinc-500 dark:text-zinc-400">{row.detail}</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-zinc-400 transition-transform group-hover/row:translate-x-0.5 motion-reduce:transition-none" />
              </>
            );
            const rowClass =
              "group/row flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-zinc-50 focus-visible:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 dark:hover:bg-zinc-800/70 dark:focus-visible:bg-zinc-800/70 dark:focus-visible:ring-zinc-100";
            return (
              <li key={row.key}>
                {"action" in row ? (
                  <button type="button" onClick={askAi} className={rowClass}>
                    {body}
                  </button>
                ) : row.external ? (
                  <a href={row.href} className={rowClass}>
                    {body}
                  </a>
                ) : (
                  <Link href={row.href} onClick={() => setOpen(false)} className={rowClass}>
                    {body}
                  </Link>
                )}
              </li>
            );
          })}
        </ul>

        <div className="border-t border-zinc-100 px-3 py-2 dark:border-zinc-800">
          <button
            type="button"
            onClick={hide}
            className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-[12.5px] text-zinc-500 transition-colors hover:bg-zinc-50 hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/70 dark:hover:text-zinc-100 dark:focus-visible:ring-zinc-100"
          >
            <EyeOff className="h-3.5 w-3.5 shrink-0" />
            <span>
              <span className="font-medium">Hide this button</span> (a small tab stays on the right edge)
            </span>
          </button>
        </div>
      </div>

      {/* Pill + round button */}
      <div className="flex items-center gap-2.5">
        {!pillCollapsed && !open && (
          <div className="pointer-events-auto hidden items-center rounded-full border sm:flex border-zinc-200 bg-white/95 text-zinc-900 shadow-lg backdrop-blur dark:border-zinc-700 dark:bg-zinc-900/95 dark:text-zinc-100">
            <button
              type="button"
              onClick={collapsePill}
              aria-label="Collapse the help message"
              title="Collapse"
              className="grid h-10 w-9 place-items-center rounded-l-full text-zinc-500 transition-colors hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 dark:focus-visible:ring-zinc-100"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <span aria-hidden="true" className="h-5 w-px bg-zinc-200 dark:bg-zinc-700" />
            <button
              type="button"
              onClick={() => setOpen(true)}
              aria-expanded={open}
              aria-controls="help-fab-panel"
              className="h-10 whitespace-nowrap rounded-r-full pl-3 pr-4 text-[13.5px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-zinc-900 dark:focus-visible:ring-zinc-100"
            >
              Need help? <span className="font-semibold text-lime-700 dark:text-brand-lime">Contact us</span>
            </button>
          </div>
        )}
        <button
          ref={buttonRef}
          type="button"
          onClick={() => (open ? close(false) : setOpen(true))}
          aria-expanded={open}
          aria-controls="help-fab-panel"
          aria-label={open ? "Close help" : "Need help? Contact us"}
          title={open ? "Close" : "Need help? Contact us"}
          className="pointer-events-auto grid h-14 w-14 place-items-center rounded-full bg-zinc-900 text-white shadow-xl ring-1 ring-black/10 transition-[transform,background-color] duration-200 hover:scale-105 hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-lime focus-visible:ring-offset-2 focus-visible:ring-offset-white active:scale-95 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white dark:focus-visible:ring-offset-zinc-950 motion-reduce:transition-none motion-reduce:hover:scale-100"
        >
          <span className={`grid place-items-center transition-transform duration-200 motion-reduce:transition-none ${open ? "rotate-90" : "rotate-0"}`}>
            {open ? <X className="h-6 w-6" /> : <Headset className="h-6 w-6" />}
          </span>
        </button>
      </div>
    </div>
  );
}
