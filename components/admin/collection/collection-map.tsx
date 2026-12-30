"use client";

import "leaflet/dist/leaflet.css";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import L from "leaflet";
import { MapContainer, Marker, Popup, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";
import { CircleAlert, Loader2, LocateFixed, MapPinOff } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { clusterPoints, isSameSpot, resolveLocation, type CollectionMap } from "@/components/admin/collection/geo";
import { useGeocode } from "@/components/admin/collection/use-geocode";

// The map behind CollectionView's Map view (Leaflet + OpenStreetMap tiles).
// Loaded client-only through next/dynamic: Leaflet touches `window` on import.
// Rows with lat/lng go straight on the map; rows with only an address are
// looked up through /api/admin/geocode (cached in this browser and on the
// server). Nearby pins merge into a numbered cluster: click it to zoom in, or,
// when they share one spot, to list them. Clicking a pin opens the row the way
// every other view does; ticked rows get a ring.

export type CollectionMapViewProps<T> = {
  rows: T[];
  getId: (row: T) => string;
  title: (row: T) => string;
  map: CollectionMap<T>;
  isSelected: (id: string) => boolean;
  onOpen: (row: T) => void;
  /** A compact row (checkbox, title, badge) for the "not on the map" list and shared-spot popups. */
  row: (row: T) => ReactNode;
  noun: [string, string];
};

type Point<T> = { id: string; row: T; lat: number; lng: number; label: string };

const DEFAULT_CENTER: [number, number] = [33.3062, -111.8413]; // Chandler, AZ
const DEFAULT_COLOR = "hsl(var(--primary))";
const MAX_ZOOM = 19;

const escapeAttr = (value: string) => value.replace(/[&"<>]/g, (c) => ({ "&": "&amp;", '"': "&quot;", "<": "&lt;", ">": "&gt;" })[c]!);

const icons = new Map<string, L.DivIcon>();
function pinIcon(color: string, selected: boolean) {
  const key = `pin|${color}|${selected}`;
  let icon = icons.get(key);
  if (!icon) {
    const size = selected ? 22 : 18;
    const ring = selected ? "0 0 0 3px hsl(var(--background)), 0 0 0 6px hsl(var(--foreground))" : "0 1px 3px rgb(0 0 0 / 0.45)";
    icon = L.divIcon({
      className: "cp-map-pin",
      html: `<span style="display:block;width:${size}px;height:${size}px;border-radius:9999px;border:2px solid #fff;background:${escapeAttr(color)};box-shadow:${ring}"></span>`,
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
      tooltipAnchor: [size / 2, 0],
      popupAnchor: [0, -size / 2],
    });
    icons.set(key, icon);
  }
  return icon;
}

function clusterIcon(count: number, selected: boolean) {
  const key = `cluster|${count}|${selected}`;
  let icon = icons.get(key);
  if (!icon) {
    const size = count < 10 ? 30 : count < 100 ? 36 : 44;
    const ring = selected ? "0 0 0 3px hsl(var(--background)), 0 0 0 6px hsl(var(--foreground))" : "0 0 0 5px hsl(var(--primary) / 0.3), 0 1px 3px rgb(0 0 0 / 0.4)";
    icon = L.divIcon({
      className: "cp-map-cluster",
      html: `<span style="display:flex;align-items:center;justify-content:center;width:${size}px;height:${size}px;border-radius:9999px;background:hsl(var(--primary));color:hsl(var(--primary-foreground));font:600 12px/1 system-ui,sans-serif;box-shadow:${ring}">${count}</span>`,
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
      tooltipAnchor: [size / 2, 0],
      popupAnchor: [0, -size / 2],
    });
    icons.set(key, icon);
  }
  return icon;
}

export default function CollectionMapView<T>({ rows, getId, title, map: config, isSelected, onOpen, row, noun }: CollectionMapViewProps<T>) {
  const [one, many] = noun;
  const geocode = config.geocode !== false;

  const resolved = useMemo(
    () => rows.map((item) => ({ item, id: getId(item), loc: resolveLocation(config.getLocation(item)) })),
    [rows, getId, config],
  );

  const addresses = useMemo(() => {
    const seen = new Map<string, string>();
    for (const r of resolved) if (r.loc?.kind === "address" && !seen.has(r.loc.key)) seen.set(r.loc.key, r.loc.address);
    return [...seen].map(([key, address]) => ({ key, address }));
  }, [resolved]);

  const { lookup, pending, error, version } = useGeocode(addresses, geocode);

  const { points, unplaced } = useMemo(() => {
    const placed: Point<T>[] = [];
    const missing: T[] = [];
    for (const r of resolved) {
      const label = r.loc?.label || title(r.item);
      if (r.loc?.kind === "point") placed.push({ id: r.id, row: r.item, lat: r.loc.lat, lng: r.loc.lng, label });
      else if (r.loc?.kind === "address" && geocode) {
        const hit = lookup(r.loc.key);
        if (hit) placed.push({ id: r.id, row: r.item, lat: hit.lat, lng: hit.lng, label });
        else missing.push(r.item);
      } else missing.push(r.item);
    }
    return { points: placed, unplaced: missing };
    // `version` changes when geocoded answers arrive.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolved, geocode, lookup, title, version]);

  const [leaflet, setLeaflet] = useState<L.Map | null>(null);
  const rowsKey = useMemo(() => rows.map(getId).join("|"), [rows, getId]);

  return (
    <div className="space-y-3">
      {(pending > 0 || error) && (
        <p
          role="status"
          className={cn(
            "flex items-center gap-2 rounded-xl border px-3 py-2 text-sm",
            error ? "border-destructive/30 bg-destructive/5 text-destructive" : "bg-muted/40 text-muted-foreground",
          )}
        >
          {error ? <CircleAlert className="h-4 w-4 shrink-0" /> : <Loader2 className="h-4 w-4 shrink-0 animate-spin" />}
          {error ? error : `Locating ${pending} address${pending === 1 ? "" : "es"}…`}
        </p>
      )}

      <div
        role="region"
        aria-label={`Map of ${many}`}
        className={cn(
          // `isolate` keeps Leaflet's z-indexed panes under sheets, menus and the action bar.
          "relative isolate overflow-hidden rounded-2xl border bg-card",
          "[&_.leaflet-container]:h-full [&_.leaflet-container]:w-full [&_.leaflet-container]:bg-muted [&_.leaflet-container]:font-sans",
          "dark:[&_.leaflet-tile-pane]:[filter:invert(1)_hue-rotate(180deg)_brightness(0.9)_contrast(0.9)]",
          "[&_.leaflet-control-attribution]:!bg-background/80 [&_.leaflet-control-attribution]:!text-muted-foreground [&_.leaflet-control-attribution_a]:!text-muted-foreground",
          "[&_.leaflet-bar]:!border-border [&_.leaflet-bar_a]:!border-border [&_.leaflet-bar_a]:!bg-background [&_.leaflet-bar_a]:!text-foreground",
          "[&_.leaflet-popup-content-wrapper]:!bg-popover [&_.leaflet-popup-content-wrapper]:!text-popover-foreground [&_.leaflet-popup-tip]:!bg-popover",
          "[&_.leaflet-popup-content]:!m-2 [&_.leaflet-popup-content]:!text-sm",
          "[&_.leaflet-tooltip]:!border-border [&_.leaflet-tooltip]:!bg-popover [&_.leaflet-tooltip]:!text-popover-foreground [&_.leaflet-tooltip-top]:before:!border-t-popover",
        )}
        style={{ height: config.height ?? "min(70vh, 40rem)" }}
      >
        <MapContainer
          ref={setLeaflet}
          center={config.center ?? DEFAULT_CENTER}
          zoom={config.zoom ?? 10}
          maxZoom={MAX_ZOOM}
          scrollWheelZoom
          worldCopyJump
          style={{ height: "100%", width: "100%" }}
        >
          <TileLayer
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            maxZoom={MAX_ZOOM}
          />
          <FitToPoints points={points} rowsKey={rowsKey} />
          <Pins points={points} isSelected={isSelected} onOpen={onOpen} color={config.color} row={row} many={many} />
        </MapContainer>

        <div className="absolute right-2 top-2 z-[1000] flex flex-col gap-1">
          <Button
            size="icon-sm"
            variant="outline"
            className="bg-background shadow-sm"
            aria-label={`Fit all ${many}`}
            title={`Fit all ${many}`}
            disabled={!leaflet || !points.length}
            onClick={() => leaflet && fitTo(leaflet, points)}
          >
            <LocateFixed className="h-4 w-4" />
          </Button>
        </div>
        {points.length === 0 && pending === 0 && (
          <div className="pointer-events-none absolute inset-x-0 bottom-8 z-[1000] flex justify-center">
            <span className="rounded-full border bg-background/90 px-3 py-1 text-xs text-muted-foreground shadow-sm">No {many} with a location</span>
          </div>
        )}
      </div>

      <p className="text-xs text-muted-foreground">
        {points.length} of {rows.length} {rows.length === 1 ? one : many} on the map. Click a pin to open it; click a number to zoom in.
      </p>

      {unplaced.length > 0 && (
        <details className="group rounded-2xl border bg-card" open={unplaced.length <= 5}>
          <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 text-sm font-medium">
            <MapPinOff className="h-4 w-4 text-muted-foreground" />
            {unplaced.length} {unplaced.length === 1 ? one : many} {pending > 0 ? "not on the map yet" : "without a location"}
            <span className="ml-auto text-xs font-normal text-muted-foreground group-open:hidden">Show</span>
          </summary>
          <div className="max-h-80 space-y-2 overflow-y-auto border-t p-2">
            {unplaced.map((item) => (
              <div key={getId(item)}>{row(item)}</div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

function fitTo<T>(map: L.Map, points: Point<T>[], animate = true) {
  if (!points.length) return;
  if (points.length === 1) {
    map.setView([points[0].lat, points[0].lng], Math.max(map.getZoom(), 13), { animate });
    return;
  }
  map.fitBounds(L.latLngBounds(points.map((p) => [p.lat, p.lng] as [number, number])), { padding: [36, 36], maxZoom: 15, animate });
}

/**
 * Fits the map to the pins when the rows change (search, filters) and as
 * addresses are located — unless someone has panned or zoomed since, in which
 * case only a change of rows refits.
 */
function FitToPoints<T>({ points, rowsKey }: { points: Point<T>[]; rowsKey: string }) {
  const map = useMap();
  const touched = useRef(false);
  const lastRows = useRef<string | null>(null);
  const fitting = useRef(false);

  // Without animation Leaflet fires movestart synchronously inside fitBounds /
  // setView, so a move that starts while `fitting` is set is ours.
  useMapEvents({
    movestart: () => {
      if (!fitting.current) touched.current = true;
    },
  });

  const pointsKey = useMemo(() => points.map((p) => `${p.id}@${p.lat.toFixed(5)},${p.lng.toFixed(5)}`).join("|"), [points]);

  useEffect(() => {
    const rowsChanged = lastRows.current !== rowsKey;
    lastRows.current = rowsKey;
    if (rowsChanged) touched.current = false;
    if (touched.current || !points.length) return;
    fitting.current = true;
    try {
      fitTo(map, points, false);
    } finally {
      fitting.current = false;
    }
    // pointsKey stands in for points.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, rowsKey, pointsKey]);

  return null;
}

function Pins<T>({
  points,
  isSelected,
  onOpen,
  color,
  row,
  many,
}: {
  points: Point<T>[];
  isSelected: (id: string) => boolean;
  onOpen: (row: T) => void;
  color?: (row: T) => string | null | undefined;
  row: (row: T) => ReactNode;
  many: string;
}) {
  const map = useMap();
  const [zoom, setZoom] = useState(() => map.getZoom());
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) });

  const byId = useMemo(() => new Map(points.map((p) => [p.id, p])), [points]);
  const clusters = useMemo(() => clusterPoints(points.map((p) => ({ id: p.id, lat: p.lat, lng: p.lng })), zoom), [points, zoom]);
  const atMax = zoom >= Math.min(map.getMaxZoom(), MAX_ZOOM);

  return (
    <>
      {clusters.map((cluster) => {
        if (cluster.ids.length === 1) {
          const point = byId.get(cluster.ids[0])!;
          const selected = isSelected(point.id);
          return (
            <Marker
              key={`p:${point.id}`}
              position={[point.lat, point.lng]}
              icon={pinIcon(color?.(point.row) || DEFAULT_COLOR, selected)}
              title={point.label}
              zIndexOffset={selected ? 1000 : 0}
              eventHandlers={{ click: () => onOpen(point.row) }}
            >
              <Tooltip direction="top">{point.label}</Tooltip>
            </Marker>
          );
        }
        const members = cluster.ids.map((id) => byId.get(id)!).filter(Boolean);
        const anySelected = members.some((m) => isSelected(m.id));
        const listHere = atMax || isSameSpot(cluster.bounds);
        return (
          <Marker
            key={`c:${cluster.key}:${cluster.ids.length}`}
            position={[cluster.lat, cluster.lng]}
            icon={clusterIcon(cluster.ids.length, anySelected)}
            title={`${cluster.ids.length} ${many}`}
            zIndexOffset={anySelected ? 1000 : 500}
            eventHandlers={{
              click: () => {
                if (!listHere) map.fitBounds(L.latLngBounds(cluster.bounds), { padding: [48, 48], maxZoom: MAX_ZOOM });
              },
            }}
          >
            {listHere ? (
              <Popup maxWidth={320} minWidth={240}>
                <div className="max-h-64 space-y-1.5 overflow-y-auto">
                  <p className="text-xs font-medium text-muted-foreground">
                    {members.length} {many} here
                  </p>
                  {members.map((m) => (
                    <div key={m.id}>{row(m.row)}</div>
                  ))}
                </div>
              </Popup>
            ) : (
              <Tooltip direction="top">
                {cluster.ids.length} {many} · click to zoom in
              </Tooltip>
            )}
          </Marker>
        );
      })}
    </>
  );
}
