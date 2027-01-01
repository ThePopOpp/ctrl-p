"use client";

import { createContext, useContext, useEffect, useState } from "react";

import type { PriceConfig } from "@/lib/pricing/product-price";
import type { InstallFactors, WsCategory } from "@/lib/wall-studio/types";

/**
 * Optional payload carried by Wall Studio cart lines so the checkout API can
 * re-price them server-side. Absent on normal shop lines (fully additive).
 */
export type WallStudioLineMeta =
  /** `paint`: custom colour (#rrggbb) for a color-match design. */
  | { kind: "wall_design"; wsProductId: string; category: WsCategory; w: number; h: number; sqft: number; paint?: string }
  | { kind: "wall_install"; factors: InstallFactors };

export type CartItem = {
  product_id: string;
  name: string;
  sku: string;
  unit_price: number;
  quantity: number;
  image?: string | null;
  wallStudio?: WallStudioLineMeta;
  /**
   * Distinguishes two lines of the same product with different configurations
   * (sizes, materials, designs). Lines without one are keyed by product_id.
   */
  line_id?: string;
  /** Pricing configuration; checkout re-prices the line from this server-side. */
  config?: PriceConfig;
  /** Human-readable summary of the configuration ("24×36 in · 4mm Coroplast"). */
  summary?: string;
  /** A saved designer draft this line was made from. */
  design_draft_id?: string | null;
  /** A photorealistic mockup of the design on the product. */
  mockup_url?: string | null;
  /**
   * The quantity is part of the configuration (a run-size package or a
   * business-card pack): the cart can't step it, and adding the same line again
   * replaces it rather than doubling it into a quantity that doesn't exist.
   */
  lock_quantity?: boolean;
  /** Customer's project name / P.O. from the product page (also leads the summary). */
  project_name?: string;
  /** Artwork uploaded on the product page (app/api/shop/artwork): artwork_files rows. */
  artwork?: CartArtworkRef[];
  /** How the customer is supplying artwork. "later": they'll upload after purchase. */
  artwork_mode?: "upload" | "later" | "design" | "hire";
  /** Delivery method chosen on the product page (checkout's shipping_method values). */
  shipping_pref?: string;
  /** Designer "Full print (all-over)" on tees and bottles; priced with the proof for now. */
  print_coverage?: "standard" | "full";
};

/** An uploaded artwork file attached to a cart line. */
export type CartArtworkRef = { side: "front" | "back"; artwork_file_id: string; filename: string };

/** The key cart operations use for a line. */
export const lineKey = (item: Pick<CartItem, "line_id" | "product_id">) => item.line_id ?? item.product_id;

type CartContextType = {
  items: CartItem[];
  addItem: (item: Omit<CartItem, "quantity"> & { quantity?: number }) => void;
  /** Takes a line key (lineKey(item)); a bare product id still works for unconfigured lines. */
  removeItem: (key: string) => void;
  updateQuantity: (key: string, quantity: number) => void;
  clearCart: () => void;
  itemCount: number;
  subtotal: number;
};

const CartContext = createContext<CartContextType | null>(null);

const STORAGE_KEY = "ctrlp_cart";

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) setItems(JSON.parse(stored));
    } catch {
      // ignore parse errors
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      // ignore storage errors
    }
  }, [items, loaded]);

  function addItem(item: Omit<CartItem, "quantity"> & { quantity?: number }) {
    setItems((prev) => {
      const key = lineKey(item);
      const existing = prev.find((i) => lineKey(i) === key);
      if (existing) {
        return prev.map((i) =>
          lineKey(i) === key
            ? item.lock_quantity || i.lock_quantity
              ? { ...i, ...item, quantity: item.quantity ?? i.quantity }
              : { ...i, quantity: i.quantity + (item.quantity ?? 1) }
            : i
        );
      }
      return [...prev, { ...item, quantity: item.quantity ?? 1 }];
    });
  }

  function removeItem(key: string) {
    setItems((prev) => prev.filter((i) => lineKey(i) !== key));
  }

  function updateQuantity(key: string, quantity: number) {
    if (quantity <= 0) {
      removeItem(key);
      return;
    }
    setItems((prev) =>
      prev.map((i) => (lineKey(i) === key && !i.lock_quantity ? { ...i, quantity } : i))
    );
  }

  function clearCart() {
    setItems([]);
  }

  const itemCount = items.reduce((sum, i) => sum + i.quantity, 0);
  const subtotal = Number(
    items.reduce((sum, i) => sum + i.unit_price * i.quantity, 0).toFixed(2)
  );

  return (
    <CartContext.Provider value={{ items, addItem, removeItem, updateQuantity, clearCart, itemCount, subtotal }}>
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside <CartProvider>");
  return ctx;
}
