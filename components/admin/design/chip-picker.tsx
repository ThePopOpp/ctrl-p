"use client";

import { cn } from "@/lib/utils";

/** Toggle chips for a list of choices. Selected values keep the order they were picked in. */
export function ChipPicker({
  options,
  value,
  onChange,
  numbered = false,
}: {
  options: { value: string; label: string }[];
  value: string[];
  onChange: (next: string[]) => void;
  numbered?: boolean;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const i = value.indexOf(o.value);
        const on = i >= 0;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((v) => v !== o.value) : [...value, o.value])}
            className={cn(
              "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition-colors",
              on ? "border-foreground bg-foreground text-background" : "border-border text-muted-foreground hover:border-foreground/40 hover:text-foreground",
            )}
          >
            {numbered && on && <span className="font-semibold tabular-nums">{i + 1}.</span>}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
