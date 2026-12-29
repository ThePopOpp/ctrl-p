import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const TONE: Record<string, string> = {
  active: "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  draft: "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  archived: "border-border bg-muted text-muted-foreground",
};

export function StatusBadge({ status, deleted, className }: { status: string; deleted?: boolean; className?: string }) {
  if (deleted) return <Badge variant="outline" className={cn("border-destructive/40 bg-destructive/10 text-destructive", className)}>Deleted</Badge>;
  return <Badge variant="outline" className={cn("capitalize", TONE[status] ?? "", className)}>{status}</Badge>;
}
