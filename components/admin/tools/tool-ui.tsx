"use client";

import type { ReactNode } from "react";
import { AlertTriangle, DatabaseZap, Loader2, RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { NeedsMigrationError } from "@/lib/admin/tools/client";
import { cn } from "@/lib/utils";

// Small shared pieces for the admin tool pages (Reports, Plans, Knowledge,
// Prospects, Documents, Media library).

export function ToolHeader({ title, description, actions }: { title: string; description: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
      <div>
        <h1 className="text-[25px] font-semibold tracking-tight">{title}</h1>
        <p className="mt-1 max-w-3xl text-sm leading-5 text-muted-foreground">{description}</p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** Shown when the tool's tables aren't in the database yet. */
export function NeedsMigrationNotice({ tool }: { tool: string }) {
  return (
    <Card className="border-amber-500/40 bg-amber-500/5">
      <CardContent className="flex gap-4 p-6">
        <DatabaseZap className="mt-0.5 h-6 w-6 shrink-0 text-amber-600 dark:text-amber-300" />
        <div className="space-y-1.5 text-sm">
          <div className="font-semibold">{tool} needs a database update</div>
          <p className="text-muted-foreground">
            Its tables aren&apos;t in the database yet. Apply <code className="rounded bg-muted px-1 py-0.5 text-xs">supabase/migrations/20261231000004_admin_tools.sql</code> and reload this page. Nothing else in the admin is affected.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

export function ErrorNotice({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <Card className="border-red-500/30">
      <CardContent className="flex flex-wrap items-center gap-3 p-5 text-sm">
        <AlertTriangle className="h-5 w-5 shrink-0 text-red-600 dark:text-red-300" />
        <span className="min-w-0 flex-1 text-red-700 dark:text-red-300">{message}</span>
        {onRetry && <Button size="sm" variant="outline" onClick={onRetry}><RefreshCw className="h-3.5 w-3.5" /> Try again</Button>}
      </CardContent>
    </Card>
  );
}

export function LoadingNotice({ label = "Loading..." }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 rounded-xl border border-dashed p-8 text-sm text-muted-foreground">
      <Loader2 className="h-4 w-4 animate-spin" /> {label}
    </div>
  );
}

export function EmptyNotice({ icon: Icon, title, children, className }: { icon: React.ComponentType<{ className?: string }>; title: string; children?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center gap-2 rounded-xl border border-dashed p-10 text-center", className)}>
      <Icon className="h-7 w-7 text-muted-foreground" />
      <div className="font-medium">{title}</div>
      {children && <div className="max-w-md text-sm text-muted-foreground">{children}</div>}
    </div>
  );
}

export function FieldLabel({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-muted-foreground">{hint}</span>}
    </label>
  );
}

export const isNeedsMigration = (error: unknown) => error instanceof NeedsMigrationError;

export const errorMessage = (error: unknown, fallback = "Something went wrong.") =>
  error instanceof Error && error.message ? error.message : typeof error === "string" && error ? error : fallback;

/** A native <select> styled like the inputs (simpler than the Radix Select for forms). */
export function NativeSelect({ value, onChange, options, className, ...rest }: { value: string; onChange: (value: string) => void; options: { value: string; label: string }[]; className?: string } & Omit<React.SelectHTMLAttributes<HTMLSelectElement>, "value" | "onChange">) {
  return (
    <select
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className={cn("h-10 w-full rounded-md border border-input bg-background px-3 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", className)}
      {...rest}
    >
      {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
  );
}
