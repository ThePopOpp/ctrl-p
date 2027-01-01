"use client";

import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type ReactNode } from "react";
import { Building2, Lock } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { SHOP_TIME_ZONE } from "@/lib/admin/reports/ranges";
import {
  DEFAULT_ORG_SETTINGS,
  MAX_SALES_TAX_RATE,
  ORG_TEXT_FIELDS,
  SOCIAL_NETWORKS,
  type OrgSettings,
  type OrgTextField,
  type OrgTextKey,
  type SocialNetwork,
} from "@/lib/org/fields";
import { cn } from "@/lib/utils";

import { adminFetch, shortDate } from "./settings-api";

// Settings -> Organization form (modeled on Redial's): two columns on
// desktop, one on mobile, each field with the {{org_*}} placeholder it fills.
// Saves through /api/admin/settings/organization (owners and admins only).

type Loaded = {
  settings: OrgSettings;
  tableReady: boolean;
  notice: string | null;
  canEdit: boolean;
  updatedAt: string | null;
  updatedBy: string | null;
};

type Draft = Record<OrgTextKey, string> & {
  time_zone: string;
  sales_tax_rate: string;
  social_links: Record<SocialNetwork, string>;
};

const COMMON_ZONES = [
  "America/Phoenix",
  "America/Los_Angeles",
  "America/Denver",
  "America/Chicago",
  "America/New_York",
  "America/Anchorage",
  "Pacific/Honolulu",
  "UTC",
];

function toDraft(settings: OrgSettings): Draft {
  const text = Object.fromEntries(ORG_TEXT_FIELDS.map((f) => [f.key, settings[f.key] ?? ""])) as Record<OrgTextKey, string>;
  const social = Object.fromEntries(SOCIAL_NETWORKS.map((n) => [n.id, settings.social_links[n.id] ?? ""])) as Record<SocialNetwork, string>;
  return { ...text, time_zone: settings.time_zone, sales_tax_rate: String(settings.sales_tax_rate), social_links: social };
}

function allTimeZones(current: string) {
  let zones: string[] = [];
  try {
    zones = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [];
  } catch {
    zones = [];
  }
  const rest = zones.filter((z) => !COMMON_ZONES.includes(z));
  return { common: COMMON_ZONES, rest: current && !COMMON_ZONES.includes(current) && !rest.includes(current) ? [current, ...rest] : rest };
}

function withoutKey(errors: Record<string, string>, key: string) {
  if (!(key in errors)) return errors;
  const next = { ...errors };
  delete next[key];
  return next;
}

const selectClass =
  "flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 dark:[color-scheme:dark]";

function Token({ token }: { token: string }) {
  return <code className="rounded bg-muted px-1 py-px font-mono text-[11px] text-foreground/80">{`{{${token}}}`}</code>;
}

function Helper({ children, error }: { children?: ReactNode; error?: string }) {
  return (
    <>
      {children && <p className="text-xs leading-5 text-muted-foreground">{children}</p>}
      {error && <p className="text-xs leading-5 text-red-600 dark:text-red-400">{error}</p>}
    </>
  );
}

function TextField({ field, value, error, readOnly, onChange }: { field: OrgTextField; value: string; error?: string; readOnly: boolean; onChange: (v: string) => void }) {
  const id = `org-${field.key}`;
  const common = {
    id,
    value,
    readOnly,
    placeholder: field.placeholder,
    maxLength: field.max,
    "aria-invalid": Boolean(error) || undefined,
    onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(e.target.value),
    className: cn(error && "border-red-500/60", readOnly && "cursor-default bg-muted/40"),
  };
  return (
    <div className={cn("min-w-0 space-y-1.5", field.wide && "md:col-span-2")}>
      <label htmlFor={id} className="flex items-center gap-1.5 text-sm font-medium">
        {field.label}
        {field.required && <span className="text-xs font-normal text-muted-foreground">(required)</span>}
      </label>
      {field.kind === "multiline" ? (
        <Textarea {...common} rows={3} className={cn("min-h-[76px] resize-y", common.className)} />
      ) : (
        <Input
          {...common}
          type={field.kind === "email" ? "email" : field.kind === "url" || field.kind === "logo" ? "url" : field.kind === "phone" ? "tel" : "text"}
          autoComplete="off"
          spellCheck={field.kind === "text"}
        />
      )}
      <Helper error={error}>
        {field.token && (
          <>
            <Token token={field.token} /> in emails.
          </>
        )}
        {field.help ? ` ${field.help}` : null}
      </Helper>
    </div>
  );
}

export function OrganizationForm() {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(() => toDraft(DEFAULT_ORG_SETTINGS));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await adminFetch("/api/admin/settings/organization");
      const body = (await res.json().catch(() => ({}))) as Partial<Loaded> & { error?: string };
      if (!res.ok || !body.settings) {
        setLoadError(body.error || `Couldn't load organization settings (${res.status}).`);
        return;
      }
      const next: Loaded = {
        settings: body.settings,
        tableReady: Boolean(body.tableReady),
        notice: body.notice ?? null,
        canEdit: Boolean(body.canEdit),
        updatedAt: body.updatedAt ?? null,
        updatedBy: body.updatedBy ?? null,
      };
      setLoaded(next);
      setDraft(toDraft(next.settings));
      setLoadError(null);
    } catch {
      setLoadError("Couldn't reach the server.");
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const baseline = useMemo(() => (loaded ? toDraft(loaded.settings) : null), [loaded]);
  const dirty = Boolean(baseline) && JSON.stringify(baseline) !== JSON.stringify(draft);
  const canEdit = Boolean(loaded?.canEdit);
  const canSave = canEdit && Boolean(loaded?.tableReady);
  const readOnly = !canSave || saving;
  const zones = useMemo(() => allTimeZones(draft.time_zone), [draft.time_zone]);

  const setField = (key: keyof Draft, value: string) => {
    setDraft((d) => ({ ...d, [key]: value }));
    setErrors((e) => withoutKey(e, key));
    setMsg({});
  };
  const setSocial = (network: SocialNetwork, value: string) => {
    setDraft((d) => ({ ...d, social_links: { ...d.social_links, [network]: value } }));
    setErrors((e) => withoutKey(e, `social_links.${network}`));
    setMsg({});
  };

  const save = async () => {
    if (!dirty || !canSave) return;
    setSaving(true);
    setMsg({});
    try {
      const res = await adminFetch("/api/admin/settings/organization", { method: "PUT", body: JSON.stringify({ settings: draft }) });
      const body = (await res.json().catch(() => ({}))) as { ok?: string; error?: string; fieldErrors?: Record<string, string>; settings?: OrgSettings; updatedAt?: string };
      if (!res.ok) {
        setErrors(body.fieldErrors ?? {});
        setMsg({ error: body.error || `Couldn't save (${res.status}).` });
        return;
      }
      if (body.settings) {
        const settings = body.settings;
        setLoaded((l) => (l ? { ...l, settings, updatedAt: body.updatedAt ?? l.updatedAt } : l));
        setDraft(toDraft(settings));
      }
      setErrors({});
      setMsg({ ok: body.ok || "Saved." });
    } catch {
      setMsg({ error: "Couldn't reach the server." });
    } finally {
      setSaving(false);
    }
  };

  const reset = () => {
    if (baseline) setDraft(baseline);
    setErrors({});
    setMsg({});
  };

  if (!loaded) {
    return (
      <Card>
        <CardContent className="p-5 text-sm text-muted-foreground">{loadError ?? "Loading organization settings..."}</CardContent>
      </Card>
    );
  }

  const fields = (section: OrgTextField["section"]) => ORG_TEXT_FIELDS.filter((f) => f.section === section);
  const textField = (f: OrgTextField) => (
    <TextField key={f.key} field={f} value={draft[f.key]} error={errors[f.key]} readOnly={readOnly} onChange={(v) => setField(f.key, v)} />
  );

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base"><Building2 className="h-4 w-4" /> Organization</CardTitle>
        <CardDescription>
          Your business details. Emails and texts fill in the placeholders shown under each field.
          {loaded.updatedAt && (
            <span className="block text-xs">Last saved {shortDate(loaded.updatedAt)}{loaded.updatedBy ? ` by ${loaded.updatedBy}` : ""}.</span>
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {loaded.notice && (
          <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-200">{loaded.notice}</div>
        )}
        {!canEdit && (
          <div className="flex items-start gap-2 rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">
            <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" /> Only owners and admins can change organization settings. You can view them here.
          </div>
        )}

        <div className="grid gap-4 md:grid-cols-2">
          {fields("organization").map(textField)}
          <div className="min-w-0 space-y-1.5">
            <label htmlFor="org-time_zone" className="text-sm font-medium">Time zone</label>
            <select
              id="org-time_zone"
              className={cn(selectClass, errors.time_zone && "border-red-500/60")}
              value={draft.time_zone}
              disabled={readOnly}
              onChange={(e) => setField("time_zone", e.target.value)}
            >
              <optgroup label="Common">
                {zones.common.map((z) => <option key={z} value={z}>{z.replace(/_/g, " ")}</option>)}
              </optgroup>
              {zones.rest.length > 0 && (
                <optgroup label="All time zones">
                  {zones.rest.map((z) => <option key={z} value={z}>{z.replace(/_/g, " ")}</option>)}
                </optgroup>
              )}
            </select>
            <Helper error={errors.time_zone}>
              What &quot;today&quot; means on the dashboard, analytics and reports.
              {draft.time_zone !== SHOP_TIME_ZONE && <span className="text-amber-700 dark:text-amber-300"> Reports still count days in {SHOP_TIME_ZONE} until they&apos;re switched over.</span>}
            </Helper>
          </div>
        </div>

        <div className="space-y-3 border-t pt-5">
          <div>
            <h3 className="text-sm font-semibold">Brand and storefront</h3>
            <p className="text-xs text-muted-foreground">Support contact, hours, pickup, logos and the default sales tax rate.</p>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {fields("brand").map(textField)}
            <div className="min-w-0 space-y-1.5">
              <label htmlFor="org-sales_tax_rate" className="text-sm font-medium">Sales tax rate (%)</label>
              <Input
                id="org-sales_tax_rate"
                inputMode="decimal"
                value={draft.sales_tax_rate}
                readOnly={readOnly}
                placeholder="8.6"
                aria-invalid={Boolean(errors.sales_tax_rate) || undefined}
                onChange={(e) => setField("sales_tax_rate", e.target.value)}
                className={cn(errors.sales_tax_rate && "border-red-500/60", readOnly && "cursor-default bg-muted/40")}
              />
              <Helper error={errors.sales_tax_rate}>
                Arizona&apos;s {DEFAULT_ORG_SETTINGS.sales_tax_rate}% by default (see the FAQ), 0 to {MAX_SALES_TAX_RATE}. Kept for reference; checkout and invoices don&apos;t apply it automatically yet.
              </Helper>
            </div>
          </div>
        </div>

        <div className="space-y-3 border-t pt-5">
          <div>
            <h3 className="text-sm font-semibold">Social links</h3>
            <p className="text-xs text-muted-foreground">Full profile URLs. Leave a network empty to hide it.</p>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {SOCIAL_NETWORKS.map((network) => {
              const key = `social_links.${network.id}`;
              return (
                <div key={network.id} className="min-w-0 space-y-1.5">
                  <label htmlFor={`org-social-${network.id}`} className="text-sm font-medium">{network.label}</label>
                  <Input
                    id={`org-social-${network.id}`}
                    type="url"
                    value={draft.social_links[network.id]}
                    readOnly={readOnly}
                    placeholder={network.placeholder}
                    maxLength={500}
                    autoComplete="off"
                    aria-invalid={Boolean(errors[key]) || undefined}
                    onChange={(e) => setSocial(network.id, e.target.value)}
                    className={cn(errors[key] && "border-red-500/60", readOnly && "cursor-default bg-muted/40")}
                  />
                  <Helper error={errors[key]} />
                </div>
              );
            })}
          </div>
        </div>

        {canEdit && (
          <div className="flex flex-wrap items-center gap-3 border-t pt-4">
            <Button onClick={() => void save()} disabled={!dirty || !canSave || saving}>{saving ? "Saving..." : "Save"}</Button>
            {dirty && !saving && <Button variant="ghost" onClick={reset}>Discard changes</Button>}
            {msg.ok && <span className="text-sm text-emerald-700 dark:text-emerald-300" role="status">{msg.ok}</span>}
            {msg.error && <span className="text-sm text-red-600 dark:text-red-400" role="alert">{msg.error}</span>}
            {!msg.ok && !msg.error && dirty && <span className="text-xs text-muted-foreground">Unsaved changes</span>}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
