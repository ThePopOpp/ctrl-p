// CSS for the animation kit (components/marketing/animated). Plain keyframes,
// no animation library. React 19 hoists a <style href precedence> into <head>
// and de-duplicates it by href, so every kit component renders
// <AnimatedKitStyles /> and the rules load once, in server or client trees.
//
// Every class here is switched off under prefers-reduced-motion: the element
// shows its final state with no movement.

const CSS = `
/* ── Beams ──────────────────────────────────────────────── */
.ak-beam{--ak-beam-from:#a3e635;--ak-beam-to:#4d7c0f;--ak-beam-track:rgba(24,24,27,.10)}
.dark .ak-beam{--ak-beam-from:#aeff00;--ak-beam-to:#ecffb3;--ak-beam-track:rgba(255,255,255,.10)}
.ak-beam-track{stroke:var(--ak-beam-track)}
.ak-beam-static{display:none}
.ak-beam-pulse{animation-timing-function:cubic-bezier(.45,.05,.35,1);animation-fill-mode:both}

/* Beam node: a soft ring that pings out of it. */
@keyframes ak-ring{0%{transform:scale(1);opacity:.55}70%,100%{transform:scale(1.55);opacity:0}}
.ak-ring{opacity:0;animation:ak-ring 2.4s cubic-bezier(0,0,.2,1) infinite;animation-delay:var(--ak-d,0s)}

/* ── Text ───────────────────────────────────────────────── */
@keyframes ak-word{from{opacity:0;filter:blur(8px);transform:translate3d(0,.35em,0)}to{opacity:1;filter:blur(0);transform:none}}
.ak-word{display:inline-block;opacity:0;animation:ak-word .7s cubic-bezier(.2,.7,.2,1) forwards;animation-delay:var(--ak-d,0s)}

.ak-rotate{display:inline-grid;justify-items:start}
.ak-rotate>span{grid-area:1/1;white-space:nowrap;transition:opacity .45s ease,transform .55s cubic-bezier(.2,.8,.2,1),filter .45s ease}
.ak-rotate>span[data-state=idle]{opacity:0;transform:translate3d(0,.55em,0);filter:blur(6px)}
.ak-rotate>span[data-state=in]{opacity:1;transform:none;filter:blur(0)}
.ak-rotate>span[data-state=out]{opacity:0;transform:translate3d(0,-.55em,0);filter:blur(6px)}
/* Inside a headline accent, the marker follows the word on screen, not the
   slot (which is sized to the longest word so nothing reflows). */
.mk-accent:has(.ak-rotate)::after{display:none}
.mk-accent .ak-rotate>span{position:relative;isolation:isolate}
.mk-accent .ak-rotate>span::after{content:"";position:absolute;z-index:-1;left:-.05em;right:-.05em;bottom:.08em;height:.3em;border-radius:.06em;background:#aeff00}
.dark .mk-accent .ak-rotate>span::after{background:rgba(174,255,0,.2)}

@keyframes ak-shimmer{from{background-position:150% 0}to{background-position:-50% 0}}
.ak-shimmer{--ak-sh-base:#52525b;--ak-sh-hi:#18181b;background:linear-gradient(100deg,var(--ak-sh-base) 35%,var(--ak-sh-hi) 50%,var(--ak-sh-base) 65%) 0 0/250% 100%;-webkit-background-clip:text;background-clip:text;color:transparent;animation:ak-shimmer 2.6s linear infinite}
.dark .ak-shimmer{--ak-sh-base:#a1a1aa;--ak-sh-hi:#fff}

@keyframes ak-marker{from{transform:scaleX(0)}to{transform:scaleX(1)}}
.ak-marker{position:relative;display:inline-block;isolation:isolate}
.ak-marker::after{content:"";position:absolute;z-index:-1;left:-.06em;right:-.06em;bottom:.06em;height:.34em;border-radius:.08em;background:#aeff00;transform-origin:left center;transform:scaleX(0);animation:ak-marker .8s cubic-bezier(.65,0,.35,1) forwards;animation-delay:var(--ak-d,.5s)}
.dark .ak-marker::after{background:rgba(174,255,0,.28)}

/* ── List ───────────────────────────────────────────────── */
@keyframes ak-rows{from{grid-template-rows:0fr}to{grid-template-rows:1fr}}
@keyframes ak-pop{from{opacity:0;transform:translate3d(0,-10px,0) scale(.94)}to{opacity:1;transform:none}}
.ak-list-item{display:grid;grid-template-rows:1fr;transition:opacity .5s ease}
.ak-list-item>div{min-height:0}
.ak-list-enter{animation:ak-rows .55s cubic-bezier(.2,.8,.2,1) both}
.ak-list-enter>div{overflow:hidden}
.ak-list-enter>div>*{animation:ak-pop .55s cubic-bezier(.2,.8,.2,1) .08s both}
.ak-list-leave{opacity:0}

/* ── Effects ────────────────────────────────────────────── */
@keyframes ak-ripple{0%{transform:translate(-50%,-50%) scale(.6);opacity:0}25%{opacity:var(--ak-o,.5)}100%{transform:translate(-50%,-50%) scale(1.25);opacity:0}}
.ak-ripple{position:absolute;left:50%;top:50%;border-radius:9999px;opacity:0;transform:translate(-50%,-50%);animation:ak-ripple var(--ak-dur,6s) cubic-bezier(.2,.6,.3,1) infinite;animation-delay:var(--ak-d,0s)}

@keyframes ak-spin{to{transform:translate(-50%,-50%) rotate(1turn)}}
.ak-shine-spin{position:absolute;left:50%;top:50%;width:200%;aspect-ratio:1;transform:translate(-50%,-50%);animation:ak-spin var(--ak-dur,6s) linear infinite}

@keyframes ak-marquee{to{transform:translate3d(calc(-50% - var(--ak-gap,0px) / 2),0,0)}}
.ak-marquee{display:flex;width:max-content;gap:var(--ak-gap,0px);animation:ak-marquee var(--ak-dur,30s) linear infinite}
.ak-marquee[data-reverse]{animation-direction:reverse}
.ak-marquee-wrap:hover .ak-marquee[data-pause]{animation-play-state:paused}

@keyframes ak-orbit{from{transform:rotate(var(--ak-a)) translateX(var(--ak-r)) rotate(calc(var(--ak-a) * -1))}to{transform:rotate(calc(var(--ak-a) + 360deg)) translateX(var(--ak-r)) rotate(calc(var(--ak-a) * -1 - 360deg))}}
.ak-orbit{position:absolute;left:50%;top:50%;transform:rotate(var(--ak-a)) translateX(var(--ak-r)) rotate(calc(var(--ak-a) * -1));animation:ak-orbit var(--ak-dur,30s) linear infinite}
.ak-orbit[data-reverse]{animation-direction:reverse}

@keyframes ak-fade-up{from{opacity:0;transform:translate3d(0,var(--ak-y,14px),0)}to{opacity:1;transform:none}}
.ak-fade-up{opacity:0;animation:ak-fade-up .7s cubic-bezier(.2,.7,.2,1) forwards;animation-delay:var(--ak-d,0s)}

@keyframes ak-float{0%,100%{transform:translate3d(0,0,0)}50%{transform:translate3d(0,-6px,0)}}
.ak-float{animation:ak-float 5s ease-in-out infinite;animation-delay:var(--ak-d,0s)}

@keyframes ak-blink{0%,100%{opacity:1}50%{opacity:.25}}
.ak-blink{animation:ak-blink 1.4s ease-in-out infinite}

@media (prefers-reduced-motion: reduce){
  .ak-beam-pulse,.ak-beam-pulses{display:none}
  .ak-beam-static{display:inline}
  .ak-ring,.ak-ripple,.ak-shine-spin,.ak-marquee,.ak-orbit,.ak-float,.ak-blink,.ak-shimmer{animation:none!important}
  .ak-ring{opacity:0}
  .ak-ripple{opacity:.45}
  .ak-word,.ak-fade-up{animation:none!important;opacity:1!important;transform:none!important;filter:none!important}
  .ak-marker::after{animation:none;transform:none}
  .ak-rotate>span{transition:none}
  .ak-list-enter,.ak-list-enter>div>*{animation:none!important}
}
`;

export function AnimatedKitStyles() {
  return (
    <style href="ctrlp-animated-kit" precedence="default">
      {CSS}
    </style>
  );
}

/** Inline style that sets a CSS custom property (e.g. `cssVars({ "--ak-d": "0.2s" })`). */
export function cssVars(vars: Record<`--${string}`, string | number>): React.CSSProperties {
  return vars as React.CSSProperties;
}
