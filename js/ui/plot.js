// Shared chart helpers: nice tick steps and axes with grid lines. Used by the speed chart and the sweep chart.

// 1, 2 or 5 × 10^k so that `range` has about `count` steps.
export function niceStep(range, count = 5) {
  if (!(range > 0)) return 1;
  const raw = range / count;
  const p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].map((m) => m * p).find((s) => s >= raw);
}

// Draws horizontal grid lines with y labels and x tick labels; returns the value -> pixel mappings.
// box: { w, h, pad: { l, r, t, b } }, x and y: { min, max, unit }, c: { grid, muted }
export function drawAxes(ctx, box, x, y, c) {
  const { w, h, pad } = box;
  const X = (v) => pad.l + ((v - x.min) / (x.max - x.min || 1)) * (w - pad.l - pad.r);
  const Y = (v) => h - pad.b - ((v - y.min) / (y.max - y.min || 1)) * (h - pad.t - pad.b);
  ctx.font = '10px system-ui, sans-serif';
  ctx.lineWidth = 1;
  ctx.strokeStyle = c.grid;
  ctx.fillStyle = c.muted;
  ctx.textAlign = 'right';
  const ys = niceStep(y.max - y.min, 4);
  for (let v = Math.ceil(y.min / ys) * ys; v <= y.max + 1e-9; v += ys) {
    const py = Math.round(Y(v)) + 0.5;
    ctx.beginPath(); ctx.moveTo(pad.l, py); ctx.lineTo(w - pad.r, py); ctx.stroke();
    ctx.fillText(String(Number(v.toFixed(3))), pad.l - 4, py + 3);
  }
  ctx.textAlign = 'center';
  const xs = niceStep(x.max - x.min, Math.max(2, Math.floor((w - pad.l - pad.r) / 60)));
  for (let v = Math.ceil(x.min / xs) * xs; v <= x.max + 1e-9; v += xs) {
    ctx.fillText(`${Number(v.toFixed(3))}${x.unit ? ` ${x.unit}` : ''}`, X(v), h - 4);
  }
  return { X, Y };
}
