"use client";

import { useId } from "react";

import { cn } from "@/lib/utils";

import { zoneSizeText, type PrintZone, type ZoneView } from "./options";

// A drawn tee (front or back) with the chosen print zones on it, at their true
// position and relative size. Coordinates are tee-photo px (1200 × 1373,
// lib/products/apparel-photos.ts APPAREL_PHOTO_FRAMES.tee), so the same zones
// line up on the product photo in the gallery.
//
// The outline is TEE_SILHOUETTE from public/designer.html (traced from our tee
// photos): the right half, top to bottom; the left half mirrors it.

type Pt = [number, number];
const CX = 598;
const SILHOUETTE: Record<"shoulder" | "short" | "long" | "body", Pt[]> = {
  shoulder: [[850, 80], [940, 118], [1022, 160]],
  short: [[1040, 190], [1068, 240], [1098, 320], [1127, 400], [1156, 480], [1180, 528], [1150, 546], [1083, 562], [1033, 582], [975, 604], [935, 598]],
  long: [[1062, 240], [1112, 420], [1160, 700], [1200, 960], [1228, 1150], [1190, 1185], [1112, 1178], [1075, 960], [1025, 780], [975, 640], [935, 600]],
  body: [[922, 640], [917, 740], [924, 900], [935, 1120], [946, 1290]],
};
const mirror = ([x, y]: Pt): Pt => [2 * CX - x, y];
const pt = ([x, y]: Pt) => `${x} ${y}`;

function teePath(view: ZoneView, long: boolean): string {
  const right = [...SILHOUETTE.shoulder, ...(long ? SILHOUETTE.long : SILHOUETTE.short), ...SILHOUETTE.body];
  return [
    `M ${pt(mirror([758, 46]))}`,
    `Q ${CX} ${view === "front" ? 345 : 95} 758 46`,
    ...right.map((p) => `L ${pt(p)}`),
    "Q 950 1332 890 1338",
    `Q ${CX} 1356 ${pt(mirror([890, 1338]))}`,
    `Q ${pt(mirror([950, 1332]))} ${pt(mirror([946, 1290]))}`,
    ...right.slice().reverse().slice(1).map((p) => `L ${pt(mirror(p))}`),
    "Z",
  ].join(" ");
}

const isLightHex = (hex: string) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return true;
  const n = parseInt(m[1], 16);
  return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 160;
};

/** Selected zones: blue dashes; the zone being previewed (hover / focus): amber. */
export const ZONE_BLUE = "#2563eb";
export const ZONE_AMBER = "#d97706";

export type NumberedZone = PrintZone & { n?: number };

/**
 * One view of the shirt with its zones. `mini` draws a small glyph for an
 * option card (no numbers, bolder lines).
 */
export function TeeZoneMap({ view, zones, preview, color, long = false, mini = false, className, label, photo }: {
  view: ZoneView;
  zones: NumberedZone[];
  preview?: PrintZone | null;
  color?: string | null;
  long?: boolean;
  mini?: boolean;
  className?: string;
  /** Accessible name; defaults to the view and its zones. */
  label?: string;
  /** A photo of this view in the tee photo frame (APPAREL_PHOTO_FRAMES: Long Sleeve Tee photos are 1442 px tall), drawn instead of the outline. */
  photo?: string | null;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const fill = color || "#ffffff";
  const light = isLightHex(fill);
  const edge = light ? "#a1a1aa" : "#52525b";
  const seam = light ? "rgba(0,0,0,.16)" : "rgba(255,255,255,.22)";
  const path = teePath(view, long);
  const sw = mini ? 40 : 9;
  const shown = zones.filter((z) => z.view === view);
  const pv = preview && preview.view === view ? preview : null;
  const name = label ?? `${view === "front" ? "Front" : "Back"} of the shirt${shown.length ? `: ${shown.map((z) => `${z.label} (${zoneSizeText(z.size).toLowerCase()})`).join(", ")}` : ", no print"}`;

  const rect = (z: PrintZone, tone: string, key: string, n?: number) => {
    const { x, y, w, h } = z.rect;
    const badge = !mini && n !== undefined;
    const r = 36;
    return (
      <g key={key}>
        <g clipPath={z.full ? `url(#${uid}-clip)` : undefined}>
          <rect x={x} y={y} width={w} height={h} fill={z.full ? `url(#${uid}-hatch-${tone === ZONE_AMBER ? "a" : "b"})` : tone} fillOpacity={z.full ? 1 : 0.16} />
          {/* A light halo under the dashes keeps the zone visible on dark shirts. */}
          <rect x={x} y={y} width={w} height={h} fill="none" stroke="#fff" strokeOpacity={0.85} strokeWidth={sw + (mini ? 16 : 6)} />
          <rect x={x} y={y} width={w} height={h} fill="none" stroke={tone} strokeWidth={sw} strokeDasharray={tone === ZONE_AMBER ? undefined : mini ? "90 50" : "26 16"} />
        </g>
        {badge && (
          <g>
            <circle cx={Math.max(x + 8, 40)} cy={Math.max(y + 8, 40)} r={r} fill={tone} stroke="#fff" strokeWidth={6} />
            <text x={Math.max(x + 8, 40)} y={Math.max(y + 8, 40)} textAnchor="middle" dominantBaseline="central" fill="#fff" fontSize={42} fontWeight={700} fontFamily="ui-sans-serif, system-ui, sans-serif">{n}</text>
          </g>
        )}
      </g>
    );
  };

  return (
    <svg viewBox={`-40 0 1280 ${photo && long ? 1442 : 1373}`} role="img" aria-label={name} className={cn("h-full w-full", className)}>
      <defs>
        <clipPath id={`${uid}-clip`}><path d={path} /></clipPath>
        {(["b", "a"] as const).map((k) => (
          <pattern key={k} id={`${uid}-hatch-${k}`} width={48} height={48} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width={48} height={48} fill={k === "a" ? ZONE_AMBER : ZONE_BLUE} fillOpacity={0.1} />
            <rect width={16} height={48} fill={k === "a" ? ZONE_AMBER : ZONE_BLUE} fillOpacity={0.28} />
          </pattern>
        ))}
      </defs>
      {photo ? (
        <image href={photo} x={0} y={0} width={1200} height={long ? 1442 : 1373} preserveAspectRatio="none" />
      ) : (
        <path d={path} fill={fill} stroke={edge} strokeWidth={mini ? 18 : 5} strokeLinejoin="round" />
      )}
      {view === "front" && !photo && (
        // The inside back of the collar, seen through the neck opening.
        <path d={`M 438 46 Q ${CX} 95 758 46 Q ${CX} 345 438 46 Z`} fill={light ? "rgba(0,0,0,.09)" : "rgba(0,0,0,.35)"} stroke={edge} strokeWidth={mini ? 10 : 3} />
      )}
      {!mini && !photo && (
        <g fill="none" stroke={seam} strokeWidth={4}>
          <path d={`M 425 ${view === "front" ? 52 : 56} Q ${CX} ${view === "front" ? 390 : 128} 771 ${view === "front" ? 52 : 56}`} />
          <path d="M 1022 160 Q 965 380 935 600" />
          <path d={`M ${pt(mirror([1022, 160]))} Q ${pt(mirror([965, 380]))} ${pt(mirror([935, 600]))}`} />
          <path d={`M 250 1296 Q ${CX} 1314 946 1296`} />
        </g>
      )}
      {shown.map((z) => rect(z, ZONE_BLUE, z.key, z.n))}
      {pv && rect(pv, ZONE_AMBER, `preview-${pv.key}`)}
    </svg>
  );
}

/** Front and back side by side, with a caption under each. */
export function TeeZoneViews({ zones, preview, color, long, className, size = "md" }: {
  zones: NumberedZone[];
  preview?: PrintZone | null;
  color?: string | null;
  long?: boolean;
  className?: string;
  size?: "sm" | "md" | "lg";
}) {
  const h = size === "sm" ? "h-28 sm:h-36 lg:h-52" : size === "lg" ? "h-72 sm:h-96" : "h-44 sm:h-56";
  return (
    <div className={cn("grid grid-cols-2 gap-3", className)}>
      {(["front", "back"] as const).map((view) => (
        <figure key={view} className="min-w-0">
          <div className={cn("mx-auto", h)}><TeeZoneMap view={view} zones={zones} preview={preview} color={color} long={long} /></div>
          <figcaption className="mt-1 text-center text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{view === "front" ? "Front" : "Back"}</figcaption>
        </figure>
      ))}
    </div>
  );
}

/** The numbered list under the map: "1 Left chest · up to 4″ × 4″". */
export function ZoneLegend({ zones, className }: { zones: NumberedZone[]; className?: string }) {
  if (!zones.length) return <p className={cn("text-xs text-muted-foreground", className)}>No print locations chosen yet.</p>;
  return (
    <ol className={cn("flex flex-wrap gap-x-4 gap-y-1.5 text-xs", className)} aria-label="Chosen print locations">
      {zones.map((z) => (
        <li key={z.key} className="flex items-center gap-1.5">
          <span className="grid h-4 w-4 shrink-0 place-items-center rounded-full text-[10px] font-bold text-white" style={{ background: ZONE_BLUE }} aria-hidden>{z.n}</span>
          <span className="font-medium">{z.label}</span>
          <span className="text-muted-foreground">{zoneSizeText(z.size).toLowerCase()}</span>
        </li>
      ))}
    </ol>
  );
}
