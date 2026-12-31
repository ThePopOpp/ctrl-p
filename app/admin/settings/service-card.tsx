"use client";

import { useState, useTransition } from "react";
import { CheckCircle2, CircleDashed, Eye, EyeOff, KeyRound, Lock, PlugZap, X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { serviceAnySet, serviceConfigured, type IntegrationField, type IntegrationService, type KeyState } from "@/lib/integrations/registry";
import { cn } from "@/lib/utils";

import { adminAction, shortDate, type ActionResult } from "./settings-api";

type CardProps = {
  service: IntegrationService;
  keys: Record<string, KeyState>;
  readOnly: boolean;
  /** INTEGRATIONS_ENCRYPTION_KEY is set and valid. */
  canSave: boolean;
  encryptionEnv: string;
  testable: boolean;
  /** Reload the page state after a save or clear. */
  onChanged: () => void;
  hideHeader?: boolean;
};

function placeholderFor(field: IntegrationField, s: KeyState | undefined) {
  if (field.envOnly) return s?.source === "coolify" ? (field.secret ? "Set in Coolify" : s.hint ?? "Set in Coolify") : "Not set in Coolify";
  if (s?.source === "dashboard") return field.secret ? `${s.hint ?? "••••"} (saved; type to replace)` : s.hint ?? "";
  if (s?.source === "coolify") return field.secret ? "Using Coolify's value (type to override)" : `${s.hint ?? ""} (from Coolify; type to override)`.trim();
  return field.placeholder ?? "";
}

function sourceLine(field: IntegrationField, s: KeyState | undefined) {
  if (s?.unreadable) return s.source === "coolify" ? "Saved here but unreadable (encryption key changed); using Coolify" : "Saved here but unreadable (encryption key changed)";
  if (s?.source === "dashboard") return `Saved here${s.updatedAt ? ` ${shortDate(s.updatedAt)}` : ""}`;
  if (s?.source === "coolify") return field.envOnly ? "From Coolify (Coolify only)" : "From Coolify";
  return field.envOnly ? "Not set (Coolify only)" : "Not set";
}

function FieldInput({ field, state, value, disabled, onChange }: { field: IntegrationField; state: KeyState | undefined; value: string; disabled: boolean; onChange: (v: string) => void }) {
  const [show, setShow] = useState(false);
  const id = `int-${field.key}`;
  return (
    <div className="relative min-w-0 flex-1">
      <Input
        id={id}
        type={field.secret && !show ? "password" : "text"}
        value={value}
        disabled={disabled}
        autoComplete="off"
        spellCheck={false}
        placeholder={placeholderFor(field, state)}
        onChange={(e) => onChange(e.target.value)}
        className={cn("h-9 text-sm", field.secret && "pr-9")}
      />
      {field.secret && !disabled && (
        <button
          type="button"
          onClick={() => setShow((v) => !v)}
          aria-label={show ? `Hide ${field.label}` : `Show ${field.label}`}
          className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
        >
          {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      )}
    </div>
  );
}

/** One provider: status, fields with source hints, per-card Save and Test. */
export function ServiceCard({ service, keys, readOnly, canSave, encryptionEnv, testable, onChanged, hideHeader }: CardProps) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<ActionResult>({});
  const [confirmClear, setConfirmClear] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const configured = serviceConfigured(service, keys);
  const anySet = serviceAnySet(service, keys);
  const editable = service.fields.some((f) => !f.envOnly);
  const dirty = Object.values(values).some((v) => v.trim());

  const run = (fn: () => Promise<ActionResult>, after?: () => void) =>
    start(async () => {
      const result = await fn();
      setMsg(result);
      if (!result.error) after?.();
    });

  const save = () =>
    run(
      () => adminAction("/api/admin/integrations", { method: "PUT", body: JSON.stringify({ serviceId: service.id, values }) }),
      () => {
        setValues({});
        onChanged();
      },
    );
  const clear = (key: string) =>
    run(
      () => adminAction(`/api/admin/integrations?key=${encodeURIComponent(key)}`, { method: "DELETE" }),
      () => {
        setConfirmClear(null);
        onChanged();
      },
    );
  const test = () => run(() => adminAction("/api/admin/integrations/test", { method: "POST", body: JSON.stringify({ serviceId: service.id }) }));

  return (
    <section className="space-y-4 rounded-xl border bg-card p-4">
      {!hideHeader && (
        <div className="flex flex-wrap items-start gap-2">
          <div className="min-w-0 flex-1">
            <h3 className="flex flex-wrap items-center gap-2 font-medium">
              {service.name}
              {configured ? (
                <Badge variant="outline" className="gap-1 text-emerald-700 dark:text-emerald-300"><CheckCircle2 className="h-3 w-3" /> Set up</Badge>
              ) : (
                <Badge variant="outline" className="gap-1 text-muted-foreground"><CircleDashed className="h-3 w-3" /> {anySet ? "Incomplete" : "Not set"}</Badge>
              )}
              {service.status === "planned" && <Badge variant="secondary" className="text-[11px]">Not used yet</Badge>}
            </h3>
            <p className="mt-0.5 text-sm text-muted-foreground">{service.description}</p>
          </div>
          {testable && (
            <Button size="sm" variant="outline" disabled={pending || !anySet} onClick={test}>
              <PlugZap className="mr-1.5 h-3.5 w-3.5" /> Test
            </Button>
          )}
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        {service.fields.map((field) => {
          const s = keys[field.key];
          const disabled = readOnly || Boolean(field.envOnly) || pending;
          return (
            <div key={field.key} className="min-w-0 space-y-1.5">
              <label htmlFor={`int-${field.key}`} className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
                {field.label}
                {field.required && <span className="text-xs font-normal text-muted-foreground">(required)</span>}
                {field.envOnly && <Lock className="h-3 w-3 text-muted-foreground" aria-label="Coolify only" />}
              </label>
              <div className="flex items-center gap-1.5">
                <FieldInput field={field} state={s} value={values[field.key] ?? ""} disabled={disabled} onChange={(v) => { setValues((x) => ({ ...x, [field.key]: v })); setMsg({}); }} />
                {!readOnly && s?.source === "dashboard" && !field.envOnly && (
                  confirmClear === field.key ? (
                    <div className="flex shrink-0 items-center gap-1">
                      <Button size="xs" variant="destructive" disabled={pending} onClick={() => clear(field.key)}>Clear</Button>
                      <Button size="xs" variant="ghost" disabled={pending} onClick={() => setConfirmClear(null)}>Keep</Button>
                    </div>
                  ) : (
                    <Button size="icon-sm" variant="ghost" aria-label={`Clear ${field.label}`} disabled={pending} onClick={() => setConfirmClear(field.key)}>
                      <X className="h-4 w-4" />
                    </Button>
                  )
                )}
              </div>
              <p className="text-[11px] text-muted-foreground">
                {sourceLine(field, s)}
                <span className="ml-1.5 font-mono opacity-60">{field.key}</span>
              </p>
              {field.help && <p className="text-[11px] text-muted-foreground">{field.help}</p>}
            </div>
          );
        })}
      </div>

      {service.envOnlyReason && service.fields.some((f) => f.envOnly) && (
        <p className="text-xs text-muted-foreground"><Lock className="mr-1 inline h-3 w-3" />{service.envOnlyReason}</p>
      )}

      {!readOnly && (editable || msg.ok || msg.error) && (
        <div className="flex flex-wrap items-center gap-2">
          {editable && (
            <Button size="sm" disabled={pending || !dirty || !canSave} onClick={save}>
              <KeyRound className="mr-1.5 h-3.5 w-3.5" /> {pending ? "Saving…" : "Save"}
            </Button>
          )}
          {editable && !canSave && <span className="text-xs text-amber-700 dark:text-amber-300">Saving keys here needs {encryptionEnv} set in Coolify.</span>}
          {(msg.ok || msg.error) && <span role="status" className={cn("text-sm", msg.error ? "text-destructive" : "text-muted-foreground")}>{msg.error ?? msg.ok}</span>}
        </div>
      )}
    </section>
  );
}
