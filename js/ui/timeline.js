// Timeline: time ruler, playhead and event markers of the current run. Click or drag to seek.
import { startDrag } from './drag.js';

const TICK_STEPS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 30, 60, 120, 300, 600];
const PAD = 16; // px left and right

// Expected end of the run (rough): the slowest vehicle reaches the end of the road at its target
// speed (60 s if nobody moves). Only sets the scale of the time axis.
export function expectedEnd(scenario) {
  let t = 0;
  for (const v of scenario.vehicles) {
    const s = (v.targetSpeed ?? v.speed) > 0 ? (v.targetSpeed ?? v.speed) : v.speed;
    if (s > 0) t = Math.max(t, (scenario.roadLength - v.x) / s);
  }
  return t > 0 ? t : 60;
}

export function createTimeline(canvas, { getSim, onSeek }) {
  const ctx = canvas.getContext('2d');
  let w = 0;
  let h = 0;
  let markers = [];
  let scale = 1; // tEnd of the last drawing, to turn a pointer position into a time

  // click or drag: seek (at most once per frame while dragging)
  let pending = null;
  const seekAt = (clientX) => {
    const r = canvas.getBoundingClientRect();
    pending = Math.max(0, ((clientX - r.left - PAD) / (r.width - 2 * PAD)) * scale);
    requestAnimationFrame(() => {
      if (pending === null) return;
      const t = pending;
      pending = null;
      onSeek(t);
    });
  };
  canvas.title = 'Click or drag to seek · ← → step';
  canvas.style.cursor = 'col-resize';
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    seekAt(e.clientX);
    startDrag(canvas, e, { move: (ev) => seekAt(ev.clientX) });
  });

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    const r = canvas.getBoundingClientRect();
    w = r.width;
    h = r.height;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  const css = (n) => getComputedStyle(canvas).getPropertyValue(n).trim();

  function draw() {
    if (!w) return;
    const sim = getSim();
    const tEnd = Math.max(expectedEnd(sim.scenario), sim.time) * 1.05;
    scale = tEnd;
    const X = (t) => PAD + (t / tEnd) * (w - 2 * PAD);
    const step = TICK_STEPS.find((s) => (s / tEnd) * (w - 2 * PAD) >= 70) || 600;

    ctx.fillStyle = css('--panel');
    ctx.fillRect(0, 0, w, h);

    // elapsed part
    ctx.fillStyle = css('--range');
    ctx.fillRect(X(0), 0, X(sim.time) - X(0), h);

    // ruler
    ctx.strokeStyle = css('--border');
    ctx.fillStyle = css('--muted');
    ctx.font = '10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.beginPath();
    for (let i = 0; (i * step) / 5 <= tEnd; i++) {
      const t = (i * step) / 5;
      const x = Math.round(X(t)) + 0.5;
      const major = i % 5 === 0;
      ctx.moveTo(x, 18);
      ctx.lineTo(x, major ? h : 24);
      if (major) ctx.fillText(`${Number(t.toFixed(1))} s`, x, 12);
    }
    ctx.stroke();

    // event markers
    const colors = { LINK: css('--accent'), SIM: css('--muted'), COLLISION: css('--danger') };
    const y = Math.max(34, h / 2 + 6);
    const rank = (m) => (m.source === 'COLLISION' ? 2 : m.source === 'SIM' ? 0 : 1); // most important on top
    for (const m of [...markers].sort((a, b) => rank(a) - rank(b))) {
      const x = X(m.simTime);
      ctx.fillStyle = colors[m.source] || css('--select');
      ctx.beginPath();
      ctx.moveTo(x, y - 5);
      ctx.lineTo(x + 5, y);
      ctx.lineTo(x, y + 5);
      ctx.lineTo(x - 5, y);
      ctx.closePath();
      ctx.fill();
    }

    // playhead
    const px = Math.round(X(sim.time)) + 0.5;
    ctx.strokeStyle = css('--accent');
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px, 16);
    ctx.lineTo(px, h);
    ctx.stroke();
    ctx.lineWidth = 1;
    const label = sim.time.toFixed(2);
    ctx.font = '10px system-ui, sans-serif';
    const tw = ctx.measureText(label).width + 8;
    ctx.fillStyle = css('--accent');
    ctx.beginPath();
    ctx.roundRect(px - tw / 2, 2, tw, 14, 3);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(label, px, 12);
  }

  return {
    resize,
    draw,
    addMarker(entry) { markers.push(entry); },
    clear() { markers = []; },
  };
}
