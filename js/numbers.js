// Number helpers shared by the core, file/link loading and the number fields.

// Number of decimals written in the step: 0.25 -> 2, 0.1 -> 1, 10 -> 0, 1e-7 -> 7.
export function decimalsOf(step) {
  const [mantissa, exp] = String(step).toLowerCase().split('e');
  const decimals = (mantissa.split('.')[1] || '').length;
  return Math.max(0, decimals - Number(exp || 0));
}

// Clamp to [min, max] and round to `step` (no floating-point noise).
export function normalize(value, { min, max, step }) {
  const v = Math.min(max, Math.max(min, value));
  return Number((Math.round(v / step) * step).toFixed(decimalsOf(step)));
}
