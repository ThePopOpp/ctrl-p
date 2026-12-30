"use client";

// ProductPlacementsPanel: where a product appears on the storefront. Every
// slot it could go into, grouped by surface, with a toggle each; a placed slot
// opens the display mode, overrides and schedule. Adapted from the retired
// Product Cards "Placements" tab, but backed by card_placements.product_id.
//
// Slots the product can't enter stay visible with the reason. Per-context
// slots (per category / per product page / per landing page) take a context
// id, entered inline.

import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, Lock, Plus } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PlacementEditor, ScheduleBadge, type PlacementDraft } from "@/components/placements/placement-editor";
import { SlotFillIndicator } from "@/components/placements/slot-fill-indicator";
import { apiRequest, errorMessage } from "@/lib/pipeline/client";
import type { placementSchedule } from "@/lib/products/shape";
import type { DisplayMode, PlacementRow, PublicCard, SlotRow } from "@/lib/products/types";
import { cn } from "@/lib/utils";

type Placement = Omit<PlacementRow, "card_id"> & { card_id: string | null; product_id: string | null; schedule: ReturnType<typeof placementSchedule> };

type SlotState = {
  slot: SlotRow;
  filled: number;
  full: boolean;
  unavailableReason: string | null;
  allowedDisplayModes: DisplayMode[];
  placements: Placement[];
};

type Payload = {
  product: { id: string; name: string; slug: string | null; status: string | null; active: boolean };
  card: PublicCard | null;
  slots: SlotState[];
  activeCount: number;
  migrationPending: boolean;
};

const SURFACES = [
  ["storefront", "Storefront"],
  ["landing", "Landing pages"],
  ["dashboard", "Dashboards"],
] as const;

const CONTEXT_HINT: Record<string, string> = {
  category: "Category id",
  card: "Product id of the page it shows on",
  page: "Page key, e.g. spring-sale",
};

export function ProductPlacementsPanel({ productId, className }: { productId: string; className?: string }) {
  const [data, setData] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [draft, setDraft] = useState<PlacementDraft | null>(null);
  const [contextInput, setContextInput] = useState<Record<string, string>>({});

  const base = `/api/admin/products/${encodeURIComponent(productId)}/placements`;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await apiRequest<Payload>(base));
      setError(null);
    } catch (e) {
      setError(errorMessage(e, "Couldn't load placements."));
    } finally {
      setLoading(false);
    }
  }, [base]);

  useEffect(() => {
    void load();
  }, [load]);

  // The editor's image/variant pickers point at card tables; a product preview
  // keeps its featured image and price but offers no per-placement override.
  const editorCard = useMemo<PublicCard | null>(() => (data?.card ? { ...data.card, images: [], variants: [] } : null), [data?.card]);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await load();
    } catch (e) {
      setError(errorMessage(e, "Couldn't update that placement."));
    } finally {
      setBusy(false);
    }
  };

  const add = (row: SlotState, contextId: string | null) =>
    run(async () => {
      const res = await apiRequest<{ placement: Placement }>(base, { method: "POST", body: { slot_key: row.slot.key, display_mode: row.allowedDisplayModes[0], context_id: contextId } });
      setExpanded(res.placement.id);
      setDraft(toDraft(res.placement));
      setContextInput((cur) => ({ ...cur, [row.slot.id]: "" }));
    });

  const remove = (placement: Placement) =>
    run(async () => {
      await apiRequest(`/api/admin/product-placements/${placement.id}`, { method: "DELETE" });
      if (expanded === placement.id) {
        setExpanded(null);
        setDraft(null);
      }
    });

  const save = (placementId: string) =>
    run(async () => {
      if (!draft) return;
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { image_override_id, variant_id, ...body } = draft;
      await apiRequest(`/api/admin/product-placements/${placementId}`, { method: "PATCH", body });
    });

  if (loading && !data) {
    return (
      <p className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading slots…
      </p>
    );
  }

  if (!data) return error ? <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p> : null;

  return (
    <div className={cn("space-y-5", className)}>
      <p className="text-sm text-muted-foreground">
        {data.migrationPending
          ? "Product placements need the 20261230000003_placements_products migration before they can be saved."
          : data.activeCount === 0
            ? "This product isn't featured anywhere. Being live in the shop doesn't place it; add it to a slot below."
            : `Featured in ${data.activeCount} place${data.activeCount === 1 ? "" : "s"}.`}
        {!data.product.active && !data.migrationPending ? " Public slots unlock once the product is active." : ""}
      </p>

      {error && <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}

      {SURFACES.map(([surface, label]) => {
        const group = data.slots.filter((row) => row.slot.surface === surface);
        if (!group.length) return null;
        return (
          <section key={surface} className="space-y-2">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</h4>
            <div className="divide-y rounded-lg border">
              {group.map((row) => (
                <SlotLine
                  key={row.slot.id}
                  row={row}
                  busy={busy}
                  openId={expanded}
                  contextValue={contextInput[row.slot.id] ?? ""}
                  onContextChange={(v) => setContextInput((cur) => ({ ...cur, [row.slot.id]: v }))}
                  onAdd={(ctx) => add(row, ctx)}
                  onRemove={remove}
                  onToggleOpen={(placement) => {
                    const opening = expanded !== placement.id;
                    setExpanded(opening ? placement.id : null);
                    setDraft(opening ? toDraft(placement) : null);
                  }}
                  editor={(placement) =>
                    editorCard && draft ? (
                      <PlacementEditor slot={row.slot} card={editorCard} value={draft} onChange={setDraft} onSave={() => save(placement.id)} onRemove={() => remove(placement)} saving={busy} />
                    ) : null
                  }
                />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function SlotLine({
  row,
  busy,
  openId,
  contextValue,
  onContextChange,
  onAdd,
  onRemove,
  onToggleOpen,
  editor,
}: {
  row: SlotState;
  busy: boolean;
  openId: string | null;
  contextValue: string;
  onContextChange: (v: string) => void;
  onAdd: (contextId: string | null) => void;
  onRemove: (p: Placement) => void;
  onToggleOpen: (p: Placement) => void;
  editor: (p: Placement) => React.ReactNode;
}) {
  const contextual = Boolean(row.slot.context_type);
  const placement = row.placements[0] ?? null;
  const locked = Boolean(row.unavailableReason) || (row.full && !placement);
  const openPlacement = row.placements.find((p) => p.id === openId) ?? null;

  return (
    <div className={cn(locked && "bg-muted/30")}>
      <div className="flex items-center gap-3 px-4 py-3">
        {!contextual && (
          <input
            type="checkbox"
            checked={Boolean(placement)}
            disabled={busy || (locked && !placement)}
            onChange={() => (placement ? onRemove(placement) : onAdd(null))}
            className="h-4 w-4 rounded border-input"
            aria-label={`Place in ${row.slot.label}`}
          />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium">{row.slot.label}</span>
            {contextual && <Badge variant="secondary" className="font-normal">per {row.slot.context_type === "card" ? "product page" : row.slot.context_type}</Badge>}
            {placement && <ScheduleBadge state={placement.schedule} />}
          </div>
          {row.slot.description && <p className="truncate text-xs text-muted-foreground">{row.slot.description}</p>}
          {row.unavailableReason && (
            <p className="mt-1 flex items-center gap-1 text-xs text-amber-700">
              <Lock className="h-3 w-3" aria-hidden /> {row.unavailableReason}
            </p>
          )}
          {row.full && !placement && !row.unavailableReason && <p className="mt-1 text-xs text-amber-700">Full. Remove something from this slot before adding another.</p>}
        </div>
        <SlotFillIndicator filled={row.filled} max={row.slot.max_items} showBar={false} />
        {!contextual && placement && (
          <Button variant="ghost" size="sm" onClick={() => onToggleOpen(placement)}>
            {openPlacement ? "Close" : "Configure"}
          </Button>
        )}
      </div>

      {contextual && (
        <div className="space-y-2 px-4 pb-3">
          {row.placements.map((p) => (
            <div key={p.id} className="flex items-center gap-2 text-xs">
              <Badge variant="outline" className="font-mono">{p.context_id}</Badge>
              <ScheduleBadge state={p.schedule} />
              <Button variant="ghost" size="xs" onClick={() => onToggleOpen(p)}>
                {openId === p.id ? "Close" : "Configure"}
              </Button>
              <Button variant="ghost" size="xs" disabled={busy} onClick={() => onRemove(p)}>
                Remove
              </Button>
            </div>
          ))}
          {!row.unavailableReason && (
            <div className="flex items-center gap-2">
              <Input
                value={contextValue}
                onChange={(e) => onContextChange(e.target.value)}
                placeholder={CONTEXT_HINT[row.slot.context_type ?? ""] ?? "Context id"}
                className="h-8 max-w-xs text-xs"
              />
              <Button size="sm" variant="outline" disabled={busy || !contextValue.trim()} onClick={() => onAdd(contextValue.trim())}>
                <Plus className="h-3.5 w-3.5" /> Add
              </Button>
            </div>
          )}
        </div>
      )}

      {openPlacement && <div className="border-t bg-muted/20 px-4 py-4">{editor(openPlacement)}</div>}
    </div>
  );
}

function toDraft(p: Placement): PlacementDraft {
  return {
    display_mode: p.display_mode,
    title_override: p.title_override,
    subtitle_override: p.subtitle_override,
    image_override_id: null,
    variant_id: null,
    cta_label: p.cta_label,
    cta_href: p.cta_href,
    badge_text: p.badge_text,
    starts_at: p.starts_at,
    ends_at: p.ends_at,
    is_active: p.is_active,
  };
}
