"use client";

import { isValidElement, useCallback, useSyncExternalStore, type ComponentType, type ReactNode } from "react";
import { Eye, EyeOff } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export type StatTone = "default" | "primary" | "success" | "warning" | "danger";

export type StatItem = {
  /** React key; defaults to the label when it is a string. */
  key?: string;
  label: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
  /** A lucide icon component or any element, shown top-right of the tile. */
  icon?: ComponentType<{ className?: string }> | ReactNode;
  /** Colours the value (and icon). "danger" also tints the border, like the old urgent tiles. */
  tone?: StatTone;
  /** Shows a pulsing placeholder instead of the value. */
  loading?: boolean;
  onClick?: () => void;
  className?: string;
};

export type StatCardsProps = {
  /** Stable id for this page's tile row, e.g. "orders". Visibility is stored under `ctrlp.admin.stats.<pageKey>`. */
  pageKey: string;
  items: StatItem[];
  /** Classes for the outer section (spacing). Defaults to `mb-5`. */
  className?: string;
  /** Overrides the responsive grid columns, e.g. "md:grid-cols-2 xl:grid-cols-5". `grid gap-3` is always applied. */
  gridClassName?: string;
  /** Start hidden when the user has never toggled this page. */
  defaultHidden?: boolean;
};

export const STATS_KEY_PREFIX = "ctrlp.admin.stats.";
const CHANGE_EVENT = "ctrlp:admin-stats";

const valueTone: Record<StatTone, string> = {
  default: "",
  primary: "text-lime-700 dark:text-lime-300",
  success: "text-emerald-600 dark:text-emerald-300",
  warning: "text-amber-600 dark:text-amber-300",
  danger: "text-red-600 dark:text-red-300",
};

const iconTone: Record<StatTone, string> = {
  default: "text-primary",
  primary: "text-primary",
  success: "text-emerald-600 dark:text-emerald-300",
  warning: "text-amber-600 dark:text-amber-300",
  danger: "text-red-600 dark:text-red-300",
};

function defaultGrid(count: number) {
  if (count <= 2) return "sm:grid-cols-2";
  if (count === 3) return "md:grid-cols-3";
  if (count === 4) return "md:grid-cols-2 xl:grid-cols-4";
  if (count === 5) return "md:grid-cols-2 xl:grid-cols-5";
  if (count === 6) return "md:grid-cols-3 xl:grid-cols-6";
  return "sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6";
}

function readHidden(storageKey: string, fallback: boolean) {
  try {
    const stored = window.localStorage.getItem(storageKey);
    if (stored === "hidden") return true;
    if (stored === "shown") return false;
  } catch {
    /* ignore */
  }
  return fallback;
}

function subscribe(onChange: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key.startsWith(STATS_KEY_PREFIX)) onChange();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

/** Whether a page's stat row is hidden, persisted per page and synced across tabs. */
export function useStatsHidden(pageKey: string, defaultHidden = false): [boolean, (hidden: boolean) => void] {
  const storageKey = `${STATS_KEY_PREFIX}${pageKey}`;
  const hidden = useSyncExternalStore(
    subscribe,
    () => readHidden(storageKey, defaultHidden),
    () => defaultHidden,
  );
  const setHidden = useCallback(
    (next: boolean) => {
      try {
        window.localStorage.setItem(storageKey, next ? "hidden" : "shown");
      } catch {
        /* ignore */
      }
      window.dispatchEvent(new Event(CHANGE_EVENT));
    },
    [storageKey],
  );
  return [hidden, setHidden];
}

function renderIcon(icon: StatItem["icon"], className: string) {
  if (!icon) return null;
  // lucide icons are forwardRef objects, plain components are functions; anything else is a node.
  const isComponent = !isValidElement(icon) && (typeof icon === "function" || (typeof icon === "object" && "$$typeof" in icon));
  if (!isComponent) {
    return <div className={cn("shrink-0 [&_svg]:h-4 [&_svg]:w-4", className)}>{icon as ReactNode}</div>;
  }
  const Icon = icon as ComponentType<{ className?: string }>;
  return <Icon className={cn("h-4 w-4 shrink-0", className)} />;
}

/** One KPI tile, styled like the admin dashboard's stat cards. */
export function StatTile({ label, value, hint, icon, tone = "default", loading, onClick, className }: StatItem) {
  const body = (
    <CardContent className="p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</div>
        {renderIcon(icon, iconTone[tone])}
      </div>
      {loading ? (
        <div className="mt-2 h-[22px] w-12 animate-pulse rounded bg-muted" />
      ) : (
        <div className={cn("mt-2 text-[22px] font-semibold leading-none tabular-nums", valueTone[tone])}>{value}</div>
      )}
      {hint !== undefined && hint !== null && hint !== "" && <div className="mt-2 text-[11px] text-muted-foreground">{hint}</div>}
    </CardContent>
  );
  return (
    <Card className={cn(tone === "danger" && "border-red-500/25", onClick && "cursor-pointer transition-colors hover:bg-accent/40", className)}>
      {onClick ? (
        <button type="button" onClick={onClick} className="block w-full text-left">
          {body}
        </button>
      ) : (
        body
      )}
    </Card>
  );
}

/** A row of KPI tiles with a per-page, persisted "Hide stats / Show stats" toggle. */
export function StatCards({ pageKey, items, className, gridClassName, defaultHidden = false }: StatCardsProps) {
  const [hidden, setHidden] = useStatsHidden(pageKey, defaultHidden);

  if (hidden) {
    return (
      <div className={cn("mb-5 flex items-center gap-3", className)}>
        <div className="h-px flex-1 bg-border" />
        <button
          type="button"
          onClick={() => setHidden(false)}
          className="inline-flex h-6 items-center gap-1.5 rounded-md px-2 text-[11px] text-muted-foreground hover:bg-accent hover:text-foreground"
          aria-expanded={false}
        >
          <Eye className="h-3.5 w-3.5" /> Show stats
          {items.length > 0 && <span className="text-muted-foreground/70">({items.length})</span>}
        </button>
      </div>
    );
  }

  return (
    <section className={cn("group/stats relative mb-5", className)} aria-label="Key stats">
      <div className="-mt-1 mb-1.5 flex justify-end">
        <button
          type="button"
          onClick={() => setHidden(true)}
          className="inline-flex h-6 items-center gap-1.5 rounded-md px-2 text-[11px] text-muted-foreground hover:bg-accent hover:text-foreground"
          aria-expanded
        >
          <EyeOff className="h-3.5 w-3.5" /> Hide stats
        </button>
      </div>
      <div className={cn("grid gap-3", gridClassName ?? defaultGrid(items.length))}>
        {items.map(({ key, ...item }, index) => (
          <StatTile key={key ?? (typeof item.label === "string" ? item.label : String(index))} {...item} />
        ))}
      </div>
    </section>
  );
}
