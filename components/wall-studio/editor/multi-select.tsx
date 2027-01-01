"use client";

import * as Popover from "@radix-ui/react-popover";
import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown, X } from "lucide-react";

import { cn } from "@/lib/utils";

export type MultiOption = { value: string; label: string; count?: number; hint?: string };

/**
 * A labelled multi-select field: the chosen options show as small tags in the
 * field, and the list opens below it with a tick per option. Nothing chosen
 * means "all" (the placeholder). Works in light and dark mode.
 */
export function MultiSelect({
  label,
  placeholder,
  options,
  value,
  onChange,
  className,
}: {
  label: string;
  placeholder: string;
  options: MultiOption[];
  value: string[];
  onChange: (next: string[]) => void;
  className?: string;
}) {
  const id = useId();
  // Open the list inside the surrounding modal (the editor is a Radix dialog, which blocks
  // pointer events everywhere outside itself), so the options stay clickable.
  const rootRef = useRef<HTMLDivElement>(null);
  const [container, setContainer] = useState<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => setContainer(rootRef.current?.closest<HTMLElement>('[role="dialog"]') ?? null), []);
  const chosen = options.filter((o) => value.includes(o.value));
  const toggle = (v: string) => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);
  const shown = chosen.slice(0, 2);
  const more = chosen.length - shown.length;

  return (
    <div ref={rootRef} className={className}>
      <span id={`${id}-label`} className="mb-1 block text-[10.5px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
        {label}
      </span>
      <Popover.Root open={open} onOpenChange={setOpen}>
        <div className="relative">
          <Popover.Trigger
            aria-labelledby={`${id}-label ${id}-value`}
            className={cn(
              "flex min-h-[34px] w-full items-center gap-1 rounded-md border-[1.5px] border-zinc-200 bg-white py-1 pl-2 text-left text-[12.5px] text-zinc-900 outline-none transition-colors hover:border-zinc-400 focus-visible:border-[color:var(--ws-accent)] data-[state=open]:border-[color:var(--ws-accent)] dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:hover:border-zinc-500",
              chosen.length ? "pr-14" : "pr-8",
            )}
          >
            <span id={`${id}-value`} className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
              {chosen.length === 0 ? (
                <span className="text-zinc-500 dark:text-zinc-400">{placeholder}</span>
              ) : (
                <>
                  {shown.map((o) => (
                    <span key={o.value} className="max-w-[9.5rem] truncate rounded bg-zinc-100 px-1.5 py-0.5 text-[11.5px] font-medium text-zinc-800 dark:bg-zinc-800 dark:text-zinc-100">
                      {o.label}
                    </span>
                  ))}
                  {more > 0 && <span className="text-[11.5px] font-medium text-zinc-500 dark:text-zinc-400">+{more} more</span>}
                </>
              )}
            </span>
          </Popover.Trigger>
          {chosen.length > 0 && (
            <button
              type="button"
              onClick={() => onChange([])}
              aria-label={`Clear ${label.toLowerCase()}`}
              title="Clear"
              className="absolute right-7 top-1/2 grid h-5 w-5 -translate-y-1/2 place-items-center rounded text-zinc-400 hover:bg-zinc-100 hover:text-zinc-800 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              <X className="h-3.5 w-3.5" aria-hidden />
            </button>
          )}
          <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" aria-hidden />
        </div>
        <Popover.Portal container={container ?? undefined}>
          <Popover.Content
            // The editor checks for this so Escape closes just the list, not the whole editor.
            data-ws-popover=""
            // The editor swallows Escape while this is open, so close it here.
            onKeyDown={(e) => {
              if (e.key === "Escape") setOpen(false);
            }}
            align="start"
            sideOffset={4}
            collisionPadding={8}
            className="z-[70] w-[var(--radix-popover-trigger-width)] rounded-lg border border-zinc-200 bg-white p-1 text-zinc-900 shadow-xl outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
          >
            <div role="listbox" aria-multiselectable="true" aria-labelledby={`${id}-label`} className="max-h-[min(320px,var(--radix-popover-content-available-height))] overflow-y-auto">
              {options.map((o) => {
                const on = value.includes(o.value);
                return (
                  <button
                    key={o.value}
                    type="button"
                    role="option"
                    aria-selected={on}
                    title={o.hint}
                    onClick={() => toggle(o.value)}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12.5px] outline-none hover:bg-zinc-100 focus-visible:bg-zinc-100 dark:hover:bg-zinc-800 dark:focus-visible:bg-zinc-800"
                  >
                    <span
                      aria-hidden
                      className={cn(
                        "grid h-4 w-4 shrink-0 place-items-center rounded border-[1.5px]",
                        on ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900" : "border-zinc-300 dark:border-zinc-600",
                      )}
                    >
                      {on && <Check className="h-3 w-3" strokeWidth={3} />}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{o.label}</span>
                    {o.count !== undefined && <span className="shrink-0 text-[11px] tabular-nums text-zinc-400">{o.count}</span>}
                  </button>
                );
              })}
            </div>
            {value.length > 0 && (
              <div className="mt-1 border-t border-zinc-100 px-1 pt-1 dark:border-zinc-800">
                <button type="button" onClick={() => onChange([])} className="w-full rounded-md px-2 py-1.5 text-left text-[12px] font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800">
                  Clear selection
                </button>
              </div>
            )}
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </div>
  );
}
