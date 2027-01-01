"use client";

import { ExternalLink, MapPin, Navigation, Phone } from "lucide-react";

import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { officeAddress, officeLinks, type Office } from "@/lib/contact/forms";

// A drawn street map for each shop: no map tiles or API key, just a small
// SVG in the site's palette. Clicking opens the live map in a side drawer.

const INK = "#18181b";
const LAND = "#f6f5f1";
const STREET = "#e6e3db";
const ROAD = "#dcc59a";
const PARK = "#dfe8d6";

function Streets() {
  const xs = [18, 52, 86, 120, 154, 188];
  const ys = [14, 40, 84, 104];
  return (
    <g stroke={STREET} strokeWidth="5">
      {xs.map((x) => <line key={`x${x}`} x1={x} y1="0" x2={x} y2="120" />)}
      {ys.map((y) => <line key={`y${y}`} x1="0" y1={y} x2="210" y2={y} />)}
    </g>
  );
}

function Pin({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <ellipse cx="0" cy="1" rx="5" ry="1.6" fill="#0002" />
      <path d="M0 0c-4-5.5-7-9-7-13a7 7 0 0 1 14 0c0 4-3 7.5-7 13z" fill={INK} />
      <circle cx="0" cy="-13" r="3" fill="#bef264" />
    </g>
  );
}

export function OfficeMapArt({ office, className }: { office: Office; className?: string }) {
  const chandler = office.id === "chandler";
  return (
    <svg viewBox="0 0 206 110" className={className} role="img" aria-label={`Map of the ${office.area} shop`} preserveAspectRatio="xMidYMid slice">
      <rect width="206" height="110" fill={LAND} />
      <Streets />
      {chandler ? (
        <>
          <rect x="124" y="70" width="26" height="12" rx="1" fill={PARK} />
          <line x1="0" y1="62" x2="206" y2="62" stroke={ROAD} strokeWidth="8" />
          <text x="5" y="58" fontSize="5" fontWeight="700" letterSpacing=".4" fill="#8a8273">{office.road}</text>
          <Pin x={96} y={60} />
        </>
      ) : (
        <>
          <rect x="22" y="18" width="26" height="18" rx="1" fill={PARK} />
          <path d="M132 0 C 122 40, 96 70, 84 120" fill="none" stroke={ROAD} strokeWidth="7" />
          <line x1="0" y1="62" x2="206" y2="62" stroke={ROAD} strokeWidth="6" />
          <text x="150" y="58" fontSize="5" fontWeight="700" letterSpacing=".4" fill="#8a8273">{office.road}</text>
          <Pin x={118} y={60} />
        </>
      )}
    </svg>
  );
}

export function OfficeCard({ office, onOpen }: { office: Office; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group block w-full overflow-hidden rounded-xl border border-zinc-200 bg-white text-left transition-colors hover:border-zinc-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-600"
      aria-label={`${office.name}: ${officeAddress(office)}. View map`}
    >
      <OfficeMapArt office={office} className="block h-[74px] w-full transition-transform duration-300 group-hover:scale-[1.04]" />
      <span className="block px-3 py-2">
        <span className="block text-[13px] font-semibold text-zinc-900 dark:text-zinc-100">{office.area}</span>
        <span className="block truncate text-[11.5px] text-zinc-500">
          {office.road.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())} · <span className="underline-offset-2 group-hover:underline">View map</span>
        </span>
      </span>
    </button>
  );
}

export function OfficeDrawer({
  office,
  phone,
  phoneHref,
  hours,
  onClose,
}: {
  office: Office | null;
  phone: string;
  phoneHref: string;
  hours: string[];
  onClose: () => void;
}) {
  const links = office ? officeLinks(office) : null;
  return (
    <Sheet open={Boolean(office)} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="flex w-full flex-col gap-0 border-zinc-200 bg-white p-0 text-zinc-900 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100 sm:max-w-[560px]">
        {office && links && (
          <>
            <SheetHeader className="space-y-1 border-b border-zinc-200 px-5 pb-4 pt-5 pr-12 dark:border-zinc-800">
              <SheetTitle className="text-[22px] font-bold tracking-tight text-zinc-900 dark:text-zinc-50">{office.name}</SheetTitle>
              <SheetDescription className="text-[13.5px] text-zinc-500">
                Ctrl+P · {officeAddress(office)}
              </SheetDescription>
            </SheetHeader>
            <div className="relative min-h-[280px] flex-1 bg-zinc-100 dark:bg-zinc-900">
              <iframe
                key={office.id}
                title={`Map of ${office.name}`}
                src={links.embed}
                className="absolute inset-0 h-full w-full border-0"
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
                allowFullScreen
              />
            </div>
            <div className="space-y-3 border-t border-zinc-200 px-5 py-4 dark:border-zinc-800">
              <div className="flex flex-wrap gap-x-6 gap-y-1 text-[13px] text-zinc-600 dark:text-zinc-400">
                <span className="inline-flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5" />{office.street}</span>
                {phone && (
                  <a href={phoneHref} className="inline-flex items-center gap-1.5 hover:text-zinc-900 dark:hover:text-zinc-100"><Phone className="h-3.5 w-3.5" />{phone}</a>
                )}
                {hours[0] && <span>{hours.join(" · ")}</span>}
              </div>
              <a
                href={links.directions}
                target="_blank"
                rel="noreferrer"
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-zinc-900 px-4 py-3 text-[14.5px] font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
              >
                <Navigation className="h-4 w-4" />
                Get directions
              </a>
              <div className="grid grid-cols-2 gap-2">
                <a href={links.google} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-2.5 text-[13.5px] font-medium hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900">
                  Open in Google Maps <ExternalLink className="h-3.5 w-3.5" />
                </a>
                <a href={links.apple} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-2.5 text-[13.5px] font-medium hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900">
                  Apple Maps <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
