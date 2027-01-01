"use client";

import Link from "next/link";
import { useState } from "react";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { FEATURE_GROUPS, featuresForRole } from "@/lib/admin/dashboard/features";
import { DockPanel } from "./dock-panel";

// "All features" (from Echo's feature menu): every admin page in one
// slide-out, grouped like the sidebar, with search.
export function FeatureMenu({ open, onOpenChange, role }: { open: boolean; onOpenChange: (open: boolean) => void; role?: string | null }) {
  const [q, setQ] = useState("");
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const list = featuresForRole(role).filter((f) => {
    const text = `${f.title} ${f.what} ${f.group}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
  const close = () => {
    onOpenChange(false);
    setQ("");
  };

  return (
    <DockPanel open={open} onOpenChange={(o) => (o ? onOpenChange(true) : close())} id="feature-menu" defaultWidth={560}
      title="All features" description="Every part of the Ctrl+P admin, and where to find it.">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search features" aria-label="Search features" className="pl-9" />
      </div>
      {list.length === 0 && <p className="py-10 text-center text-sm text-muted-foreground">No feature matches.</p>}
      {FEATURE_GROUPS.map((group) => {
        const items = list.filter((f) => f.group === group);
        if (!items.length) return null;
        return (
          <section key={group} className="space-y-2">
            <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{group}</h3>
            <div className="grid gap-2 sm:grid-cols-2">
              {items.map(({ title, href, icon: Icon, what }) => (
                <Link key={href} href={href} onClick={close}
                  className="flex gap-3 rounded-lg border bg-card p-3 transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-secondary"><Icon className="h-4 w-4" /></span>
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">{title}</span>
                    <span className="line-clamp-2 text-xs text-muted-foreground">{what}</span>
                  </span>
                </Link>
              ))}
            </div>
          </section>
        );
      })}
    </DockPanel>
  );
}
