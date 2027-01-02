// Pure geometry for <AnimatedBeam>: where a beam starts and ends, the curved
// SVG path between two nodes, its approximate length, and the CSS keyframes
// that move a dash ("pulse") along it. No DOM access here, so it is unit
// tested in beam-path.test.ts.

export type Point = { x: number; y: number };
export type Box = { left: number; top: number; width: number; height: number };

/** "center" starts the beam in the middle of the node; "edge" on its outline. */
export type BeamAnchor = "center" | "edge";

const r2 = (n: number) => Math.round(n * 100) / 100;

export function boxCenter(b: Box): Point {
  return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
}

/**
 * A node's box in the container's own (untransformed) pixels. `scale` undoes a
 * CSS transform on the container (measured width / layout width), so a beam
 * still lands on its nodes while a parent is scaled in an entrance animation.
 */
export function relativeBox(el: Box, container: Box, scale: { x: number; y: number } = { x: 1, y: 1 }): Box {
  const sx = scale.x || 1;
  const sy = scale.y || 1;
  return {
    left: (el.left - container.left) / sx,
    top: (el.top - container.top) / sy,
    width: el.width / sx,
    height: el.height / sy,
  };
}

/**
 * Where the ray from the box's center toward `toward` crosses the box outline,
 * pushed `gap` px further along the ray. A target inside the box (or at its
 * center) returns the center.
 */
export function edgePoint(b: Box, toward: Point, gap = 0): Point {
  const c = boxCenter(b);
  const dx = toward.x - c.x;
  const dy = toward.y - c.y;
  if (dx === 0 && dy === 0) return c;
  const hw = b.width / 2;
  const hh = b.height / 2;
  // Smallest t at which |c + t·d| reaches a side of the box.
  const tx = dx === 0 ? Infinity : hw / Math.abs(dx);
  const ty = dy === 0 ? Infinity : hh / Math.abs(dy);
  const t = Math.min(tx, ty);
  if (t >= 1) return c; // the target sits inside the box
  const len = Math.hypot(dx, dy);
  const g = gap / len;
  return { x: c.x + dx * (t + g), y: c.y + dy * (t + g) };
}

export type BeamEndpointOptions = {
  fromAnchor?: BeamAnchor;
  toAnchor?: BeamAnchor;
  /** Space between a node's outline and an "edge" beam end, px. */
  gap?: number;
  /** Nudge each end (px), e.g. to fan several beams out of one side. */
  fromOffset?: Point;
  toOffset?: Point;
};

/** Start and end points of a beam between two node boxes (container pixels). */
export function beamEndpoints(from: Box, to: Box, opts: BeamEndpointOptions = {}): { start: Point; end: Point } {
  const { fromAnchor = "edge", toAnchor = "edge", gap = 4, fromOffset, toOffset } = opts;
  const fc = boxCenter(from);
  const tc = boxCenter(to);
  const start = fromAnchor === "edge" ? edgePoint(from, tc, gap) : fc;
  const end = toAnchor === "edge" ? edgePoint(to, fc, gap) : tc;
  return {
    start: { x: start.x + (fromOffset?.x ?? 0), y: start.y + (fromOffset?.y ?? 0) },
    end: { x: end.x + (toOffset?.x ?? 0), y: end.y + (toOffset?.y ?? 0) },
  };
}

/**
 * Control point of the quadratic curve from a to b. `curvature` (px) pushes it
 * off the chord's midpoint along the chord's normal: positive bows a
 * left-to-right beam upward, negative downward. 0 is a straight line.
 */
export function controlPoint(a: Point, b: Point, curvature: number): Point {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len === 0 || curvature === 0) return { x: mx, y: my };
  // Normal (dy, -dx) points "up" for a beam running left to right.
  return { x: mx + (dy / len) * curvature, y: my + (-dx / len) * curvature };
}

/** SVG path data for the beam ("M … Q …"), rounded to 0.01 px. */
export function curvedPath(a: Point, b: Point, curvature = 0): string {
  const c = controlPoint(a, b, curvature);
  return `M ${r2(a.x)},${r2(a.y)} Q ${r2(c.x)},${r2(c.y)} ${r2(b.x)},${r2(b.y)}`;
}

/** Length of the quadratic curve a → c → b, by sampling (good to well under 1%). */
export function quadLength(a: Point, c: Point, b: Point, samples = 24): number {
  let len = 0;
  let px = a.x;
  let py = a.y;
  for (let i = 1; i <= samples; i++) {
    const t = i / samples;
    const u = 1 - t;
    const x = u * u * a.x + 2 * u * t * c.x + t * t * b.x;
    const y = u * u * a.y + 2 * u * t * c.y + t * t * b.y;
    len += Math.hypot(x - px, y - py);
    px = x;
    py = y;
  }
  return len;
}

/** A pixel length as a share of the path (pathLength = 100), clamped to 4…60, whole numbers. */
export function pulseShare(pulsePx: number, pathPx: number): number {
  if (!(pathPx > 0)) return 20;
  return Math.max(4, Math.min(60, Math.round((pulsePx / pathPx) * 100)));
}

/**
 * Share of the cycle (whole percent, 1…100) spent travelling, when a pulse
 * takes `duration` seconds and then waits `repeatDelay` seconds.
 */
export function travelPercent(duration: number, repeatDelay = 0): number {
  const total = duration + Math.max(0, repeatDelay);
  if (!(total > 0)) return 100;
  return Math.max(1, Math.min(100, Math.round((duration / total) * 100)));
}

/**
 * Name and CSS of the keyframes that move one dash layer along a path with
 * pathLength=100. A layer's dash is `len` long (dasharray `len 1000`); every
 * layer of a beam shares the same head position over time as long as they all
 * use the beam's longest dash as `lead`, so a short bright head and a longer
 * faint tail travel together. The head runs from the start of the path to
 * `lead` past its end (the tail clears the end) in the first `travel` percent
 * of the cycle, then waits off the path.
 *
 * The name is derived from the inputs, so identical keyframes from many beams
 * collapse into one hoisted <style>.
 */
export function pulseKeyframes(len: number, lead: number, travel: number): { name: string; css: string } {
  const from = len;
  const to = len - 100 - lead;
  const name = `ak-pulse-${len}-${lead}-${travel}`;
  const hold = travel < 100 ? ` 100%{stroke-dashoffset:${to}}` : "";
  return {
    name,
    css: `@keyframes ${name}{0%{stroke-dashoffset:${from}}${travel}%{stroke-dashoffset:${to}}${hold}}`,
  };
}
