"use client";

import { useState } from "react";
import { AlertTriangle, Loader2, RotateCcw, ShoppingCart, X } from "lucide-react";

import { CartProvider, useCart } from "@/lib/cart/cart-context";
import type { ReorderResult } from "@/lib/customer-dashboard/reorder";
import { Button } from "@/components/ui/button";
import { amount, customerFetch } from "@/components/dashboard/customer-shell";

type Props = {
  orderId: string;
  orderRef: string;
  getToken: () => Promise<string | null>;
  size?: "sm" | "default";
  variant?: "default" | "outline";
  className?: string;
  label?: string;
  /** Stretch the button (and its result popover anchor) to the container width. */
  fullWidth?: boolean;
};

/**
 * "Reorder": fetches the order's items priced at today's prices and adds them
 * to the shopper's cart (localStorage, lib/cart/cart-context.tsx), then offers
 * to go to the cart. Items that can't be re-added online are listed with why.
 */
export function ReorderButton(props: Props) {
  return (
    <CartProvider>
      <ReorderInner {...props} />
    </CartProvider>
  );
}

function ReorderInner({ orderId, orderRef, getToken, size = "sm", variant = "outline", className, label = "Reorder", fullWidth }: Props) {
  const { addItem } = useCart();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ReorderResult | null>(null);
  const [error, setError] = useState("");

  async function reorder() {
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const data = await customerFetch<ReorderResult>(getToken, `/api/dashboard/customer/orders/${orderId}/reorder`);
      for (const line of data.lines) addItem(line);
      setResult(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not reorder.");
    } finally {
      setBusy(false);
    }
  }

  const priceChanged = result && result.lines.length > 0 && Math.abs(result.total - result.originalTotal) >= 0.01;

  return (
    <div className={fullWidth ? "relative block w-full" : "relative inline-block"}>
      <Button size={size} variant={variant} className={className} onClick={reorder} disabled={busy}>
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
        {label}
      </Button>
      {(result || error) && (
        <div role="status" className="absolute left-0 z-30 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl border bg-card p-3 text-left text-sm shadow-xl">
          <button type="button" aria-label="Close" onClick={() => { setResult(null); setError(""); }} className="absolute right-2 top-2 grid h-6 w-6 place-items-center rounded text-muted-foreground hover:bg-accent">
            <X className="h-3.5 w-3.5" />
          </button>
          {error && <p className="pr-6 text-red-600 dark:text-red-300">{error}</p>}
          {result && (
            <div className="space-y-2 pr-4">
              {result.lines.length > 0 ? (
                <p className="font-medium">
                  Added {result.lines.length} item{result.lines.length === 1 ? "" : "s"} from {orderRef} to your cart · {amount(result.total)}
                </p>
              ) : (
                <p className="font-medium">Nothing from {orderRef} could be added online.</p>
              )}
              {priceChanged && (
                <p className="text-xs text-muted-foreground">
                  Prices are today&apos;s ({amount(result.total)}); you paid {amount(result.originalTotal)} for these items before.
                </p>
              )}
              {result.lines.length > 0 && (
                <p className="text-xs text-muted-foreground">Your previous artwork isn&apos;t re-attached automatically; we&apos;ll match it to the original order, or you can upload new files.</p>
              )}
              {result.skipped.length > 0 && (
                <ul className="space-y-1 rounded-lg border border-amber-500/30 bg-amber-500/5 p-2 text-xs">
                  {result.skipped.map((s) => (
                    <li key={s.item_id} className="flex gap-1.5">
                      <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-amber-600" />
                      <span>
                        <span className="font-medium">{s.name}:</span> {s.reason}
                        {s.href && <> <a className="text-primary underline" href={s.href}>Open</a></>}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {result.lines.length > 0 && (
                <Button size="sm" className="w-full" asChild>
                  <a href="/cart"><ShoppingCart className="h-3.5 w-3.5" />Go to cart</a>
                </Button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
