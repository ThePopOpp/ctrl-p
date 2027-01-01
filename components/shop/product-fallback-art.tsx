// The card art for a product that has no photo yet: a lime "key" (the P key in
// the Ctrl+P logo) with the category's line icon, on a quiet dot grid. Replaces
// the grey "Photo coming soon" placeholder in the shop listing.

import {
  BrickWall,
  Car,
  Flag,
  Footprints,
  Frame,
  House,
  IdCard,
  Layers,
  Lightbulb,
  Magnet,
  Package,
  PanelsTopLeft,
  PenLine,
  Presentation,
  Printer,
  RectangleHorizontal,
  Shirt,
  Signpost,
  Store,
  Table2,
  Tent,
  TriangleAlert,
  Wrench,
  type LucideIcon,
} from "lucide-react";

import { categoryLabel } from "@/components/shop/shop-categories";
import { cn } from "@/lib/utils";

const ICONS: Record<string, LucideIcon> = {
  signage: Signpost,
  "rigid-signs": Signpost,
  "yard-signs": Signpost,
  "a-frames": Signpost,
  "real-estate": House,
  magnets: Magnet,
  "dry-erase": PenLine,
  "reflective-signs": TriangleAlert,
  "channel-letters": Lightbulb,
  banners: RectangleHorizontal,
  displays: Presentation,
  "banner-stands": Presentation,
  "trade-show-booths": Store,
  tents: Tent,
  "table-covers": Table2,
  flags: Flag,
  "window-graphics": PanelsTopLeft,
  "wall-graphics": BrickWall,
  "floor-graphics": Footprints,
  "vehicle-graphics": Car,
  "wall-art": Frame,
  canvas: Frame,
  posters: Frame,
  "custom-art": Frame,
  print: IdCard,
  "custom-merch": Shirt,
  transfers: Layers,
  hardware: Wrench,
  supplies: Package,
};

export function categoryIcon(category: string | null | undefined): LucideIcon {
  return (category && ICONS[category]) || Printer;
}

type Props = {
  category: string | null | undefined;
  /** "card": grid/list tile; "thumb": small list/table thumbnail. */
  size?: "card" | "thumb";
  className?: string;
};

export function ProductFallbackArt({ category, size = "card", className }: Props) {
  const Icon = categoryIcon(category);
  const thumb = size === "thumb";
  return (
    <div
      className={cn(
        "relative flex h-full w-full items-center justify-center overflow-hidden bg-zinc-50 dark:bg-zinc-900",
        className,
      )}
      role="img"
      aria-label={`${categoryLabel(category)} — photo coming soon`}
    >
      <div
        aria-hidden
        className={cn(
          "absolute inset-0 [background-image:radial-gradient(#d4d4d8_1px,transparent_1px)] dark:[background-image:radial-gradient(#3f3f46_1px,transparent_1px)]",
          thumb ? "[background-size:8px_8px]" : "[background-size:16px_16px]",
        )}
      />
      {!thumb && (
        <div
          aria-hidden
          className="absolute -bottom-10 -right-10 h-40 w-40 rounded-full bg-[#aeff00]/15 blur-2xl dark:bg-[#aeff00]/10"
        />
      )}
      <div
        aria-hidden
        className={cn(
          "relative grid place-items-center border-2 border-zinc-900 bg-[#aeff00] text-zinc-900 transition-transform duration-300",
          thumb
            ? "h-8 w-8 rounded-md shadow-[2px_2px_0_#18181b]"
            : "h-16 w-16 rounded-xl shadow-[3px_3px_0_#18181b] group-hover:-translate-y-0.5 dark:shadow-[3px_3px_0_#000]",
        )}
      >
        <Icon className={thumb ? "h-4 w-4" : "h-8 w-8"} strokeWidth={1.75} />
      </div>
    </div>
  );
}
