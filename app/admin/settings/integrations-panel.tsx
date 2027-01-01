"use client";

import { useEffect, useState, useTransition } from "react";
import {
  AlertTriangle, Bot, Boxes, CalendarDays, Cloud, Copy, CreditCard, Globe, LayoutGrid, Link2, Link2Off, MessagesSquare, Palette, Printer, Server, Share2, ShoppingBag, Truck, Webhook,
  type LucideIcon,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { categoriesWithOther, OWN_TAB_SERVICES, serviceById, serviceConfigured, type IntegrationService, type OAuthProviderId } from "@/lib/integrations/registry";
import { cn } from "@/lib/utils";

import { ServiceCard } from "./service-card";
import { adminAction, adminFetch, shortDate, type ActionResult, type IntegrationsState } from "./settings-api";

const ICONS: Record<string, LucideIcon> = {
  communications: MessagesSquare,
  payments: CreditCard,
  ai: Bot,
  google: Cloud,
  search: Globe,
  microsoft: LayoutGrid,
  shipping: Truck,
  vendors: Printer,
  website: ShoppingBag,
  social: Share2,
  design: Palette,
  automation: Webhook,
  platform: Server,
  other: Boxes,
};

const OAUTH_ERRORS: Record<string, string> = {
  denied: "Permission wasn't granted.",
  state: "The sign-in expired or didn't match. Try again.",
  forbidden: "Only owners and admins can connect accounts.",
  not_configured: "Set the OAuth client ID and secret first.",
  failed: "Connecting didn't work. Check the client ID, secret and redirect URI, then try again.",
};

function CopyText({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <code className="min-w-0 truncate rounded bg-muted px-1.5 py-0.5 text-[11px]">{text}</code>
      <Button size="icon-sm" variant="ghost" aria-label="Copy" onClick={() => { void navigator.clipboard?.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>
        <Copy className={cn("h-3.5 w-3.5", copied && "text-emerald-600")} />
      </Button>
    </span>
  );
}

/** Connect Google / Microsoft for the business: connected account, scopes, disconnect. */
function ConnectionPanel({ provider, service, state, readOnly, onChanged }: { provider: OAuthProviderId; service: IntegrationService; state: IntegrationsState; readOnly: boolean; onChanged: () => void }) {
  const [msg, setMsg] = useState<ActionResult>({});
  const [confirm, setConfirm] = useState(false);
  const [pending, start] = useTransition();
  const connection = state.connections.find((c) => c.provider === provider);
  const info = state.oauth[provider];
  const ready = serviceConfigured(service, state.keys);
  const name = provider === "google" ? "Google" : "Microsoft";

  // Google Business Profile (review sync and replies) is optional extra access. Google keeps
  // earlier grants (include_granted_scopes), so a plain reconnect doesn't drop it.
  const reviewsAccess = provider === "google" && Boolean(connection?.scopes?.includes("https://www.googleapis.com/auth/business.manage"));
  const connect = (extras: string[] = []) =>
    start(async () => {
      try {
        const res = await adminFetch(`/api/admin/integrations/oauth/${provider}/start`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ extras }),
        });
        const body = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
        if (!res.ok || !body.url) return setMsg({ error: body.error || "Couldn't start connecting." });
        window.location.href = body.url;
      } catch {
        setMsg({ error: "Couldn't reach the server." });
      }
    });
  const disconnect = () =>
    start(async () => {
      const result = await adminAction(`/api/admin/integrations/connections?provider=${provider}`, { method: "DELETE" });
      setMsg(result);
      setConfirm(false);
      if (!result.error) onChanged();
    });

  return (
    <section className="space-y-3 rounded-xl border border-dashed bg-card p-4">
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="flex items-center gap-2 font-medium"><Link2 className="h-4 w-4" /> Connect {name}</h3>
          <p className="text-sm text-muted-foreground">The business account Ctrl+P acts as: {info?.scopes.join(", ")}. Tokens are stored encrypted.</p>
        </div>
        {connection ? (
          <Badge variant="outline" className={connection.status === "active" ? "text-emerald-700 dark:text-emerald-300" : "text-destructive"}>{connection.status === "active" ? "Connected" : "Needs reconnecting"}</Badge>
        ) : (
          <Badge variant="outline" className="text-muted-foreground">Not connected</Badge>
        )}
      </div>

      {connection && (
        <div className="rounded-lg bg-muted/50 p-3 text-sm">
          <div className="font-medium">{connection.account_email || `${name} account`}</div>
          <div className="text-xs text-muted-foreground">Connected {shortDate(connection.created_at)}{connection.updated_at !== connection.created_at ? `, updated ${shortDate(connection.updated_at)}` : ""}</div>
          {connection.last_error && <div className="mt-1 text-xs text-destructive">{connection.last_error}</div>}
        </div>
      )}

      <div className="space-y-1 text-xs text-muted-foreground">
        <div>Redirect URI to add in the {provider === "google" ? "Google Cloud console OAuth client" : "Entra app registration (Web platform)"}:</div>
        {info && <CopyText text={info.redirectUri} />}
        {provider === "google" && (
          <>
            <div className="pt-1">Bookings &rarr; Google Calendar sync uses the same client with this one too:</div>
            <CopyText text={state.calendarRedirectUri} />
          </>
        )}
      </div>

      {!readOnly && (
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" disabled={pending || !ready || state.encryption !== "ok" || !state.tableReady} onClick={() => connect()}>
            <Link2 className="mr-1.5 h-3.5 w-3.5" /> {connection ? `Reconnect ${name}` : `Connect ${name}`}
          </Button>
          {provider === "google" && (
            <Button size="sm" variant="outline" disabled={pending || !ready || state.encryption !== "ok" || !state.tableReady} onClick={() => connect(["reviews"])} title="Also allow reading and replying to Google Business Profile reviews">
              {reviewsAccess ? "Reviews access on · reconnect" : "Connect with reviews access"}
            </Button>
          )}
          {connection && (confirm ? (
            <>
              <Button size="sm" variant="destructive" disabled={pending} onClick={disconnect}>Disconnect</Button>
              <Button size="sm" variant="ghost" disabled={pending} onClick={() => setConfirm(false)}>Keep</Button>
            </>
          ) : (
            <Button size="sm" variant="outline" disabled={pending} onClick={() => setConfirm(true)}><Link2Off className="mr-1.5 h-3.5 w-3.5" /> Disconnect</Button>
          ))}
          {!ready && <span className="text-xs text-muted-foreground">Set the client ID and secret above first.</span>}
          {(msg.ok || msg.error) && <span role="status" className={cn("text-sm", msg.error ? "text-destructive" : "text-muted-foreground")}>{msg.error ?? msg.ok}</span>}
        </div>
      )}
    </section>
  );
}

type CalendarStatus = { integration: { account_email: string | null; calendar_name: string | null; is_active: boolean } | null; configured: boolean } | null;

/** The existing Bookings -> Google Calendar sync connection, shown for reference. */
function CalendarSyncStatus() {
  const [status, setStatus] = useState<CalendarStatus>(null);
  useEffect(() => {
    let alive = true;
    adminFetch("/api/admin/calendar")
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => { if (alive) setStatus(body as CalendarStatus); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);
  if (!status) return null;
  const active = status.integration?.is_active;
  return (
    <section className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-4 text-sm">
      <CalendarDays className="h-4 w-4 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <div className="font-medium">Bookings calendar sync</div>
        <div className="text-xs text-muted-foreground">
          {active ? `Connected: ${status.integration?.account_email || status.integration?.calendar_name || "Google Calendar"}` : status.configured ? "Not connected." : "Needs the OAuth client ID and secret above."} Managed in Admin &rarr; Bookings.
        </div>
      </div>
      <Button size="sm" variant="outline" asChild><a href="/admin/bookings">Open Bookings</a></Button>
    </section>
  );
}

export function IntegrationsPanel({ state, readOnly, initialGroup, notice, onChanged }: { state: IntegrationsState; readOnly: boolean; initialGroup?: string | null; notice?: { connected?: string | null; oauthError?: string | null }; onChanged: () => void }) {
  const groups = categoriesWithOther();
  const [active, setActive] = useState(groups.some((g) => g.id === initialGroup) ? initialGroup! : groups[0].id);
  const group = groups.find((g) => g.id === active) ?? groups[0];
  const Icon = ICONS[group.id] ?? Boxes;
  const canSave = state.encryption === "ok" && state.tableReady;

  const choose = (id: string) => {
    setActive(id);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", "integrations");
      url.searchParams.set("group", id);
      url.searchParams.delete("connected");
      url.searchParams.delete("oauth_error");
      window.history.replaceState(null, "", url);
    } catch {
      /* ignore */
    }
  };

  const oauthError = notice?.oauthError ? OAUTH_ERRORS[notice.oauthError.split("_").slice(1).join("_")] ?? "Connecting didn't work." : null;

  return (
    <div className="space-y-4">
      {state.encryption !== "ok" && (
        <div className="flex gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div>
            <div className="font-medium">Saving keys here needs {state.encryptionEnv} set in Coolify.</div>
            <div className="text-muted-foreground">
              {state.encryption === "invalid" ? "It's set but isn't 32 bytes. " : ""}Make one with <code className="rounded bg-background px-1">openssl rand -base64 32</code>, add it to the app's environment in Coolify and redeploy. Until then this page shows what Coolify has, read-only.
            </div>
          </div>
        </div>
      )}
      {state.encryption === "ok" && !state.tableReady && (
        <div className="flex gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div>The integration tables aren&apos;t in the database yet (migration 20261231000002_integration_settings.sql). Coolify values still work.</div>
        </div>
      )}
      {notice?.connected && <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm">{notice.connected === "microsoft" ? "Microsoft" : "Google"} connected.</div>}
      {oauthError && <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{oauthError}</div>}

      <div className="grid gap-6 md:grid-cols-[14rem_minmax(0,1fr)]">
        <nav aria-label="Integration categories" className="-mx-1 flex gap-1 overflow-x-auto px-1 md:sticky md:top-20 md:mx-0 md:flex-col md:self-start md:overflow-visible md:border-r md:px-0 md:pr-3">
          {groups.map((g) => {
            const services = g.ids.map((id) => serviceById(id)).filter((s): s is IntegrationService => Boolean(s) && !OWN_TAB_SERVICES.has(s!.id));
            const done = services.filter((s) => serviceConfigured(s, state.keys)).length;
            const on = g.id === group.id;
            const GroupIcon = ICONS[g.id] ?? Boxes;
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => choose(g.id)}
                aria-current={on ? "page" : undefined}
                className={cn(
                  "flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition-colors",
                  on ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                )}
              >
                <GroupIcon className="h-4 w-4 shrink-0" />
                <span className="flex-1 whitespace-nowrap">{g.title}</span>
                <span
                  className={cn(
                    "rounded-full px-1.5 text-[11px] tabular-nums",
                    done === services.length ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : done ? "bg-amber-500/15 text-amber-700 dark:text-amber-300" : "bg-muted text-muted-foreground",
                  )}
                >
                  {done}/{services.length}
                </span>
              </button>
            );
          })}
        </nav>

        <div className="min-w-0 space-y-4">
          <div className="space-y-1">
            <h2 className="flex items-center gap-2 text-lg font-semibold"><Icon className="h-5 w-5" />{group.title}</h2>
            <p className="text-sm text-muted-foreground">{group.description}</p>
          </div>
          {group.ids.map((id) => {
            const service = serviceById(id);
            if (!service) return null;
            return (
              <div key={id} className="space-y-3">
                <ServiceCard
                  service={service}
                  keys={state.keys}
                  readOnly={readOnly}
                  canSave={canSave}
                  encryptionEnv={state.encryptionEnv}
                  testable={state.testable.includes(service.id)}
                  onChanged={onChanged}
                />
                {service.oauth && <ConnectionPanel provider={service.oauth} service={service} state={state} readOnly={readOnly} onChanged={onChanged} />}
                {service.id === "google_oauth" && <CalendarSyncStatus />}
              </div>
            );
          })}
          <p className="max-w-3xl pt-2 text-xs text-muted-foreground">
            Keys are encrypted before they&apos;re stored and never shown again; only owners and admins can change them, and every change is in the audit log.
            A value saved here is used instead of the Coolify variable with the same name, within a minute and without a redeploy. Clear it to go back to Coolify.
          </p>
        </div>
      </div>
    </div>
  );
}
