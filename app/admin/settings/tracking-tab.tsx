"use client";

import { serviceById } from "@/lib/integrations/registry";

import { ServiceCard } from "./service-card";
import type { IntegrationsState } from "./settings-api";

// Settings -> Tracking tags: analytics and ad network IDs for the public site,
// stored like the other integration values (env names GA4_MEASUREMENT_ID etc.,
// so Coolify can set them too). Each ID is checked against its network's
// format before it's saved and again when read (getTrackingTags()).
export function TrackingTab({ state, readOnly, onChanged }: { state: IntegrationsState; readOnly: boolean; onChanged: () => void }) {
  const service = serviceById("tracking");
  if (!service) return null;
  return (
    <div className="max-w-4xl space-y-4">
      <div className="space-y-1">
        <h2 className="text-lg font-semibold">Tracking tags</h2>
        <p className="text-sm text-muted-foreground">
          Google Analytics, Tag Manager and ad pixels for the public website (never the admin). Leave a field empty to keep that tag off.
          The IDs are saved now; loading them on the site comes with a cookie consent banner, so visitors choose Analytics or Advertising first.
        </p>
      </div>
      <ServiceCard
        service={service}
        keys={state.keys}
        readOnly={readOnly}
        canSave={state.encryption === "ok" && state.tableReady}
        encryptionEnv={state.encryptionEnv}
        testable={false}
        onChanged={onChanged}
        hideHeader
      />
    </div>
  );
}
