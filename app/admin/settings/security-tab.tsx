"use client";

import { useState } from "react";
import { CheckCircle2, CircleDashed, ShieldCheck } from "lucide-react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ROLE_PERMISSIONS } from "@/lib/rbac/permissions";
import { ROLES } from "@/lib/rbac/roles";

import type { IntegrationsState } from "./settings-api";

function human(value: string) {
  return value.replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

type Check = { title: string; detail: string; ok: boolean };

function securityChecks(state: IntegrationsState): Check[] {
  const has = (key: string) => Boolean(state.keys[key]?.source);
  const twilioValidate = (state.keys.TWILIO_VALIDATE_WEBHOOK?.hint ?? "").toLowerCase();
  return [
    { title: "Integration keys encrypted", detail: `${state.encryptionEnv} is ${state.encryption === "ok" ? "set" : state.encryption === "invalid" ? "set but not 32 bytes" : "not set"} in Coolify.`, ok: state.encryption === "ok" },
    { title: "Twilio webhook signatures checked", detail: "TWILIO_VALIDATE_WEBHOOK=true makes texts and calls prove they came from Twilio.", ok: ["true", "1"].includes(twilioValidate) },
    { title: "Square webhook signature key", detail: "SQUARE_PRODUCTION_WEBHOOK_SIGNATURE_KEY verifies payment notifications.", ok: has("SQUARE_PRODUCTION_WEBHOOK_SIGNATURE_KEY") },
    { title: "Resend webhook signing secret", detail: "RESEND_WEBHOOK_SECRET verifies email delivery events.", ok: has("RESEND_WEBHOOK_SECRET") },
    { title: "Scheduled jobs protected", detail: "CRON_SECRET guards /api/cron/process-automations.", ok: has("CRON_SECRET") },
  ];
}

// Settings -> Security: who can do what (the RBAC map the admin console uses)
// and, for owners and admins, the webhook and secret checks.
export function SecurityTab({ state }: { state: IntegrationsState | null }) {
  const [query, setQuery] = useState("");
  const roles = Object.values(ROLES).filter((role) => !query.trim() || role.toLowerCase().includes(query.toLowerCase().trim()));
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_420px]">
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <CardTitle className="text-base">Roles and permissions</CardTitle>
              <CardDescription>The RBAC map used for dashboard routing and access checks. Only Super Admin and Admin can change integrations.</CardDescription>
            </div>
            <Input className="h-8 w-48 text-xs" placeholder="Filter roles" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {roles.map((role) => (
            <div key={role} className="rounded-lg border bg-background/35 p-3">
              <div className="flex items-center justify-between"><div className="font-medium">{human(role)}</div><ShieldCheck className="h-4 w-4 text-primary" /></div>
              <div className="mt-2 text-xs text-muted-foreground">{ROLE_PERMISSIONS[role]?.length || 0} permissions</div>
            </div>
          ))}
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Security checks</CardTitle>
          <CardDescription>Webhook signatures and secrets, read from Coolify and Settings &rarr; Integrations.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {!state && <p className="text-sm text-muted-foreground">Owners and admins see the checks here.</p>}
          {state && securityChecks(state).map((check) => (
            <div key={check.title} className="flex items-start gap-3 rounded-lg border bg-background/35 p-3">
              {check.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" /> : <CircleDashed className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />}
              <div className="min-w-0">
                <div className="text-sm font-medium">{check.title}</div>
                <div className="text-xs text-muted-foreground">{check.detail}</div>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
