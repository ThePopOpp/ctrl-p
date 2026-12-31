// Live previews for the homepage price builder: a real blank-shirt photo with
// one of six prints on the chest, and yard-sign / banner faces with one of six
// layouts. Pure presentation: prices come from the builder.

import { colorImage, type GarmentColor } from "@/lib/products/garment-colors";
import {
  BOARD_DETAIL_TEXT,
  LAYOUT_DEFS,
  TEE_ARCS,
  TEE_STYLES,
  headlineSize,
  layoutPath,
  teeInk,
  teeLayout,
  type BoardColor,
  type Graphic,
  type Inset,
  type Layout,
} from "@/components/home-v2/builder-geometry";

export { BOARD_COLORS, GRAPHICS, LAYOUTS, isLight, teeInk, type BoardColor, type Graphic, type Layout } from "@/components/home-v2/builder-geometry";

/** The blank-shirt photo in the chosen color with the print on its chest. */
export function TeeArt({ colors, color, stock, graphic, text }: { colors: GarmentColor[]; color: GarmentColor; stock: string | null; graphic: Graphic; text: string }) {
  const { s, msg, fit, lineY, badge, arcSize, x } = teeLayout(graphic, text);
  const ink = teeInk(color);
  const arcFill = badge ? ink.accFg : ink.fg;

  return (
    <div
      role="img"
      aria-label={`${color.name} T-shirt with a ${graphic} print that says ${text || "your text"}`}
      className="relative aspect-[1200/1373] w-full [filter:drop-shadow(0_18px_18px_rgba(24,24,27,0.22))]"
    >
      {/* Every color stays mounted so switching crossfades instead of flashing. */}
      {colors.map((c) => {
        const src = colorImage(c, stock);
        return src ? (
          // eslint-disable-next-line @next/next/no-img-element -- remote garment photos
          <img key={c.name} src={src} alt="" className="absolute inset-0 h-full w-full transition-opacity duration-300" style={{ opacity: c.name === color.name ? 1 : 0 }} />
        ) : null;
      })}
      <svg viewBox="0 0 300 350" aria-hidden="true" className="absolute left-[26.7%] top-[19.2%] w-[46.6%] overflow-visible opacity-95">
        <defs>
          <path id="hv2-arc-top" d={badge ? TEE_ARCS.badge : TEE_ARCS.varsity} />
          <path id="hv2-arc-bottom" d={TEE_ARCS.badgeBottom} />
        </defs>
        <path d={s.d} fill={ink.acc} fillRule="evenodd" />
        {s.d2 && <path d={s.d2} fill={ink.fg} />}
        {s.arc && (
          <text style={{ fontFamily: s.font }} fontSize={arcSize} fill={arcFill} textAnchor="middle" letterSpacing="1">
            <textPath href="#hv2-arc-top" startOffset="50%">{msg}</textPath>
          </text>
        )}
        {badge && (
          <text fontWeight="700" fontSize="14" fill={arcFill} textAnchor="middle" letterSpacing="1.5">
            <textPath href="#hv2-arc-bottom" startOffset="50%">YOUR DETAILS HERE</textPath>
          </text>
        )}
        {fit.lines.length > 0 && (
          <g transform={s.rotate} style={{ fontFamily: s.font }} fontSize={fit.size} fill={ink.fg} textAnchor="middle">
            {fit.lines.map((l, i) => <text key={i} x={x} y={lineY(i)}>{l}</text>)}
          </g>
        )}
        {s.detailY && <text x={x} y={s.detailY} fontWeight="700" fontSize={s.detailSize ?? 15} fill={ink.fg} textAnchor="middle" letterSpacing="1">YOUR DETAILS HERE</text>}
      </svg>
    </div>
  );
}

/* ── Yard sign and banner ───────────────────────────────────────────── */

export function BoardArt({ kind, text, color, layout, widthIn, heightIn, label, previewWidth }: { kind: "sign" | "banner"; text: string; color: BoardColor; layout: Layout; widthIn: number; heightIn: number; label: string; previewWidth: string }) {
  const def = LAYOUT_DEFS[layout];
  const ratio = heightIn / widthIn;
  const inset = (i: Inset) => i.map((n) => `${n}%`).join(" ");
  const align = def.left ? "justify-start text-left" : "justify-center text-center";
  return (
    <div className="relative mx-auto transition-[width] duration-300 ease-[cubic-bezier(.2,.8,.2,1)]" style={{ width: previewWidth }}>
      <SizeLabel>{label}</SizeLabel>
      <div
        className="relative isolate overflow-hidden shadow-[0_0_0_1px_rgba(24,24,27,0.12),0_20px_34px_-18px_rgba(24,24,27,0.5)] transition-colors duration-300"
        style={{ aspectRatio: `${widthIn} / ${heightIn}`, background: color.bg, color: color.fg, containerType: "inline-size" }}
      >
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-0 h-full w-full">
          <path d={layoutPath(layout, ratio)} fill={color.acc} fillRule="evenodd" opacity={def.opacity ?? 1} />
        </svg>
        <div className={`absolute flex items-center font-extrabold leading-none tracking-[-0.03em] [overflow-wrap:anywhere] ${align}`} style={{ inset: inset(def.head), fontSize: `${headlineSize(text, def.head, ratio)}cqw` }}>{text}</div>
        <div className={`absolute flex items-center font-semibold leading-[1.1] ${align}`} style={{ inset: inset(def.detail), fontSize: def.detailSize ?? "5cqw", color: def.onAccent ? color.accFg : color.fg }}>{BOARD_DETAIL_TEXT}</div>
        {kind === "sign" && (
          <>
            {/* Coroplast flutes from the real board photos, over the print. */}
            {/* eslint-disable-next-line @next/next/no-img-element -- local texture */}
            <img src="/designer/yard-sign/white-board.jpg" alt="" className="absolute inset-0 h-full w-full mix-blend-multiply" />
            {color.name !== "White" && (
              // eslint-disable-next-line @next/next/no-img-element -- local texture
              <img src="/designer/yard-sign/black-board.jpg" alt="" className="absolute inset-0 h-full w-full opacity-70 mix-blend-screen" />
            )}
          </>
        )}
        {kind === "banner" && (
          <svg viewBox="0 0 200 100" aria-hidden="true" className="absolute inset-0 h-full w-full">
            <g fill="#ffffff" stroke="#a1a1aa" strokeWidth="1.1">
              {[[5, 5], [195, 5], [5, 95], [195, 95]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.9" />)}
            </g>
          </svg>
        )}
      </div>
      {kind === "sign" && (
        // eslint-disable-next-line @next/next/no-img-element -- local cut-out of the wire H-stake
        <img src="/designer/yard-sign/h-stake.png" alt="" className="mx-auto block" style={{ width: `${(860 / widthIn).toFixed(1)}%` }} />
      )}
    </div>
  );
}

/** "—— 24 × 18 in ——" above every preview. */
export function SizeLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-3 flex items-center gap-2.5 text-[13px] font-semibold text-zinc-700 dark:text-zinc-300">
      <span className="h-px flex-1 bg-zinc-500" />
      {children}
      <span className="h-px flex-1 bg-zinc-500" />
    </div>
  );
}

/** Picker thumbnail. Takes the selected color, so the thumbnails recolor with the product. */
export function GraphicThumb(props: { graphic: Graphic; color: GarmentColor } | { layout: Layout; color: BoardColor; ratio: number }) {
  const tee = "graphic" in props;
  const [acc, fg] = tee ? TEE_STYLES[props.graphic].thumb : [layoutPath(props.layout, props.ratio), LAYOUT_DEFS[props.layout].thumb];
  const ink = tee ? { bg: props.color.hex, ...teeInk(props.color) } : props.color;
  return (
    <svg viewBox={tee ? "0 0 165 100" : "0 0 100 100"} preserveAspectRatio="none" aria-hidden="true" className="mb-1.5 block h-[46px] w-full rounded border border-zinc-300 dark:border-zinc-700">
      <rect width="165" height="100" fill={ink.bg} />
      <path d={acc} fill={ink.acc} fillRule="evenodd" opacity={tee ? 1 : LAYOUT_DEFS[props.layout].opacity ?? 1} />
      <path d={fg} fill={ink.fg} />
    </svg>
  );
}
