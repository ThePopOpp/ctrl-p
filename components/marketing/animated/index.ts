// Animation kit for the marketing pages: SVG + CSS keyframes + small hooks,
// no animation library. Every piece respects prefers-reduced-motion (final
// state, no movement), works in light and dark mode, and renders the same
// markup on the server and the first client render.

export { AnimatedBeam, BeamNode, type AnimatedBeamProps, type BeamNodeProps } from "./animated-beam";
export { AnimatedList, type AnimatedListItem, type AnimatedListProps } from "./animated-list";
export { MarkerHighlight, RotatingWords, ScrambleText, ShimmerText, TextReveal } from "./animated-text";
export { FadeIn, Float, Marquee, Orbit, Ripple, ShineBorder } from "./effects";
export { useInView, usePrefersReducedMotion, useStepper, useTicker } from "./hooks";
export { beamRun, listWindow, scrambleFrame } from "./sequence";
export { AnimatedKitStyles, cssVars } from "./styles";
