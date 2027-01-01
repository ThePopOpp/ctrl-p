"use client";

import * as Dialog from "@radix-ui/react-dialog";
import Link from "next/link";
import { useEffect, useState } from "react";
import { CalendarDays, Calculator, ShoppingCart, X } from "lucide-react";

import { btn, btnAccent, Hint } from "@/components/wall-studio/editor/ui";
import type { Editor } from "@/components/wall-studio/editor/use-wall-editor";
import { useCart } from "@/lib/cart/cart-context";
import { cn } from "@/lib/utils";
import { wallCartLine } from "@/lib/wall-studio/cart";
import { isColorMatchSlug, paintedName } from "@/lib/wall-studio/color-match";
import { billedSqft, money, rawSqft } from "@/lib/wall-studio/pricing";
import { useWallStudio } from "@/lib/wall-studio/store";

/** Live totals under the tool panel: sq ft, materials, install estimate and the buy buttons. */
export function SummaryFooter({ ed, onCart }: { ed: Editor; onCart: () => void }) {
  const { setInstallOpen, setBookingOpen } = useWallStudio();
  const q = ed.quote;
  const priced = q.walls.filter((w) => w.product);
  const custom = ed.doc.walls.some((w) => w.designId?.startsWith("ai:"));
  return (
    <div data-tour="cart" className="border-t border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900">
      <dl className="mb-2.5 grid grid-cols-3 gap-2 text-center">
        <div>
          <dt className="text-[10.5px] font-medium uppercase tracking-wide text-zinc-500">Area</dt>
          <dd className="text-[14px] font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">{q.sqft} ft²</dd>
        </div>
        <div>
          <dt className="text-[10.5px] font-medium uppercase tracking-wide text-zinc-500">Materials</dt>
          <dd className="text-[14px] font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">{money(q.materials)}</dd>
        </div>
        <div>
          <dt className="text-[10.5px] font-medium uppercase tracking-wide text-zinc-500">Install est.</dt>
          <dd className="text-[14px] font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">{priced.length ? money(q.install) : "–"}</dd>
        </div>
      </dl>
      {custom && <Hint className="mb-2 text-center">AI patterns aren&apos;t priced here; ask us for a quote.</Hint>}
      <button type="button" className={cn(btnAccent, "w-full py-2.5 text-[13.5px]")} style={{ backgroundColor: "var(--ws-accent)" }} onClick={onCart} disabled={!priced.length}>
        <ShoppingCart className="h-4 w-4" aria-hidden />
        Add to cart{priced.length > 1 ? ` (${priced.length} walls)` : ""}
      </button>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button type="button" className={btn} onClick={() => setInstallOpen(true)}>
          <Calculator className="h-4 w-4" aria-hidden />
          Install quote
        </button>
        <button type="button" className={btn} onClick={() => setBookingOpen(true)}>
          <CalendarDays className="h-4 w-4" aria-hidden />
          Book install
        </button>
      </div>
    </div>
  );
}

type Row = { wallId: string; on: boolean; w: number; h: number };

/** Choose which walls go in the cart, at what size. One cart line per wall. */
/** `accent` is passed in because the sheet renders in a portal, outside the element that sets --ws-accent. */
export function CartSheet({ ed, open, onOpenChange, accent }: { ed: Editor; open: boolean; onOpenChange: (v: boolean) => void; accent: string }) {
  const { addItem } = useCart();
  const [rows, setRows] = useState<Row[]>([]);
  const [added, setAdded] = useState(0);
  const priced = ed.quote.walls.filter((w) => w.product);
  const paintOf = (wallId: string) => ed.doc.walls.find((x) => x.id === wallId)?.paint ?? null;

  // Fresh rows (measured sizes) each time the sheet opens.
  useEffect(() => {
    if (!open) return;
    setAdded(0);
    setRows(ed.quote.walls.filter((w) => w.product).map((w) => ({ wallId: w.wallId, on: true, w: w.w, h: w.h })));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on open
  }, [open]);

  const update = (id: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.wallId === id ? { ...r, ...patch } : r)));
  const chosen = rows.filter((r) => r.on && r.w > 0 && r.h > 0);
  const total = chosen.reduce((s, r) => {
    const p = priced.find((q) => q.wallId === r.wallId)?.product;
    return p ? s + billedSqft(r.w, r.h, ed.rules) * p.price_per_sqft : s;
  }, 0);

  function addAll() {
    let n = 0;
    for (const r of chosen) {
      const p = priced.find((q) => q.wallId === r.wallId)?.product;
      if (!p) continue;
      addItem(wallCartLine(p, r.w, r.h, ed.rules, paintOf(r.wallId)));
      n++;
    }
    setAdded(n);
    if (n) ed.notify(`Added ${n} wall${n === 1 ? "" : "s"} to your cart.`, "success");
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <Dialog.Content
          className="fixed inset-x-0 bottom-0 z-50 max-h-[88vh] overflow-y-auto rounded-t-2xl bg-white p-5 shadow-2xl outline-none dark:bg-zinc-900 sm:inset-x-auto sm:left-1/2 sm:top-1/2 sm:bottom-auto sm:w-[460px] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl"
          aria-describedby="ws-cart-desc"
          style={{ "--ws-accent": accent } as React.CSSProperties}
        >
          <div className="mb-3 flex items-start justify-between gap-3">
            <div>
              <Dialog.Title className="text-[17px] font-semibold text-zinc-900 dark:text-zinc-100">Add to cart</Dialog.Title>
              <Dialog.Description id="ws-cart-desc" className="text-[12.5px] text-zinc-500">
                Sizes come from your measurements. Check them before you order; we print a little extra for trimming.
              </Dialog.Description>
            </div>
            <Dialog.Close className="grid h-8 w-8 shrink-0 place-items-center rounded-md text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800" aria-label="Close">
              <X className="h-4 w-4" />
            </Dialog.Close>
          </div>

          {added > 0 ? (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-[13px] text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200" role="status">
              {added} wall{added === 1 ? "" : "s"} added to your cart.
              <div className="mt-3 flex flex-wrap gap-2">
                <Link href="/cart" className={cn(btnAccent, "px-4")} style={{ backgroundColor: "var(--ws-accent)" }}>
                  Go to cart
                </Link>
                <Dialog.Close className={btn}>Keep designing</Dialog.Close>
              </div>
            </div>
          ) : rows.length === 0 ? (
            <Hint>Put a catalog design on a wall first.</Hint>
          ) : (
            <>
              <ul className="flex flex-col gap-2">
                {rows.map((r) => {
                  const q = priced.find((x) => x.wallId === r.wallId)!;
                  const sq = rawSqft(r.w, r.h);
                  const price = billedSqft(r.w, r.h, ed.rules) * q.product!.price_per_sqft;
                  const paint = isColorMatchSlug(q.product!.slug) ? paintOf(r.wallId) : null;
                  return (
                    <li key={r.wallId} className={cn("rounded-lg border p-2.5", r.on ? "border-zinc-300 dark:border-zinc-600" : "border-zinc-200 opacity-60 dark:border-zinc-800")}>
                      <label className="flex items-center gap-2 text-[13px] font-semibold text-zinc-900 dark:text-zinc-100">
                        <input type="checkbox" checked={r.on} onChange={(e) => update(r.wallId, { on: e.target.checked })} style={{ accentColor: "var(--ws-accent)" }} />
                        {q.name} ·{" "}
                        {paint && <span className="h-3.5 w-3.5 shrink-0 rounded-sm border border-black/10" style={{ backgroundColor: paint }} aria-hidden />}
                        <span className="font-normal text-zinc-600 dark:text-zinc-300">{paint ? paintedName(q.product!.name, paint) : q.product!.name}</span>
                      </label>
                      <div className="mt-2 flex items-center gap-2 text-[12px] text-zinc-600 dark:text-zinc-300">
                        <SizeInput label={`${q.name} width in feet`} value={r.w} onChange={(v) => update(r.wallId, { w: v })} />
                        <span>×</span>
                        <SizeInput label={`${q.name} height in feet`} value={r.h} onChange={(v) => update(r.wallId, { h: v })} />
                        <span>ft</span>
                        <span className="ml-auto text-right tabular-nums">
                          {sq} ft²{sq < ed.rules.minSqft ? ` (min ${ed.rules.minSqft})` : ""}
                          <br />
                          <strong className="text-zinc-900 dark:text-zinc-100">{money(price)}</strong>
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
              <div className="mt-3 flex items-center justify-between text-[13px]">
                <span className="text-zinc-600 dark:text-zinc-300">Materials</span>
                <strong className="tabular-nums text-zinc-900 dark:text-zinc-100">{money(total)}</strong>
              </div>
              <Hint className="mt-1">Installation is priced separately in the Install quote.</Hint>
              <button
                type="button"
                className={cn(btnAccent, "mt-3 w-full py-2.5 text-[13.5px]")}
                style={{ backgroundColor: "var(--ws-accent)" }}
                disabled={!chosen.length}
                onClick={addAll}
              >
                <ShoppingCart className="h-4 w-4" aria-hidden />
                Add {chosen.length} wall{chosen.length === 1 ? "" : "s"} to cart
              </button>
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function SizeInput({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  return (
    <input
      type="number"
      inputMode="decimal"
      min={0.5}
      max={250}
      step={0.5}
      aria-label={label}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        const v = parseFloat(e.target.value);
        if (Number.isFinite(v) && v >= 0.5 && v <= 250) onChange(v);
      }}
      onBlur={() => setText(String(value))}
      className="w-16 rounded-md border-[1.5px] border-zinc-200 bg-white px-2 py-1 text-[13px] tabular-nums text-zinc-900 outline-none focus:border-[color:var(--ws-accent)] dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
    />
  );
}
