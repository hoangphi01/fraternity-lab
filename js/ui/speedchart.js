// Speed chart: speed of every vehicle over time. In setup it shows the planned speeds (dashed): each
// vehicle driving alone, computed by the core (plannedTrace). During a run: the recorded speeds (solid),
// with collisions marked. The selected vehicle is highlighted.
import { expectedEnd } from './timeline.js';
import { plannedTrace } from '../sim.js';
import { drawAxes } from './plot.js';

const PAD = { l: 30, r: 30, t: 10, b: 18 };
const NICE = [1, 2, 5, 10, 20, 50];

export function niceMax(v) {
  if (v <= 0) return 10;
  const step = NICE.find((s) => v / s <= 5) || 100;
  return Math.ceil(v / step) * step;
}

export function createSpeedChart(canvas, { getSim, getSelected }) {
  let ctx = canvas.getContext('2d'); // swapped for an export target while exporting
  let w = 0;
  let h = 0;
  let hoverX = null;
  let plannedKey = null; // planned traces are recomputed only when the scenario changes
  let plannedSeries = null;

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    const r = canvas.getBoundingClientRect();
    w = r.width;
    h = r.height;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  canvas.addEventListener('pointermove', (e) => { hoverX = e.offsetX; draw(); });
  canvas.addEventListener('pointerleave', () => { hoverX = null; draw(); });

  const css = (n) => getComputedStyle(canvas).getPropertyValue(n).trim();

  // One series per vehicle: { id, t: number[], v: number[] }
  function series(sim, tEnd) {
    if (sim.started) {
      return sim.vehicles.map((v) => ({ id: v.id, t: sim.history.t, v: sim.history.v[v.id] }));
    }
    const key = JSON.stringify(sim.scenario) + tEnd;
    if (key !== plannedKey) {
      plannedKey = key;
      plannedSeries = sim.scenario.vehicles.map((v) => ({ id: v.id, ...plannedTrace(sim.scenario, v, tEnd) }));
    }
    return plannedSeries;
  }

  // draw(): on the canvas; draw({ ctx, w, h }): into an export target (SVG context or off-screen canvas)
  function draw(target) {
    if (!target) { render(); return; }
    const saved = [ctx, w, h, hoverX];
    [ctx, w, h, hoverX] = [target.ctx, target.w, target.h, null];
    try { render(); } finally { [ctx, w, h, hoverX] = saved; }
  }

  function render() {
    if (!w) return;
    const sim = getSim();
    const sel = getSelected();
    const planned = !sim.started;
    const tEnd = Math.max(expectedEnd(sim.scenario), sim.time) * 1.05;
    const all = series(sim, tEnd);
    let vTop = 0;
    for (const s of all) for (const v of s.v) if (v > vTop) vTop = v;
    vTop = niceMax(vTop);
    const c = { grid: css('--border'), muted: css('--muted'), text: css('--text'), sel: css('--select'), danger: css('--danger'), bg: css('--panel') };

    ctx.clearRect(0, 0, w, h);
    const { X, Y } = drawAxes(ctx, { w, h, pad: PAD }, { min: 0, max: tEnd, unit: 's' }, { min: 0, max: vTop }, c);

    // lines: others first (muted), the selected vehicle last (highlighted); at most one point per pixel
    const ordered = [...all].sort((a, b) => (a.id === sel) - (b.id === sel));
    for (const s of ordered) {
      const n = s.t.length;
      if (!n) continue;
      const step = Math.max(1, Math.ceil(n / (w - PAD.l - PAD.r)));
      const isSel = s.id === sel;
      ctx.strokeStyle = isSel ? c.sel : c.muted;
      ctx.lineWidth = isSel ? 2 : 1.25;
      ctx.setLineDash(planned ? [4, 3] : []);
      ctx.beginPath();
      ctx.moveTo(X(s.t[0]), Y(s.v[0]));
      for (let i = step; i < n; i += step) ctx.lineTo(X(s.t[i]), Y(s.v[i]));
      ctx.lineTo(X(s.t[n - 1]), Y(s.v[n - 1]));
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // direct labels at the line ends (all lines up to 4 vehicles, otherwise only the selected one), no overlap
    const labels = ordered
      .filter((s) => s.t.length && (s.id === sel || all.length <= 4))
      .map((s) => ({ s, x: X(s.t.at(-1)) + 4, y: Y(s.v.at(-1)) + 3 }))
      .sort((a, b) => b.y - a.y);
    for (let i = 1; i < labels.length; i++) {
      if (Math.abs(labels[i].x - labels[i - 1].x) < 24) labels[i].y = Math.min(labels[i].y, labels[i - 1].y - 11);
    }
    // keep the stack inside the plot: if it went above the top, move it down (it may then cover the lines a bit)
    const top = Math.min(...labels.map((l) => l.y));
    if (labels.length && top < PAD.t + 9) for (const l of labels) l.y += PAD.t + 9 - top;
    ctx.textAlign = 'left';
    for (const { s, x, y } of labels) {
      ctx.fillStyle = s.id === sel ? c.sel : c.muted;
      ctx.fillText(`V${s.id}`, x, y);
    }

    // collisions: red dot where the speed dropped to 0
    for (const col of sim.collisions) {
      ctx.fillStyle = c.danger;
      ctx.beginPath();
      ctx.arc(X(col.t), Y(0), 4, 0, Math.PI * 2);
      ctx.fill();
    }

    // hover: crosshair and the values at that time
    const t = hoverX === null ? null : ((hoverX - PAD.l) / (w - PAD.l - PAD.r)) * tEnd;
    if (t !== null && t >= 0 && t <= tEnd) {
      const rows = all
        .filter((s) => s.t.length)
        .map((s) => {
          const i = Math.min(s.t.length - 1, Math.round(t / sim.scenario.timeStep));
          return [s.id, s.v[i]];
        });
      ctx.strokeStyle = c.muted;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(Math.round(hoverX) + 0.5, PAD.t); ctx.lineTo(Math.round(hoverX) + 0.5, h - PAD.b); ctx.stroke();
      rows.sort((a, b) => (b[0] === sel) - (a[0] === sel));
      const lines = [`t = ${t.toFixed(2)} s`, ...rows.slice(0, 5).map(([id, v]) => `V${id}  ${v.toFixed(1)} m/s`)];
      if (rows.length > 5) lines.push(`+${rows.length - 5} more`);
      const bw = 92;
      const bh = lines.length * 13 + 6;
      const bx = hoverX + 8 + bw > w ? hoverX - 8 - bw : hoverX + 8;
      ctx.fillStyle = c.bg;
      ctx.strokeStyle = c.grid;
      ctx.beginPath(); ctx.roundRect(bx, PAD.t, bw, bh, 4); ctx.fill(); ctx.stroke();
      ctx.textAlign = 'left';
      lines.forEach((l, i) => {
        ctx.fillStyle = i === 0 ? c.muted : c.text;
        ctx.fillText(l, bx + 6, PAD.t + 14 + i * 13);
      });
    }
  }

  return { resize, draw, size: () => [w, h] };
}
