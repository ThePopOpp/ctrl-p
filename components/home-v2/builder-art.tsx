// Live previews for the homepage price builder: a T-shirt drawn in SVG (any
// garment color) with one of six chest graphics, and flat yard-sign / banner
// boards. Pure presentation — prices come from the builder.

import type { CSSProperties } from "react";

export const GRAPHICS = ["Varsity", "Badge", "Sunset", "Script", "Block", "Left chest"] as const;
export type Graphic = (typeof GRAPHICS)[number];

const LIME = "#a8ff00";

/** Perceived lightness, 0–1, to pick ink that reads on a garment or board. */
export function isLight(hex: string): boolean {
  const n = parseInt(hex.replace("#", ""), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.62;
}

const star = (cx: number, cy: number, r: number) => {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const a = (Math.PI / 5) * i - Math.PI / 2;
    const rr = i % 2 ? r * 0.42 : r;
    pts.push(`${(cx + rr * Math.cos(a)).toFixed(1)},${(cy + rr * Math.sin(a)).toFixed(1)}`);
  }
  return `M${pts.join("L")}Z`;
};

/** Font size that keeps `text` inside `width` (Inter ExtraBold is ~0.62em per glyph). */
const fit = (text: string, width: number, max: number) => Math.max(10, Math.min(max, width / (Math.max(text.length, 1) * 0.62)));

function ChestGraphic({ graphic, text, ink, accent }: { graphic: Graphic; text: string; ink: string; accent: string }) {
  const msg = text.trim() || "Your text";
  const upper = msg.toUpperCase();
  const font = { fontFamily: "inherit", fontWeight: 800 } as const;
  switch (graphic) {
    case "Varsity":
      return (
        <g>
          <defs>
            <path id="v2-arc" d="M118 196A96 96 0 0 1 282 196" />
          </defs>
          <text {...font} fontSize={fit(upper, 175, 26)} fill={ink} textAnchor="middle" letterSpacing="1">
            <textPath href="#v2-arc" startOffset="50%">{upper}</textPath>
          </text>
          <path d={star(200, 214, 28)} fill={accent} />
          <text x="200" y="268" {...font} fontSize="11" fill={ink} textAnchor="middle" letterSpacing="1.5">YOUR DETAILS HERE</text>
        </g>
      );
    case "Badge":
      return (
        <g>
          <circle cx="200" cy="200" r="52" fill="none" stroke={accent} strokeWidth="13" />
          <path d={star(200, 200, 26)} fill={ink} />
          <text x="200" y="286" {...font} fontSize={fit(upper, 180, 24)} fill={ink} textAnchor="middle" letterSpacing="1">{upper}</text>
        </g>
      );
    case "Sunset":
      return (
        <g>
          <path d="M150 196A50 50 0 0 1 250 196Z" fill={accent} />
          {[0, 1, 2, 3].map((i) => (
            <rect key={i} x={146 + i * 3} y={204 + i * 11} width={108 - i * 6} height={6 - i} fill={accent} />
          ))}
          <text x="200" y="276" {...font} fontSize={fit(upper, 190, 26)} fill={ink} textAnchor="middle">{upper}</text>
        </g>
      );
    case "Script":
      return (
        <g>
          <text x="200" y="214" fontFamily="'Brush Script MT', 'Segoe Script', cursive" fontStyle="italic" fontWeight="700" fontSize={fit(msg, 260, 46) * 1.1} fill={ink} textAnchor="middle">{msg}</text>
          <path d="M132 236Q200 220 268 228Q202 230 132 240Z" fill={accent} />
        </g>
      );
    case "Block": {
      const words = upper.split(/\s+/);
      const mid = Math.ceil(words.length / 2);
      const lines = words.length > 1 ? [words.slice(0, mid).join(" "), words.slice(mid).join(" ")] : [upper];
      return (
        <g>
          <rect x="128" y="150" width="144" height="7" fill={accent} />
          {lines.map((l, i) => (
            <text key={i} x="200" y={lines.length > 1 ? 202 + i * 44 : 222} {...font} fontSize={fit(l, 144, 40)} fill={ink} textAnchor="middle" letterSpacing="-0.5">{l}</text>
          ))}
          <rect x="128" y="262" width="144" height="7" fill={accent} />
        </g>
      );
    }
    case "Left chest":
      return (
        <g>
          <path d={star(246, 150, 11)} fill={accent} />
          <text x="246" y="176" {...font} fontSize={fit(upper, 64, 11)} fill={ink} textAnchor="middle">{upper}</text>
        </g>
      );
  }
}

/** A T-shirt in `color` with the chosen chest graphic. */
export function TeeArt({ color, graphic, text, label }: { color: string; graphic: Graphic; text: string; label: string }) {
  const light = isLight(color);
  const ink = light ? "#18181b" : "#ffffff";
  const accent = light ? "#5f9e00" : LIME;
  return (
    <svg viewBox="0 0 400 440" role="img" aria-label={label} className="block h-auto w-full drop-shadow-[0_18px_18px_rgba(24,24,27,0.22)]">
      <defs>
        <linearGradient id="v2-tee-shade" x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.12" />
          <stop offset="0.55" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.16" />
        </linearGradient>
      </defs>
      <path
        d="M146 22C166 40 234 40 254 22L332 54L388 128L336 166L306 140L310 418C240 430 160 430 90 418L94 140L64 166L12 128L68 54Z"
        fill={color}
        stroke={light ? "#c9c9cc" : "rgba(0,0,0,0.35)"}
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="M146 22C166 40 234 40 254 22L332 54L388 128L336 166L306 140L310 418C240 430 160 430 90 418L94 140L64 166L12 128L68 54Z" fill="url(#v2-tee-shade)" />
      <path d="M146 22C160 52 240 52 254 22" fill="none" stroke={light ? "#b8b8bc" : "rgba(0,0,0,0.4)"} strokeWidth="7" strokeLinecap="round" />
      <ChestGraphic graphic={graphic} text={text} ink={ink} accent={accent} />
    </svg>
  );
}

/** Thumbnail for the graphic picker (ink on a dark swatch, like the mockup). */
export function GraphicThumb({ graphic }: { graphic: Graphic }) {
  const shapes: Record<Graphic, { lime: string; white: string }> = {
    Varsity: { lime: star(82, 62, 20), white: "M38 58A50 50 0 0 1 126 58L114 64A38 38 0 0 0 50 64Z" },
    Badge: { lime: "M42 50a40 40 0 1 0 80 0a40 40 0 1 0 -80 0ZM57 50a25 25 0 1 0 50 0a25 25 0 1 0 -50 0Z", white: star(82, 50, 17) },
    Sunset: { lime: "M56.6 24.2A28 28 0 0 1 107.4 24.2ZM55.8 26.2H108.2L109.9 33.2H54.1ZM54 35.7H110L109.6 40.8H54.4ZM55 43.6H109L107.5 47.5H56.5Z", white: "M44 62h76v12h-76zM56 80h52v6h-52z" },
    Script: { lime: "M38 76Q84 60 128 66Q86 66 38 76Z", white: "M42 56L50 34L58 50L68 28L76 48L88 26L96 44L108 22L122 40L106 34L98 54L88 38L78 58L68 40L58 60L51 46L48 57Z" },
    Block: { lime: "M40 14h84v5h-84zM40 81h84v5h-84z", white: "M44 26h76v22h-76zM44 53h76v22h-76z" },
    "Left chest": { lime: star(116, 29, 10), white: "M102 45h28v6h-28zM106 54h20v4h-20z" },
  };
  const s = shapes[graphic];
  return (
    <svg viewBox="0 0 165 100" preserveAspectRatio="none" aria-hidden="true" className="mb-1.5 block h-[46px] w-full rounded border border-zinc-300 dark:border-zinc-700">
      <rect width="165" height="100" fill="#29292b" />
      <path d={s.lime} fill={LIME} fillRule="evenodd" />
      <path d={s.white} fill="#fff" />
    </svg>
  );
}

/** A flat board (yard sign or banner) with the customer's message, sized relative to the largest option. */
export function BoardArt({
  text,
  color,
  widthIn,
  heightIn,
  scale,
  kind,
}: {
  text: string;
  color: string;
  widthIn: number;
  heightIn: number;
  /** 0–1: share of the preview width this size takes. */
  scale: number;
  kind: "sign" | "banner";
}) {
  const light = isLight(color);
  const msg = text.trim() || "Your message";
  const size = Math.min(kind === "banner" ? 14 : 20, 150 / Math.max(msg.length, 6));
  const containerStyle: CSSProperties = { aspectRatio: `${widthIn} / ${heightIn}`, background: color, containerType: "inline-size" };
  return (
    <div className="relative mx-auto transition-[width] duration-300 ease-[cubic-bezier(.2,.8,.2,1)]" style={{ width: `${Math.round(scale * 100)}%` }}>
      <div className="mb-3 flex items-center gap-2.5 text-[13px] font-semibold text-zinc-700 dark:text-zinc-300">
        <span className="h-px flex-1 bg-zinc-500" />
        {widthIn} in wide
        <span className="h-px flex-1 bg-zinc-500" />
      </div>
      <div
        className="relative flex flex-col items-center justify-center overflow-hidden p-[5%] text-center shadow-[0_18px_34px_-16px_rgba(24,24,27,0.55)]"
        style={{ ...containerStyle, color: light ? "#18181b" : "#ffffff", outline: light && color.toLowerCase() === "#ffffff" ? "1px solid #d4d4d8" : undefined }}
      >
        {kind === "banner" &&
          ["left-[2%] top-[4%]", "right-[2%] top-[4%]", "bottom-[4%] left-[2%]", "bottom-[4%] right-[2%]"].map((pos) => (
            <span key={pos} className={`absolute ${pos} h-[3cqw] max-h-3 w-[3cqw] max-w-3 rounded-full border-2 border-zinc-400 bg-zinc-100`} />
          ))}
        <div className="font-extrabold leading-none tracking-[-0.03em] [overflow-wrap:anywhere]" style={{ fontSize: `${size}cqw` }}>{msg}</div>
        <div className="mt-[4cqw] font-semibold" style={{ fontSize: kind === "banner" ? "3.6cqw" : "5.5cqw" }}>Your logo and details here</div>
      </div>
      {kind === "sign" && (
        <div className="mx-auto flex h-10 w-[56%] justify-between" aria-hidden="true">
          <span className="w-1.5 bg-zinc-400" />
          <span className="w-1.5 bg-zinc-400" />
        </div>
      )}
      <div className="mt-2 text-center text-[13px] font-semibold text-zinc-700 dark:text-zinc-300">{heightIn} in tall</div>
    </div>
  );
}
