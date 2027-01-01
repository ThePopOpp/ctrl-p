"use client";

// Small client islands for the server-rendered landing sections: each one is a
// button that reaches into the Wall Studio store (open the visualizer, a
// dialog, or jump the gallery to a family). Their children are server-rendered.

import { GALLERY_ID, swatchStyle } from "@/components/wall-studio/landing/families";
import { useWallStudio } from "@/lib/wall-studio/store";
import type { WsCategory } from "@/lib/wall-studio/types";

type ButtonProps = {
  className?: string;
  children: React.ReactNode;
  "aria-label"?: string;
  title?: string;
  style?: React.CSSProperties;
};

// Swatches are painted here from the store's catalog (by id) rather than by the
// server sections, so a design's tile SVG isn't sent to the browser twice.

/**
 * Opens the visualizer with a design on the wall (like the cards' Preview
 * button). With `swatchSize`, the button is painted with the design's tile.
 */
export function PreviewDesignButton({
  productId,
  swatchSize,
  style,
  ...props
}: ButtonProps & { productId: string; swatchSize?: number }) {
  const { productsById, openVisualizer } = useWallStudio();
  const p = productsById[productId];
  return (
    <button
      type="button"
      {...props}
      style={p && swatchSize ? { ...swatchStyle(p, swatchSize), ...style } : style}
      onClick={() => openVisualizer(p)}
    />
  );
}

/** A decorative tile of one design. */
export function DesignSwatch({ productId, size = 110, className }: { productId: string; size?: number; className?: string }) {
  const p = useWallStudio().productsById[productId];
  return <div aria-hidden className={className} style={p ? swatchStyle(p, size) : undefined} />;
}

/** Opens the visualizer, the installation quote sheet or the booking dialog. */
export function StudioActionButton({ action, ...props }: ButtonProps & { action: "visualize" | "install" | "booking" }) {
  const { openVisualizer, setInstallOpen, setBookingOpen } = useWallStudio();
  return (
    <button
      type="button"
      {...props}
      onClick={() => {
        if (action === "visualize") openVisualizer();
        else if (action === "install") setInstallOpen(true);
        else setBookingOpen(true);
      }}
    />
  );
}

/** Filters the gallery to one family and scrolls to it. */
export function ShowFamilyButton({ category, ...props }: ButtonProps & { category: WsCategory }) {
  const { setCat } = useWallStudio();
  return (
    <button
      type="button"
      {...props}
      onClick={() => {
        setCat(category);
        document.getElementById(GALLERY_ID)?.scrollIntoView({ behavior: "smooth", block: "start" });
      }}
    />
  );
}
