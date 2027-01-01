"use client";

import { createContext, useContext, useMemo, useState } from "react";

import type { InstallFactors, PricingRules, WsCategory, WsProduct } from "@/lib/wall-studio/types";

type CategoryFilter = WsCategory | "all";

const DEFAULT_FACTORS: InstallFactors = {
  location: "int",
  condition: "good",
  obstacles: 2,
  miles: 8,
  removal: false,
  cleaning: true,
  access: false,
  rush: false,
};

type WallStudioContextType = {
  products: WsProduct[];
  productsById: Record<string, WsProduct>;
  rules: PricingRules;

  cat: CategoryFilter;
  setCat: (c: CategoryFilter) => void;

  selected: WsProduct | null;
  selectProduct: (p: WsProduct) => void;

  // Full-screen editor (components/wall-studio/editor). The editor keeps its own
  // scene (walls, measurements, photo); the store only opens it.
  open: boolean;
  /** Open the editor, optionally putting `p` on the current wall. */
  openVisualizer: (p?: WsProduct) => void;
  closeVisualizer: () => void;
  /** A saved look to load when the editor opens (from /studio?look=<id>). */
  pendingLookId: string | null;
  openLook: (id: string) => void;
  clearPendingLook: () => void;
  /** Bumped each time a design is chosen from the catalog for the editor. */
  designRequest: { product: WsProduct; nonce: number } | null;

  // Commerce dialogs / sheets
  sizeDialog: { product: WsProduct; dims?: { w: number; h: number } } | null;
  openSizeDialog: (product: WsProduct, dims?: { w: number; h: number }) => void;
  closeSizeDialog: () => void;
  installOpen: boolean;
  setInstallOpen: (v: boolean) => void;
  bookingOpen: boolean;
  setBookingOpen: (v: boolean) => void;

  factors: InstallFactors;
  setFactors: (f: Partial<InstallFactors>) => void;
};

const WallStudioContext = createContext<WallStudioContextType | null>(null);

export function WallStudioProvider({
  initialProducts,
  initialRules,
  children,
}: {
  initialProducts: WsProduct[];
  initialRules: PricingRules;
  children: React.ReactNode;
}) {
  const [cat, setCat] = useState<CategoryFilter>("all");
  const [selected, setSelected] = useState<WsProduct | null>(initialProducts[0] ?? null);
  const [open, setOpen] = useState(false);
  const [pendingLookId, setPendingLookId] = useState<string | null>(null);
  const [designRequest, setDesignRequest] = useState<{ product: WsProduct; nonce: number } | null>(null);
  const [sizeDialog, setSizeDialog] = useState<{ product: WsProduct; dims?: { w: number; h: number } } | null>(null);
  const [installOpen, setInstallOpen] = useState(false);
  const [bookingOpen, setBookingOpen] = useState(false);
  const [factors, setFactorsState] = useState<InstallFactors>(DEFAULT_FACTORS);

  const productsById = useMemo(
    () => Object.fromEntries(initialProducts.map((p) => [p.id, p])),
    [initialProducts],
  );

  function selectProduct(p: WsProduct) {
    setSelected(p);
  }

  function openVisualizer(p?: WsProduct) {
    if (p) {
      setSelected(p);
      setDesignRequest((prev) => ({ product: p, nonce: (prev?.nonce ?? 0) + 1 }));
    }
    setOpen(true);
  }
  function closeVisualizer() {
    setOpen(false);
  }
  function openLook(id: string) {
    setPendingLookId(id);
    setOpen(true);
  }

  function setFactors(f: Partial<InstallFactors>) {
    setFactorsState((prev) => ({ ...prev, ...f }));
  }

  const value: WallStudioContextType = {
    products: initialProducts,
    productsById,
    rules: initialRules,
    cat,
    setCat,
    selected,
    selectProduct,
    open,
    openVisualizer,
    closeVisualizer,
    pendingLookId,
    openLook,
    clearPendingLook: () => setPendingLookId(null),
    designRequest,
    sizeDialog,
    openSizeDialog: (product, dims) => setSizeDialog({ product, dims }),
    closeSizeDialog: () => setSizeDialog(null),
    installOpen,
    setInstallOpen,
    bookingOpen,
    setBookingOpen,
    factors,
    setFactors,
  };

  return <WallStudioContext.Provider value={value}>{children}</WallStudioContext.Provider>;
}

export function useWallStudio() {
  const ctx = useContext(WallStudioContext);
  if (!ctx) throw new Error("useWallStudio must be used inside <WallStudioProvider>");
  return ctx;
}
