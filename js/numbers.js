// Number helpers shared by the core, file/link loading and the number fields.

export function decimalsOf(step) {
  return Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
}

// Clamp to [min, max] and round to `step` (no floating-point noise).
export function normalize(value, { min, max, step }) {
  const v = Math.min(max, Math.max(min, value));
  return Number((Math.round(v / step) * step).toFixed(decimalsOf(step)));
}
