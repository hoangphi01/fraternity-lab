// 2D camera for the viewport: world metres <-> screen pixels. Pure functions, no DOM.
// World: x along the road (driving direction), y to the left of the road, road centre at y = 0.
// Screen: origin top-left, y down.

export const MIN_PPM = 0.2; // pixels per metre
export const MAX_PPM = 200;

export function toScreen(view, w, h, x, y) {
  return [w / 2 + (x - view.cx) * view.ppm, h / 2 - (y - view.cy) * view.ppm];
}

export function toWorld(view, w, h, sx, sy) {
  return [view.cx + (sx - w / 2) / view.ppm, view.cy - (sy - h / 2) / view.ppm];
}

// The span [x0, x1] (m) of the road fills the width, with a margin of `margin` px on each side.
export function frameSpan(x0, x1, w, h, margin = 48) {
  const ppm = clamp((w - 2 * margin) / Math.max(1, x1 - x0), MIN_PPM, MAX_PPM);
  return { cx: (x0 + x1) / 2, cy: 0, ppm };
}

// Whole road visible.
export function fitView(roadLength, w, h, margin = 48) {
  return frameSpan(0, roadLength, w, h, margin);
}

// Zoom by `factor`, keeping the world point under the screen point (sx, sy) fixed.
export function zoomAt(view, w, h, sx, sy, factor) {
  const [wx, wy] = toWorld(view, w, h, sx, sy);
  const ppm = clamp(view.ppm * factor, MIN_PPM, MAX_PPM);
  return { ppm, cx: wx - (sx - w / 2) / ppm, cy: wy + (sy - h / 2) / ppm };
}

export function pan(view, dxPx, dyPx) {
  return { ...view, cx: view.cx - dxPx / view.ppm, cy: view.cy + dyPx / view.ppm };
}

// Grid spacing (m) so that minor lines are at least `minPx` apart; major = 5 x minor.
export function gridStep(ppm, minPx = 12) {
  for (const m of [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000]) {
    if (m * ppm >= minPx) return m;
  }
  return 5000;
}

export function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}
