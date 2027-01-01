// Micro-animations for the marketing pages, as plain CSS (no animation
// library). React hoists and de-duplicates the <style> by its href, so any
// number of components can render <MarketingMotion /> and the rules load once.
//
// Classes:
//   mk-rise    staggered fade + slide up on load; set --mk-i (0, 1, 2…) for the step
//   mk-accent  the headline accent phrase: a lime marker that sweeps in under it
//   mk-float   slow bob for the floating line-icon chips; --mk-i offsets the phase
//   mk-glow    soft drifting lime glow behind the hero
//   mk-grid    faint graph-paper grid (the homepage hero's pattern), faded at the edges
//   mk-ping    the live dot in the eyebrow chip
//   mk-reveal  fade up as a section scrolls into view (browsers with scroll timelines)
//
// prefers-reduced-motion turns every one of them off and shows the end state.

const CSS = `
@keyframes mk-rise{from{opacity:0;transform:translate3d(0,16px,0)}to{opacity:1;transform:none}}
@keyframes mk-sweep{from{transform:scaleX(0)}to{transform:scaleX(1)}}
@keyframes mk-float{0%,100%{transform:translate3d(0,0,0)}50%{transform:translate3d(0,-7px,0)}}
@keyframes mk-glow{0%{transform:translate3d(-4%,2%,0) scale(1);opacity:.55}100%{transform:translate3d(5%,-6%,0) scale(1.15);opacity:.95}}
@keyframes mk-grid-drift{to{background-position:32px 32px,32px 32px}}
@keyframes mk-ping{0%{transform:scale(1);opacity:.75}80%,100%{transform:scale(2.6);opacity:0}}

.mk-rise{opacity:0;animation:mk-rise .7s cubic-bezier(.2,.7,.2,1) forwards;animation-delay:calc(var(--mk-i,0) * 90ms + 60ms)}

.mk-accent{position:relative;display:inline-block;isolation:isolate}
.mk-accent::after{content:"";position:absolute;z-index:-1;left:-.05em;right:-.05em;bottom:.08em;height:.3em;border-radius:.06em;background:#aeff00;transform-origin:left center;transform:scaleX(0);animation:mk-sweep .8s cubic-bezier(.65,0,.35,1) .55s forwards}
.dark .mk-accent{color:#aeff00}
.dark .mk-accent::after{background:rgba(174,255,0,.2)}

.mk-float{animation:mk-float 6s ease-in-out infinite;animation-delay:calc(var(--mk-i,0) * -1.3s)}
.mk-glow{animation:mk-glow 14s ease-in-out infinite alternate}

.mk-grid{--mk-grid-line:#e4e4e7;background-image:linear-gradient(var(--mk-grid-line) 1px,transparent 1px),linear-gradient(90deg,var(--mk-grid-line) 1px,transparent 1px);background-size:32px 32px;animation:mk-grid-drift 24s linear infinite}
.dark .mk-grid{--mk-grid-line:rgba(255,255,255,.055)}
.mk-grid-dark{--mk-grid-line:rgba(255,255,255,.06)!important}

.mk-ping{animation:mk-ping 1.8s cubic-bezier(0,0,.2,1) infinite}

@supports (animation-timeline: view()){
  .mk-reveal{animation:mk-rise linear both;animation-timeline:view();animation-range:entry 0% cover 22%}
}

@media (prefers-reduced-motion: reduce){
  .mk-rise,.mk-float,.mk-glow,.mk-grid,.mk-ping,.mk-reveal{animation:none!important;opacity:1!important;transform:none!important}
  .mk-accent::after{animation:none;transform:none}
}
`;

export function MarketingMotion() {
  return (
    <style href="ctrlp-marketing-motion" precedence="default">
      {CSS}
    </style>
  );
}

/** Inline style for a staggered mk-rise / mk-float step. */
export function step(i: number): React.CSSProperties {
  return { ["--mk-i" as string]: i } as React.CSSProperties;
}
