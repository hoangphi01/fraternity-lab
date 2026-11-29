// Sweep view.
//   1D: one parameter, a range and a metric; one run per value; line chart and table.
//   2D: two parameters; every cell runs sensor-only and EEBL (paired), over N seeds when the channel is
//       random; runs in a Web Worker; heatmap (one hue, light = low, dark = high) with a legend and hover values.
import { PARAMS } from '../sim.js';
import { sweepValues, runSweep } from '../sweep.js';
import { createNumField } from './numfield.js';
import { normalize } from '../numbers.js';
import { drawAxes } from './plot.js';

const METRICS_1D = [
  { key: 'collisions', label: 'Collisions', unit: 'count' },
  { key: 'minGap', label: 'Min gap', unit: 'm' },
  { key: 'minTTC', label: 'Min TTC', unit: 's' },
  { key: 'collisionTime', label: 'Collision time', unit: 's' },
  { key: 'missed', label: 'EEBL warnings missed', unit: 'count' },
  { key: 'falseAlarm', label: 'EEBL false alarms', unit: 'count' },
];
const METRICS_2D = [
  { key: 'avoided', label: 'Collisions avoided by EEBL', unit: 'count', get: (c) => c.avoided },
  { key: 'eebl', label: 'Collisions with EEBL', unit: 'count', get: (c) => c.eebl.collisions },
  { key: 'sensor', label: 'Collisions, sensor only', unit: 'count', get: (c) => c.sensor.collisions },
  { key: 'gap', label: 'Min gap with EEBL', unit: 'm', get: (c) => c.eebl.minGap },
];
const PAD = { l: 40, r: 16, t: 12, b: 18 };
const NUMERIC = PARAMS.filter((p) => !p.type); // only numbers can be swept

export function createSweepView(root, { getScenario, onExportCSV, onExportImage }) {
  root.innerHTML = `
    <div class="sweep-form">
      <select class="sw-mode" title="Sweep type"><option value="1">1D sweep</option><option value="2">2D sweep</option></select>
      <select class="sw-param" title="Parameter (x)"></select>
      <span class="sw-range sw-range-x"></span>
      <span class="sw-2d"><select class="sw-param2" title="Parameter (y)"></select><span class="sw-range sw-range-y"></span><span class="sw-seeds"></span></span>
      <select class="sw-metric" title="Metric"></select>
      <button class="sw-run primary"><i data-lucide="flask-conical"></i> Run sweep</button>
      <button class="sw-csv icon-btn" title="Export sweep as .csv" disabled><i data-lucide="sheet"></i></button>
      <button class="sw-img icon-btn" title="Export the chart as a figure (SVG or PNG)" disabled><i data-lucide="image-down"></i></button>
      <span class="sw-msg hint"></span>
    </div>
    <div class="sweep-body"><canvas class="sw-chart"></canvas><div class="sw-table scroll"></div></div>`;
  const $ = (s) => root.querySelector(s);
  const canvas = $('.sw-chart');
  let ctx = canvas.getContext('2d'); // swapped for an export target while exporting
  let optionsKey = null;
  const ranges = { x: { from: 0, to: 0, step: 1 }, y: { from: 0, to: 0, step: 1 } };
  let seeds = 1;
  let last = null; // 1D: { kind: 1, param, rows } · 2D: { kind: 2, grid }
  let worker = null;
  let hover = null;
  const is2D = () => $('.sw-mode').value === '2';

  function fillParams(sel, prefer) {
    const sc = getScenario();
    const prev = sel.value;
    sel.innerHTML = '';
    for (const p of NUMERIC.filter((q) => q.target === 'scenario')) sel.add(new Option(`Scenario · ${p.label}`, `s|${p.key}`));
    for (const v of sc.vehicles) for (const p of NUMERIC.filter((q) => q.target === 'vehicle')) sel.add(new Option(`V${v.id} · ${p.label}`, `v|${p.key}|${v.id}`));
    sel.value = [...sel.options].some((o) => o.value === prev) ? prev : prefer;
  }

  function syncOptions() {
    const sc = getScenario();
    const key = sc.vehicles.map((v) => v.id).join(',');
    if (key === optionsKey) return;
    optionsKey = key;
    fillParams($('.sw-param'), `v|targetSpeed|${sc.vehicles.at(-1).id}`);
    fillParams($('.sw-param2'), 's|range');
    buildRange('x');
    buildRange('y');
    buildSeeds();
    fillMetrics();
  }

  function selected(which) {
    const [t, key, id] = $(which === 'x' ? '.sw-param' : '.sw-param2').value.split('|');
    const spec = NUMERIC.find((p) => p.key === key && p.target === (t === 's' ? 'scenario' : 'vehicle'));
    const param = t === 's' ? { target: 'scenario', key } : { target: 'vehicle', id: Number(id), key };
    return { spec, param };
  }

  // from / to / step fields bounded by the parameter's range; default: current value to about twice it
  // preset: { from, to, step } of a sweep that is being shown
  function buildRange(which, preset) {
    const sc = getScenario();
    const { spec, param } = selected(which);
    const max = typeof spec.max === 'string' ? sc[spec.max] : spec.max;
    const cur = param.target === 'scenario' ? sc[param.key] : sc.vehicles.find((v) => v.id === param.id)[param.key];
    const bounds = { min: spec.min, max, step: spec.step };
    const to = normalize(Math.max(cur * 2, cur + 10 * spec.step), bounds);
    ranges[which] = preset && preset.from !== undefined ? { ...preset }
      : { from: normalize(cur, bounds), to, step: normalize(Math.max(spec.step, (to - cur) / (which === 'x' ? 10 : 5)), bounds) };
    const box = $(which === 'x' ? '.sw-range-x' : '.sw-range-y');
    box.innerHTML = '';
    for (const k of ['from', 'to', 'step']) {
      const f = createNumField({ label: k, unit: spec.unit, min: k === 'step' ? spec.step : spec.min, max, step: spec.step, value: ranges[which][k], onChange: (v) => { ranges[which][k] = v; } });
      box.appendChild(f.el);
    }
  }

  function buildSeeds() {
    const box = $('.sw-seeds');
    box.innerHTML = '';
    box.appendChild(createNumField({ label: 'seeds', unit: '', min: 1, max: 50, step: 1, value: seeds, onChange: (v) => { seeds = v; } }).el);
  }

  function fillMetrics() {
    const list = is2D() ? METRICS_2D : METRICS_1D;
    $('.sw-metric').innerHTML = list.map((m) => `<option value="${m.key}">${m.label} (${m.unit})</option>`).join('');
    $('.sw-2d').hidden = !is2D();
  }

  const nameOf = (p) => (p.target === 'scenario' ? p.key : `V${p.id}.${p.key}`);

  // ---------- 1D ----------
  function show(param, rows) {
    last = { kind: 1, param, rows };
    $('.sw-img').disabled = false;
    // the form shows the parameter and range of the sweep on screen (it may come from the command window)
    syncOptions();
    if (is2D()) { $('.sw-mode').value = '1'; fillMetrics(); }
    $('.sw-param').value = param.target === 'scenario' ? `s|${param.key}` : `v|${param.key}|${param.id}`;
    buildRange('x', { from: rows[0]?.value, to: rows.at(-1)?.value, step: rows.length > 1 ? Number((rows[1].value - rows[0].value).toFixed(6)) : 1 });
    $('.sw-csv').disabled = false;
    const name = nameOf(param);
    $('.sw-msg').textContent = `${rows.length} runs of ${name}; ${rows.filter((r) => r.collided).length} with a collision`;
    const t = $('.sw-table');
    t.innerHTML = '';
    const table = document.createElement('table');
    table.className = 'data';
    table.innerHTML = '<thead><tr><th></th><th>Collisions</th><th>first at (s)</th><th>Min gap (m)</th><th>Min TTC (s)</th></tr></thead>';
    const body = table.createTBody();
    for (const r of rows) {
      const tr = body.insertRow();
      for (const v of [`${name} = ${r.value}`, String(r.collisions), r.collisionTime?.toFixed(2) ?? '—', r.minGap?.toFixed(1) ?? '—', r.minTTC?.toFixed(2) ?? '—']) tr.insertCell().textContent = v;
      if (r.collided) tr.className = 'danger';
    }
    t.appendChild(table);
    draw();
  }

  // ---------- 2D ----------
  function show2D(grid) {
    last = { kind: 2, grid };
    $('.sw-img').disabled = false;
    $('.sw-csv').disabled = false;
    $('.sw-msg').textContent = `${grid.xs.length} × ${grid.ys.length} cells × ${grid.seeds} seed${grid.seeds > 1 ? 's' : ''} × 2 modes`;
    $('.sw-table').innerHTML = '';
    const p = document.createElement('p');
    p.className = 'hint';
    p.textContent = `x: ${nameOf(grid.px)}, y: ${nameOf(grid.py)}. Each cell runs the same scenario with sensor-only drivers and with EEBL. `
      + (grid.seeds > 1 ? 'Values are means over the seeds, ± a 95 % interval (1.96 · s / √n).' : 'One seed: no interval (deterministic unless the channel is random).');
    $('.sw-table').appendChild(p);
    draw();
  }

  function run2D() {
    const x = selected('x');
    const y = selected('y');
    const xs = sweepValues(ranges.x.from, ranges.x.to, ranges.x.step);
    const ys = sweepValues(ranges.y.from, ranges.y.to, ranges.y.step);
    const btn = $('.sw-run');
    worker = new Worker(new URL('../sweep-worker.js', import.meta.url), { type: 'module' });
    btn.innerHTML = '<i data-lucide="square"></i> Stop';
    lucide.createIcons();
    const done = () => {
      worker.terminate();
      worker = null;
      btn.innerHTML = '<i data-lucide="flask-conical"></i> Run sweep';
      lucide.createIcons();
    };
    worker.onmessage = ({ data }) => {
      if (data.progress !== undefined) $('.sw-msg').textContent = `running… ${Math.round(data.progress * 100)} %`;
      if (data.error) { $('.sw-msg').textContent = data.error; done(); }
      if (data.grid) { done(); show2D(data.grid); }
    };
    worker.onerror = (e) => { $('.sw-msg').textContent = e.message || 'the sweep worker failed'; done(); };
    worker.postMessage({ scenario: getScenario(), px: x.param, xs, py: y.param, ys, seeds });
  }

  // ---------- drawing ----------
  // draw(): on the canvas; draw({ ctx, w, h }): into an export target
  function draw(target) {
    if (target) {
      const saved = [ctx, hover];
      [ctx, hover] = [target.ctx, null];
      try { paint(target.w, target.h); } finally { [ctx, hover] = saved; }
      return;
    }
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width) return;
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    paint(rect.width, rect.height);
  }

  function paint(w, h) {
    ctx.clearRect(0, 0, w, h);
    const css = (n) => getComputedStyle(canvas).getPropertyValue(n).trim();
    const c = { grid: css('--border'), muted: css('--muted'), accent: css('--accent'), danger: css('--danger'), text: css('--text'), field: css('--field'), bg: css('--panel') };
    ctx.font = '11px system-ui, sans-serif';
    if (!last || (last.kind === 2) !== is2D()) {
      ctx.fillStyle = c.muted;
      ctx.fillText('Choose the parameters and ranges, then Run sweep.', 12, 20);
      return;
    }
    if (last.kind === 1) draw1D(w, h, c); else drawHeat(w, h, c);
  }

  function draw1D(w, h, c) {
    const metric = METRICS_1D.find((m) => m.key === $('.sw-metric').value);
    const pts = last.rows.filter((r) => r[metric.key] !== null);
    const xs = last.rows.map((r) => r.value);
    const yMax = Math.max(1, ...pts.map((r) => r[metric.key])) * 1.1;
    const { X, Y } = drawAxes(ctx, { w, h, pad: PAD }, { min: Math.min(...xs), max: Math.max(...xs) }, { min: 0, max: yMax }, c);
    ctx.strokeStyle = c.accent;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    pts.forEach((r, i) => (i ? ctx.lineTo(X(r.value), Y(r[metric.key])) : ctx.moveTo(X(r.value), Y(r[metric.key]))));
    ctx.stroke();
    for (const r of pts) {
      ctx.fillStyle = r.collided ? c.danger : c.accent;
      ctx.beginPath(); ctx.arc(X(r.value), Y(r[metric.key]), 3.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = c.muted;
    ctx.textAlign = 'left';
    ctx.fillText(`${metric.label} (${metric.unit}) · red: run with a collision`, PAD.l + 4, PAD.t + 2);
  }

  // one hue, light (low) to dark (high); negative values (EEBL worse) in the danger colour
  function drawHeat(w, h, c) {
    const g = last.grid;
    const metric = METRICS_2D.find((m) => m.key === $('.sw-metric').value);
    const vals = g.cells.map((cell) => metric.get(cell).mean);
    const vMax = Math.max(1e-9, ...vals);
    const pad = { l: 56, r: 70, t: 22, b: 30 };
    const cw = (w - pad.l - pad.r) / g.xs.length;
    const ch = (h - pad.t - pad.b) / g.ys.length;
    ctx.textAlign = 'center';
    g.cells.forEach((cell) => {
      const i = g.xs.indexOf(cell.x);
      const j = g.ys.indexOf(cell.y);
      const v = metric.get(cell).mean;
      const x0 = pad.l + i * cw;
      const y0 = h - pad.b - (j + 1) * ch;
      ctx.fillStyle = c.field;
      ctx.fillRect(x0 + 1, y0 + 1, cw - 2, ch - 2);
      ctx.globalAlpha = v < 0 ? 0.8 : 0.12 + 0.88 * (v / vMax);
      ctx.fillStyle = v < 0 ? c.danger : c.accent;
      ctx.fillRect(x0 + 1, y0 + 1, cw - 2, ch - 2);
      ctx.globalAlpha = 1;
      if (cw > 28 && ch > 14) {
        ctx.fillStyle = v / vMax > 0.55 ? '#ffffff' : c.text;
        ctx.fillText(Number(v.toFixed(metric.unit === 'm' ? 1 : 2)).toString(), x0 + cw / 2, y0 + ch / 2 + 4);
      }
      if (hover && hover.i === i && hover.j === j) {
        ctx.strokeStyle = c.text;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x0 + 1, y0 + 1, cw - 2, ch - 2);
      }
    });
    // axes labels
    ctx.fillStyle = c.muted;
    ctx.font = '10px system-ui, sans-serif';
    const every = (n, px) => Math.max(1, Math.ceil(28 / px));
    g.xs.forEach((x, i) => { if (i % every(g.xs.length, cw) === 0) ctx.fillText(String(x), pad.l + (i + 0.5) * cw, h - pad.b + 14); });
    ctx.textAlign = 'right';
    g.ys.forEach((y, j) => { if (j % every(g.ys.length, ch) === 0) ctx.fillText(String(y), pad.l - 6, h - pad.b - (j + 0.5) * ch + 3); });
    ctx.textAlign = 'center';
    ctx.fillText(nameOf(g.px), pad.l + (w - pad.l - pad.r) / 2, h - 4);
    ctx.save();
    ctx.translate(12, pad.t + (h - pad.t - pad.b) / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText(nameOf(g.py), 0, 0);
    ctx.restore();
    ctx.textAlign = 'left';
    ctx.fillText(`${metric.label} (${metric.unit})`, pad.l, 14);
    // legend
    const lx = w - pad.r + 16;
    const lh = h - pad.t - pad.b;
    for (let k = 0; k < 20; k++) {
      ctx.fillStyle = c.field;
      ctx.fillRect(lx, pad.t + (lh * k) / 20, 12, lh / 20 + 1);
      ctx.globalAlpha = 0.12 + 0.88 * (1 - k / 19);
      ctx.fillStyle = c.accent;
      ctx.fillRect(lx, pad.t + (lh * k) / 20, 12, lh / 20 + 1);
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = c.muted;
    ctx.fillText(String(Number(vMax.toFixed(2))), lx + 16, pad.t + 8);
    ctx.fillText('0', lx + 16, pad.t + lh);
    // hover value
    if (hover) {
      const cell = g.cells.find((q) => q.x === g.xs[hover.i] && q.y === g.ys[hover.j]);
      if (cell) {
        const s = metric.get(cell);
        const text = `${nameOf(g.px)} = ${cell.x}, ${nameOf(g.py)} = ${cell.y}: ${s.mean.toFixed(2)}${s.ci ? ` ± ${s.ci.toFixed(2)}` : ''} ${metric.unit}`;
        ctx.fillStyle = c.text;
        ctx.textAlign = 'right';
        ctx.fillText(text, w - pad.r, 14);
      }
    }
    draw.layout = { pad, cw, ch, h };
  }

  canvas.addEventListener('pointermove', (e) => {
    if (!last || last.kind !== 2 || !draw.layout) return;
    const { pad, cw, ch, h } = draw.layout;
    const i = Math.floor((e.offsetX - pad.l) / cw);
    const j = Math.floor((h - pad.b - e.offsetY) / ch);
    const next = i >= 0 && j >= 0 && i < last.grid.xs.length && j < last.grid.ys.length ? { i, j } : null;
    if (JSON.stringify(next) !== JSON.stringify(hover)) { hover = next; draw(); }
  });
  canvas.addEventListener('pointerleave', () => { hover = null; draw(); });

  // ---------- controls ----------
  $('.sw-mode').onchange = () => { fillMetrics(); draw(); };
  $('.sw-param').onchange = () => buildRange('x');
  $('.sw-param2').onchange = () => buildRange('y');
  $('.sw-metric').onchange = () => draw(); // not draw(event): an argument means an export target
  $('.sw-run').onclick = () => {
    if (worker) { worker.terminate(); worker = null; $('.sw-msg').textContent = 'stopped'; $('.sw-run').innerHTML = '<i data-lucide="flask-conical"></i> Run sweep'; lucide.createIcons(); return; }
    try {
      if (is2D()) run2D();
      else { const { param } = selected('x'); show(param, runSweep(getScenario(), param, sweepValues(ranges.x.from, ranges.x.to, ranges.x.step))); }
    } catch (e) {
      $('.sw-msg').textContent = e.message;
    }
  };
  $('.sw-csv').onclick = () => {
    if (last.kind === 1) {
      const lines = [`${nameOf(last.param).replace('.', '_')},collisions,first_collision_s,min_gap_m,min_ttc_s`,
        ...last.rows.map((r) => [r.value, r.collisions, r.collisionTime ?? '', r.minGap ?? '', r.minTTC ?? ''].join(','))];
      onExportCSV(lines.join('\n') + '\n');
    } else {
      const g = last.grid;
      const lines = [`${nameOf(g.px).replace('.', '_')},${nameOf(g.py).replace('.', '_')},seeds,collisions_sensor,ci_sensor,collisions_eebl,ci_eebl,avoided,ci_avoided,min_gap_eebl_m`,
        ...g.cells.map((q) => [q.x, q.y, g.seeds, q.sensor.collisions.mean, q.sensor.collisions.ci, q.eebl.collisions.mean, q.eebl.collisions.ci, q.avoided.mean, q.avoided.ci, q.eebl.minGap.mean].join(','))];
      onExportCSV(lines.join('\n') + '\n');
    }
  };
  $('.sw-img').onclick = (e) => {
    onExportImage(e.currentTarget, { draw, w: 900, h: 480, name: last.kind === 1 ? 'sweep' : 'sweep-2d' }); // paper size
  };
  new ResizeObserver(() => draw()).observe(canvas);

  return { sync: syncOptions, show, show2D, draw };
}
