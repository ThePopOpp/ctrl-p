"use client";

import { useMemo, useState } from "react";

import { BOARD_COLORS, BoardArt, GRAPHICS, GraphicThumb, LAYOUTS, SizeLabel, TeeArt, type Graphic, type Layout } from "@/components/home-v2/builder-art";
import { chip, cx, h2, keyBtn, moneyCents, sectionY, wrap } from "@/components/home-v2/ui";
import { designerLink } from "@/components/shop/configurator/options";
import { quoteProductPrice, type PriceConfig, type RetailMatrix } from "@/lib/pricing/product-price";
import type { V2Builder } from "@/lib/home/home-v2";

type Kind = "tee" | "sign" | "banner";

const PRODUCTS: Record<Kind, { tab: string; noun: string; qtys: number[]; message: string }> = {
  tee: { tab: "T-shirt", noun: "shirt", qtys: [1, 12, 24], message: "Desert Crew" },
  sign: { tab: "Yard sign", noun: "sign", qtys: [1, 10, 50], message: "Grand Opening" },
  banner: { tab: "Vinyl banner", noun: "banner", qtys: [1, 2, 5], message: "Grand Opening" },
};

/** Board sizes, width × height in inches; preview is the width the board takes in the preview. */
const SIGN_SIZES = [
  { label: "18 × 12 in", w: 18, h: 12, preview: "62%" },
  { label: "24 × 18 in", w: 24, h: 18, preview: "80%" },
  { label: "36 × 24 in", w: 36, h: 24, preview: "100%" },
];
const BANNER_SIZES = [
  { label: "4 × 2 ft", w: 48, h: 24, preview: "62%" },
  { label: "6 × 3 ft", w: 72, h: 36, preview: "80%" },
  { label: "8 × 4 ft", w: 96, h: 48, preview: "100%" },
];

const prettyColor = (name: string) => name.replace(/([a-z])([A-Z])/g, "$1 $2");
const sizeLabel = (band: string) => band.replace(/\s*[–—-]\s*/, " to ");

/** Banners print up to a max width; try the size both ways round and keep whichever the matrix accepts. */
function quoteBoard(matrix: RetailMatrix, cfg: PriceConfig & { width: number; height: number }) {
  const first = quoteProductPrice(matrix, cfg);
  if (first.ok) return { quote: first, cfg };
  const turned = { ...cfg, width: cfg.height, height: cfg.width };
  const second = quoteProductPrice(matrix, turned);
  return second.ok ? { quote: second, cfg: turned } : { quote: first, cfg };
}

function Label({ children, htmlFor }: { children: React.ReactNode; htmlFor?: string }) {
  const cls = "mb-2 block text-sm font-semibold";
  return htmlFor ? <label htmlFor={htmlFor} className={cls}>{children}</label> : <div className={cls}>{children}</div>;
}

const graphicBtn = (selected: boolean) =>
  cx(
    "rounded-[9px] border-2 bg-white p-[5px] pb-1.5 text-[13px] font-semibold leading-tight dark:bg-zinc-900",
    selected ? "border-zinc-900 dark:border-white" : "border-zinc-300 hover:border-zinc-900 dark:border-zinc-700",
  );

function Swatch({ name, hex, selected, onPick }: { name: string; hex: string; selected: boolean; onPick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={name}
      title={name}
      onClick={onPick}
      className={cx(
        "h-11 w-11 rounded-[9px] border-2 border-zinc-900 dark:border-zinc-500",
        selected && "shadow-[0_0_0_2px_#fff,0_0_0_5px_#18181b] dark:shadow-[0_0_0_2px_#09090b,0_0_0_5px_#fff]",
      )}
      style={{ background: hex }}
    />
  );
}

/**
 * "Build it here. Watch the price move." Pick a product, type a message, and
 * the price is quoted live from the product's real retail matrix with the same
 * function checkout uses. The button opens the online designer on that setup.
 */
export function PriceBuilder({ builder }: { builder: V2Builder }) {
  const kinds = (["tee", "sign", "banner"] as Kind[]).filter((k) => builder[k]);
  const [kind, setKind] = useState<Kind>(kinds[0] ?? "tee");
  const [qty, setQty] = useState<Record<Kind, number>>({ tee: 12, sign: 10, banner: 2 });
  // One message for every product. null = nothing typed yet, so each product shows its own sample.
  const [typed, setTyped] = useState<string | null>(null);
  const [layout, setLayout] = useState<Layout>("Bar");
  const [graphic, setGraphic] = useState<Graphic>("Varsity");
  const teeColors = builder.tee?.colors.length ? builder.tee.colors : [{ name: "Black", hex: "#141414", hex2: null, styles: [], image: null, images: {} }];
  const [teeColor, setTeeColor] = useState(() => teeColors.find((c) => /black/i.test(c.name)) ?? teeColors[0]);
  const teeBands = builder.tee?.matrix.sizes.length ? builder.tee.matrix.sizes : [];
  const [band, setBand] = useState(teeBands[0] ?? "");
  const [signSize, setSignSize] = useState(1);
  const [bannerSize, setBannerSize] = useState(1);
  const [boardColor, setBoardColor] = useState(BOARD_COLORS[0]);

  const current = builder[kind];
  const result = useMemo(() => {
    if (!current) return null;
    const m = current.matrix;
    const base: PriceConfig = { qty: qty[kind], stock: m.stocks[0] ?? null, colorspec: m.colorspecs[0] ?? null };
    if (kind === "tee") {
      const cfg: PriceConfig = { ...base, size: band || null, color: teeColor.name };
      return { cfg, quote: quoteProductPrice(m, cfg) };
    }
    const s = kind === "sign" ? SIGN_SIZES[signSize] : BANNER_SIZES[bannerSize];
    return quoteBoard(m, { ...base, width: s.w, height: s.h });
  }, [current, kind, qty, band, teeColor, signSize, bannerSize]);

  if (!kinds.length || !current || !result) return null;

  const product = PRODUCTS[kind];
  const message = typed ?? product.message;
  const board = (kind === "banner" ? BANNER_SIZES : SIGN_SIZES)[kind === "banner" ? bannerSize : signSize];
  const stock = current.matrix.stocks[0];
  const designHref = designerLink(current.slug, result.cfg);
  const msgId = "v2-builder-message";

  return (
    <section id="customize" className="scroll-mt-20 bg-[#f1f3ec] dark:bg-zinc-900">
      <div className={cx(wrap, sectionY)}>
        <h2 className={h2}>Build it here. Watch the price move.</h2>
        <p className="mb-[34px] mt-4 text-lg text-zinc-700 [text-wrap:pretty] dark:text-zinc-300">
          Pick a product, type your message and get your real price. No quote form, no waiting.
        </p>

        <div className="grid overflow-hidden rounded-[18px] border-2 border-zinc-900 bg-white dark:border-zinc-600 dark:bg-zinc-950 lg:grid-cols-2">
          {/* Preview */}
          <div className="relative flex min-h-[clamp(340px,34vw,480px)] flex-col items-center justify-center px-[clamp(20px,4vw,56px)] py-[clamp(28px,3.4vw,48px)]">
            <div
              aria-hidden="true"
              className="absolute inset-0 [--grid:#d9dcd1] dark:[--grid:rgba(255,255,255,0.07)]"
              style={{
                backgroundImage: "linear-gradient(var(--grid) 1px, transparent 1px), linear-gradient(90deg, var(--grid) 1px, transparent 1px)",
                backgroundSize: "20px 20px",
                backgroundPosition: "center",
                maskImage: "radial-gradient(ellipse closest-side, #000 45%, transparent 100%)",
                WebkitMaskImage: "radial-gradient(ellipse closest-side, #000 45%, transparent 100%)",
              }}
            />
            <div className="relative w-full">
              {kind === "tee" ? (
                <div className="mx-auto w-[78%]">
                  <SizeLabel>Print up to 12 × 14 in</SizeLabel>
                  <TeeArt colors={teeColors} color={teeColor} stock={stock ?? null} graphic={graphic} text={message} />
                </div>
              ) : (
                <BoardArt kind={kind} text={message} color={boardColor} layout={layout} widthIn={board.w} heightIn={board.h} label={kind === "sign" ? board.label : `${board.w} × ${board.h} in`} previewWidth={board.preview} />
              )}
            </div>
          </div>

          {/* Controls */}
          <div className="flex min-w-0 flex-col gap-5 p-[clamp(24px,3vw,38px)]">
            <div className="flex flex-wrap gap-x-8 gap-y-5">
              <div>
                <Label>Product</Label>
                <div className="flex flex-wrap gap-2">
                  {kinds.map((k) => (
                    <button key={k} type="button" aria-pressed={k === kind} onClick={() => setKind(k)} className={chip(k === kind)}>
                      {PRODUCTS[k].tab}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <Label>Quantity</Label>
                <div className="flex gap-2">
                  {product.qtys.map((n) => (
                    <button key={n} type="button" aria-pressed={qty[kind] === n} onClick={() => setQty((q) => ({ ...q, [kind]: n }))} className={cx(chip(qty[kind] === n), "min-w-[50px]")}>
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <Label>Graphic</Label>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                {kind === "tee"
                  ? GRAPHICS.map((g) => (
                      <button key={g} type="button" aria-pressed={g === graphic} onClick={() => setGraphic(g)} className={graphicBtn(g === graphic)}>
                        <GraphicThumb graphic={g} color={teeColor} />
                        {g}
                      </button>
                    ))
                  : LAYOUTS.map((l) => (
                      <button key={l} type="button" aria-pressed={l === layout} onClick={() => setLayout(l)} className={graphicBtn(l === layout)}>
                        <GraphicThumb layout={l} color={boardColor} ratio={board.h / board.w} />
                        {l}
                      </button>
                    ))}
              </div>
            </div>
            <div>
              <Label>Color: {kind === "tee" ? prettyColor(teeColor.name) : boardColor.name}</Label>
              <div className="flex flex-wrap gap-2.5">
                {kind === "tee"
                  ? teeColors.map((c) => <Swatch key={c.name} name={prettyColor(c.name)} hex={c.hex} selected={c.name === teeColor.name} onPick={() => setTeeColor(c)} />)
                  : BOARD_COLORS.map((c) => <Swatch key={c.name} name={c.name} hex={c.bg} selected={c.name === boardColor.name} onPick={() => setBoardColor(c)} />)}
              </div>
            </div>

            <div className="flex flex-wrap gap-5">
              <div className="min-w-0 flex-[1_1_190px]">
                <Label htmlFor={msgId}>Your message</Label>
                <input
                  id={msgId}
                  type="text"
                  maxLength={26}
                  value={message}
                  onChange={(e) => setTyped(e.target.value)}
                  className="h-[46px] w-full rounded-[9px] border-2 border-zinc-300 bg-white px-3.5 text-base outline-none focus:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:focus:border-zinc-300"
                />
              </div>
              <div>
                <Label>Size</Label>
                <div className="flex flex-wrap gap-2">
                  {kind === "tee"
                    ? teeBands.map((b) => (
                        <button key={b} type="button" aria-pressed={b === band} onClick={() => setBand(b)} className={cx(chip(b === band), "px-[11px]")}>
                          {sizeLabel(b)}
                        </button>
                      ))
                    : (kind === "sign" ? SIGN_SIZES : BANNER_SIZES).map((s, i) => {
                        const selected = i === (kind === "sign" ? signSize : bannerSize);
                        return (
                          <button key={s.label} type="button" aria-pressed={selected} onClick={() => (kind === "sign" ? setSignSize(i) : setBannerSize(i))} className={cx(chip(selected), "px-[11px]")}>
                            {s.label}
                          </button>
                        );
                      })}
                </div>
              </div>
            </div>

            <div className="mt-auto flex flex-wrap items-center justify-between gap-[18px] border-t border-zinc-200 pt-5 dark:border-zinc-800">
              <div aria-live="polite">
                {result.quote.ok ? (
                  <>
                    <div className="text-[40px] font-extrabold leading-none tracking-[-0.03em] [font-variant-numeric:tabular-nums]">{moneyCents(result.quote.total)}</div>
                    <div className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-400">
                      {moneyCents(result.quote.unit)} each for {qty[kind]}
                      {stock ? ` · ${stock}` : ""}
                    </div>
                  </>
                ) : (
                  <div className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">{result.quote.error}</div>
                )}
              </div>
              <a href={designHref} className={keyBtn()}>Customize this {product.noun}</a>
            </div>
          </div>
        </div>

        <ol className="m-0 mt-10 grid list-none gap-x-10 gap-y-6 p-0 md:grid-cols-3">
          {[
            { n: 1, title: "Design or upload", body: "Start here, use a template or send your file." },
            { n: 2, title: "Approve your proof", body: "We review it, then print and finish it." },
            { n: 3, title: "Ship or install", body: "To your door, or on your wall by our crew." },
          ].map((s) => (
            <li key={s.n} className="flex gap-3.5">
              <span
                className={cx(
                  "grid h-[34px] w-[34px] flex-none place-items-center rounded-lg border-2 border-zinc-900 text-[15px] font-extrabold text-zinc-900",
                  s.n === 3 ? "bg-[#a8ff00]" : "bg-white",
                )}
              >
                {s.n}
              </span>
              <div>
                <strong>{s.title}</strong>
                <div className="text-[15px] text-zinc-600 dark:text-zinc-400">{s.body}</div>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
