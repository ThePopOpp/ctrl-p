import type { LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";

// Small pieces shared by pages built on CollectionView (ported from Echo).

/** An icon in a muted tile: the "media" of a row with no photo. */
export function IconTile({ icon: Icon, className }: { icon: LucideIcon; className?: string }) {
  return (
    <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground", className)}>
      <Icon className="h-4 w-4" />
    </span>
  );
}

/** Label/value rows for a preview panel. */
export function DetailList({ rows, className }: { rows: [string, React.ReactNode][]; className?: string }) {
  return (
    <dl className={cn("divide-y rounded-xl border px-3 text-sm", className)}>
      {rows.map(([label, value]) => (
        <div key={label} className="grid grid-cols-[8rem_1fr] gap-2 py-2">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="min-w-0 break-words">{value ?? <span className="text-muted-foreground">—</span>}</dd>
        </div>
      ))}
    </dl>
  );
}

export const muted = (value: React.ReactNode) => <span className="text-muted-foreground">{value ?? "—"}</span>;
