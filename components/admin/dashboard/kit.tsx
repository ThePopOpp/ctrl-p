"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

// Building blocks every dashboard card shares, so they look like one family
// (and like the shadcn cards the rest of the admin uses).

export const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

export function human(value: string | null | undefined) {
  return String(value || "unknown").replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function initials(value: string | null | undefined) {
  return String(value || "CP")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

export function statusTone(status: string) {
  if (["paid", "completed", "ready", "delivered", "proof_approved"].includes(status)) {
    return "border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
  }
  if (["pending", "proof_pending", "printing", "finishing", "file_check", "print_ready"].includes(status)) {
    return "border-primary/20 bg-primary/15 text-lime-800 dark:text-lime-200";
  }
  if (["unpaid", "needs_changes", "file_review", "on_hold"].includes(status)) {
    return "border-red-500/20 bg-red-500/10 text-red-700 dark:text-red-300";
  }
  return "border-border bg-secondary text-secondary-foreground";
}

export function StatusBadge({ status }: { status: string }) {
  return <Badge className={cn("border", statusTone(status))}>{human(status)}</Badge>;
}

/** A titled card: icon, title, description, an optional action and an "open" arrow. */
export function Frame({ title, description, icon: Icon, href, action, children, className, bodyClassName, iconClassName }: {
  title?: string; description?: string; icon?: LucideIcon; href?: string; action?: ReactNode; children: ReactNode;
  className?: string; bodyClassName?: string; iconClassName?: string;
}) {
  return (
    <div className={cn("flex h-full min-h-0 flex-col rounded-lg border bg-card text-card-foreground shadow-sm", className)}>
      {title && (
        <div className="flex items-start gap-2 p-4 pb-3">
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-base font-semibold leading-tight tracking-tight">{title}</h3>
            {description && <p className="mt-1 truncate text-sm text-muted-foreground">{description}</p>}
          </div>
          {action}
          {Icon && <Icon className={cn("h-5 w-5 shrink-0 text-primary", iconClassName)} />}
          {href && (
            <Link href={href} className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground" aria-label={`Open ${title}`}>
              <ArrowRight className="h-4 w-4" />
            </Link>
          )}
        </div>
      )}
      <div className={cn("min-h-0 flex-1 overflow-auto px-4 pb-4", !title && "pt-4", bodyClassName)}>{children}</div>
    </div>
  );
}

/** One KPI tile, like the command center's originals. */
export function Stat({ label, value, hint, href, icon: Icon, tone }: { label: string; value: ReactNode; hint?: ReactNode; href?: string; icon?: LucideIcon; tone?: "warn" | "good" }) {
  const body = (
    <div className={cn("flex h-full min-h-[96px] flex-col rounded-lg border bg-card p-4 text-card-foreground shadow-sm transition-colors", href && "hover:bg-accent/40",
      tone === "warn" && "border-amber-500/40", tone === "good" && "border-emerald-500/30")}>
      <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
        {Icon && <Icon className="h-3 w-3 shrink-0" />}<span className="truncate">{label}</span>
      </div>
      <div className="mt-2 truncate text-[22px] font-semibold leading-none tabular-nums">{value}</div>
      {hint && <div className="mt-2 truncate text-[11px] text-muted-foreground">{hint}</div>}
    </div>
  );
  return href ? <Link href={href} className="block h-full rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{body}</Link> : body;
}

export function Empty({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed p-3 text-center text-sm text-muted-foreground">
      <p>{children}</p>
      {action}
    </div>
  );
}

export function LeaderRow({ index, name, detail, value, onClick }: { index: number; name: string; detail: string; value: string; onClick?: () => void }) {
  const inner = (
    <>
      <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-secondary text-sm font-semibold">{index}</div>
      <div className="min-w-0 flex-1 text-left">
        <div className="truncate text-sm font-medium">{name}</div>
        <div className="truncate text-xs text-muted-foreground">{detail}</div>
      </div>
      <Badge variant="outline">{value}</Badge>
    </>
  );
  return onClick ? (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-3 border-b py-3 last:border-0 hover:bg-accent/30">{inner}</button>
  ) : (
    <div className="flex items-center gap-3 border-b py-3 last:border-0">{inner}</div>
  );
}
