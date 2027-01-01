"use client";

import { useCallback, useEffect, useState } from "react";

import { OrganizationSettings } from "@/components/admin/admin-settings";
import { AdminShell } from "@/components/admin/shell/admin-shell";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

import { AuditTab } from "./audit-tab";
import { ContactRepliesTab } from "./contact-replies-tab";
import { IntegrationsPanel } from "./integrations-panel";
import { OrganizationForm } from "./organization-form";
import { SecurityTab } from "./security-tab";
import { isManagerRole, loadIntegrationsState, type IntegrationsState } from "./settings-api";
import { TrackingTab } from "./tracking-tab";

const TABS = ["organization", "contact-replies", "integrations", "tracking", "security", "audit"] as const;
type Tab = (typeof TABS)[number];
const MANAGER_TABS = new Set<Tab>(["integrations", "tracking"]);

function SettingsTabs({ role }: { role: string }) {
  const manager = isManagerRole(role);
  const [tab, setTab] = useState<Tab>("organization");
  const [group, setGroup] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ connected?: string | null; oauthError?: string | null; calendar?: string | null }>({});
  const [state, setState] = useState<IntegrationsState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Deep links: ?tab=integrations&group=google, the OAuth callbacks
  // (?connected= / ?oauth_error=) and Bookings' calendar callback (?tab=calendar).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const wanted = params.get("tab");
    if (wanted === "calendar") {
      setTab(manager ? "integrations" : "organization");
      setGroup("google");
      const error = params.get("calendar_error");
      setNotice({ calendar: params.get("calendar_connected") ? "Google Calendar sync connected." : error ? `Google Calendar sync didn't connect (${error.replace(/[^a-z_]/gi, "").slice(0, 40)}).` : null });
    } else if (wanted && (TABS as readonly string[]).includes(wanted) && (manager || !MANAGER_TABS.has(wanted as Tab))) {
      setTab(wanted as Tab);
      setGroup(params.get("group"));
      setNotice({ connected: params.get("connected"), oauthError: params.get("oauth_error") });
    }
  }, [manager]);

  const reload = useCallback(async () => {
    if (!manager) return;
    const result = await loadIntegrationsState();
    if (result.state) {
      setState(result.state);
      setLoadError(null);
    } else {
      setLoadError(result.forbidden ? "Only owners and admins can see integrations." : result.error ?? "Couldn't load integrations.");
    }
  }, [manager]);

  useEffect(() => { void reload(); }, [reload]);

  const choose = (value: string) => {
    setTab(value as Tab);
    try {
      const url = new URL(window.location.href);
      url.search = "";
      if (value !== "organization") url.searchParams.set("tab", value);
      window.history.replaceState(null, "", url);
    } catch {
      /* ignore */
    }
  };

  const pending = <Card><CardContent className="p-5 text-sm text-muted-foreground">{loadError ?? "Loading integrations..."}</CardContent></Card>;

  return (
    <>
      <div className="mb-5">
        <h1 className="text-[25px] font-semibold tracking-tight">Settings</h1>
        <p className="mt-1 max-w-3xl text-sm leading-5 text-muted-foreground">Your organization, contact page replies, service integrations and keys, website tracking tags, staff security, and the record of admin actions.</p>
      </div>
      {notice.calendar && <div className="mb-4 rounded-xl border p-3 text-sm">{notice.calendar}</div>}
      <Tabs value={tab} onValueChange={choose}>
        <TabsList className="mb-5 h-auto flex-wrap justify-start">
          <TabsTrigger value="organization">Organization</TabsTrigger>
          <TabsTrigger value="contact-replies">Contact replies</TabsTrigger>
          {manager && <TabsTrigger value="integrations">Integrations</TabsTrigger>}
          {manager && <TabsTrigger value="tracking">Tracking tags</TabsTrigger>}
          <TabsTrigger value="security">Security</TabsTrigger>
          <TabsTrigger value="audit">Audit log</TabsTrigger>
        </TabsList>
        <TabsContent value="organization"><OrganizationSettings form={<OrganizationForm />} /></TabsContent>
        <TabsContent value="contact-replies"><ContactRepliesTab /></TabsContent>
        {manager && (
          <TabsContent value="integrations">
            {state ? <IntegrationsPanel state={state} readOnly={!manager} initialGroup={group} notice={notice} onChanged={() => void reload()} /> : pending}
          </TabsContent>
        )}
        {manager && (
          <TabsContent value="tracking">
            {state ? <TrackingTab state={state} readOnly={!manager} onChanged={() => void reload()} /> : pending}
          </TabsContent>
        )}
        <TabsContent value="security"><SecurityTab state={state} /></TabsContent>
        <TabsContent value="audit"><AuditTab canSeeConnector={manager} /></TabsContent>
      </Tabs>
    </>
  );
}

// Admin -> Settings: Organization, Integrations, Tracking tags, Security and
// Audit log tabs (modeled on Redial's settings). Integrations and Tracking
// tags are for owners and admins (super_admin, admin) only.
export function SettingsView() {
  return <AdminShell crumb={["Settings"]}>{(profile) => <SettingsTabs role={profile.role} />}</AdminShell>;
}
