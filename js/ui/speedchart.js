// Speed chart: speed of every vehicle over time. In setup it shows the planned profile (dashed),
// during a run the recorded speeds (solid), with collisions marked. The selected vehicle is highlighted.
import { expectedEnd } from './timeline.js';

const PAD = { l: 30, r: 30, t: 10, b: 18 };
const NICE = [1, 2, 5, 10, 20, 50];

// Planned speed at time t: linear change toward the target speed (same rule as the core, without collisions).
export function plannedSpeed(v, t) {
  const target = v.targetSpeed ?? v.speed;
  const dv = target - v.speed;
  return v.speed + Math.sign(dv) * Math.min(Math.abs(dv), (v.accel ?? 0) * t);
}

export function niceMax(v) {
  if (v <= 0) return 10;
  const step = NICE.find((s) => v / s <= 5) || 100;
  return Math.ceil(v / step) * step;
}

export function createSpeedChart(canvas, { getSim, getSelected }) {
  const ctx = canvas.getContext('2d');
  let w = 0;
  let h = 0;
  let hoverX = null;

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

  function draw() {
    if (!w) return;
    const sim = getSim();
    const sel = getSelected();
    const planned = !sim.started;
    const tEnd = Math.max(expectedEnd(sim.scenario), sim.time) * 1.05;
    let vTop = 0;
    for (const v of sim.vehicles) vTop = Math.max(vTop, v.speed, v.targetSpeed);
    for (const s of sim.history) for (const k in s.speeds) vTop = Math.max(vTop, s.speeds[k]);
    vTop = niceMax(vTop);
    const X = (t) => PAD.l + (t / tEnd) * (w - PAD.l - PAD.r);
    const Y = (v) => h - PAD.b - (v / vTop) * (h - PAD.t - PAD.b);
    const c = { grid: css('--border'), muted: css('--muted'), text: css('--text'), sel: css('--select'), danger: css('--danger'), bg: css('--panel') };

    ctx.clearRect(0, 0, w, h);

    // grid and axis labels
    ctx.font = '10px system-ui, sans-serif';
    ctx.lineWidth = 1;
    ctx.strokeStyle = c.grid;
    ctx.fillStyle = c.muted;
    ctx.textAlign = 'right';
    for (let i = 0; i <= 4; i++) {
      const v = (vTop / 4) * i;
      const y = Math.round(Y(v)) + 0.5;
      ctx.beginPath(); ctx.moveTo(PAD.l, y); ctx.lineTo(w - PAD.r, y); ctx.stroke();
      ctx.fillText(Number(v.toFixed(1)), PAD.l - 4, y + 3);
    }
    ctx.textAlign = 'center';
    const tStep = [1, 2, 5, 10, 20, 30, 60, 120].find((s) => (s / tEnd) * (w - PAD.l - PAD.r) >= 40) || 300;
    for (let t = 0; t <= tEnd; t += tStep) ctx.fillText(`${t} s`, X(t), h - 4);

    // series: others first (muted), the selected vehicle last (highlighted)
    const order = [...sim.vehicles].sort((a, b) => (a.id === sel) - (b.id === sel));
    const step = Math.max(1, Math.ceil(sim.history.length / (w - PAD.l - PAD.r)));
    for (const v of order) {
      const isSel = v.id === sel;
      ctx.strokeStyle = isSel ? c.sel : c.muted;
      ctx.lineWidth = isSel ? 2 : 1.25;
      ctx.setLineDash(planned ? [4, 3] : []);
      ctx.beginPath();
      if (planned) {
        for (let i = 0; i <= 60; i++) {
          const t = (tEnd * i) / 60;
          const px = X(t), py = Y(plannedSpeed(v, t));
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
      } else {
        sim.history.forEach((s, i) => {
          if (i % step && i !== sim.history.length - 1) return;
          const px = X(s.t), py = Y(s.speeds[v.id]);
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        });
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // direct labels at the end of the lines (all lines when few, otherwise only the selected one),
    // spread vertically so they never overlap
    const lx = (planned ? X(tEnd) : X(sim.time)) + 4;
    const labels = order
      .filter((v) => v.id === sel || sim.vehicles.length <= 4)
      .map((v) => ({ v, y: Y(planned ? plannedSpeed(v, tEnd) : sim.history.at(-1).speeds[v.id]) + 3 }))
      .sort((a, b) => b.y - a.y);
    for (let i = 1; i < labels.length; i++) labels[i].y = Math.min(labels[i].y, labels[i - 1].y - 11);
    ctx.textAlign = 'left';
    for (const { v, y } of labels) {
      ctx.fillStyle = v.id === sel ? c.sel : c.muted;
      ctx.fillText(`V${v.id}`, lx, y);
    }

    // collisions: red dot where the speed dropped to 0
    for (const v of sim.vehicles) {
      if (v.crashedAt === undefined) continue;
      ctx.fillStyle = c.danger;
      ctx.beginPath();
      ctx.arc(X(v.crashedAt), Y(0), 4, 0, Math.PI * 2);
      ctx.fill();
    }

    // hover: crosshair and values at that time
    const tHover = hoverX === null ? null : ((hoverX - PAD.l) / (w - PAD.l - PAD.r)) * tEnd;
    if (tHover !== null && tHover >= 0 && tHover <= (planned ? tEnd : sim.time)) {
      const t = tHover;
      let rows;
      if (planned) {
        rows = sim.vehicles.map((v) => [v.id, plannedSpeed(v, t)]);
      } else {
        const s = sim.history[Math.min(sim.history.length - 1, Math.round(t / sim.scenario.timeStep))];
        rows = sim.vehicles.map((v) => [v.id, s.speeds[v.id]]);
      }
      ctx.strokeStyle = c.muted;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(Math.round(hoverX) + 0.5, PAD.t); ctx.lineTo(Math.round(hoverX) + 0.5, h - PAD.b); ctx.stroke();
      rows.sort((a, b) => (b[0] === sel) - (a[0] === sel));
      const lines = [`t = ${t.toFixed(2)} s`, ...rows.slice(0, 5).map(([id, v]) => `V${id}  ${v.toFixed(1)} m/s`)];
      if (rows.length > 5) lines.push(`+${rows.length - 5} more`);
      const bw = 92, bh = lines.length * 13 + 6;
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

  return { resize, draw };
}
