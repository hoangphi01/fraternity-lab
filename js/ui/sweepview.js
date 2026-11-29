// Sweep view: choose a parameter, a range and a metric; run once per value; plot and list the results.
import { PARAMS } from '../sim.js';
import { sweepValues, runSweep } from '../sweep.js';
import { createNumField } from './numfield.js';
import { normalize } from '../numbers.js';
import { drawAxes } from './plot.js';

const METRICS = [
  { key: 'collisions', label: 'Collisions', unit: 'count' },
  { key: 'minGap', label: 'Min gap', unit: 'm' },
  { key: 'minTTC', label: 'Min TTC', unit: 's' },
  { key: 'collisionTime', label: 'Collision time', unit: 's' },
];
const PAD = { l: 40, r: 16, t: 12, b: 18 };

export function createSweepView(root, { getScenario, onExportCSV }) {
  root.innerHTML = `
    <div class="sweep-form">
      <select class="sw-param" title="Parameter"></select>
      <span class="sw-range"></span>
      <select class="sw-metric" title="Metric">${METRICS.map((m) => `<option value="${m.key}">${m.label} (${m.unit})</option>`).join('')}</select>
      <button class="sw-run primary"><i data-lucide="flask-conical"></i> Run sweep</button>
      <button class="sw-csv icon-btn" title="Export sweep as .csv" disabled><i data-lucide="sheet"></i></button>
      <span class="sw-msg hint"></span>
    </div>
    <div class="sweep-body"><canvas class="sw-chart"></canvas><div class="sw-table scroll"></div></div>`;
  const $ = (s) => root.querySelector(s);
  const canvas = $('.sw-chart');
  const ctx = canvas.getContext('2d');
  let optionsKey = null;
  let range = { from: 0, to: 0, step: 1 };
  let last = null; // { param, rows }

  // parameter options: scenario keys, then every vehicle's keys
  const numeric = PARAMS.filter((p) => p.type !== 'points');
  function syncOptions() {
    const sc = getScenario();
    const key = sc.vehicles.map((v) => v.id).join(',');
    if (key === optionsKey) return;
    optionsKey = key;
    const sel = $('.sw-param');
    const prev = sel.value;
    sel.innerHTML = '';
    for (const p of numeric.filter((q) => q.target === 'scenario')) sel.add(new Option(`Scenario · ${p.label}`, `s|${p.key}`));
    for (const v of sc.vehicles) for (const p of numeric.filter((q) => q.target === 'vehicle')) sel.add(new Option(`V${v.id} · ${p.label}`, `v|${p.key}|${v.id}`));
    sel.value = [...sel.options].some((o) => o.value === prev) ? prev : `v|targetSpeed|${sc.vehicles.at(-1).id}`;
    buildRange();
  }

  function selected() {
    const [t, key, id] = $('.sw-param').value.split('|');
    const spec = numeric.find((p) => p.key === key && p.target === (t === 's' ? 'scenario' : 'vehicle'));
    const param = t === 's' ? { target: 'scenario', key } : { target: 'vehicle', id: Number(id), key };
    return { spec, param };
  }

  // from / to / step fields bounded by the parameter's range; default: current value to about twice it
  // preset: { from, to, step } of a sweep that is being shown
  function buildRange(preset) {
    const sc = getScenario();
    const { spec, param } = selected();
    const max = typeof spec.max === 'string' ? sc[spec.max] : spec.max;
    const cur = param.target === 'scenario' ? sc[param.key] : sc.vehicles.find((v) => v.id === param.id)[param.key];
    const bounds = { min: spec.min, max, step: spec.step };
    const to = normalize(Math.max(cur * 2, cur + 10 * spec.step), bounds);
    range = preset && preset.from !== undefined ? { ...preset }
      : { from: normalize(cur, bounds), to, step: normalize(Math.max(spec.step, (to - cur) / 10), bounds) };
    const box = $('.sw-range');
    box.innerHTML = '';
    for (const k of ['from', 'to', 'step']) {
      const f = createNumField({ label: k, unit: spec.unit, min: k === 'step' ? spec.step : spec.min, max, step: spec.step, value: range[k], onChange: (v) => { range[k] = v; } });
      box.appendChild(f.el);
    }
  }

  function show(param, rows) {
    last = { param, rows };
    // the form shows the parameter and range of the sweep on screen (it may come from the command window)
    syncOptions();
    $('.sw-param').value = param.target === 'scenario' ? `s|${param.key}` : `v|${param.key}|${param.id}`;
    buildRange({ from: rows[0]?.value, to: rows.at(-1)?.value, step: rows.length > 1 ? Number((rows[1].value - rows[0].value).toFixed(6)) : 1 });
    $('.sw-csv').disabled = false;
    const sc = getScenario();
    const name = param.target === 'scenario' ? param.key : `V${param.id}.${param.key}`;
    $('.sw-msg').textContent = `${rows.length} runs of ${name}; ${rows.filter((r) => r.collided).length} with a collision`;
    const t = $('.sw-table');
    t.innerHTML = '';
    const table = document.createElement('table');
    table.className = 'data';
    table.innerHTML = `<thead><tr><th></th><th>Collisions</th><th>first at (s)</th><th>Min gap (m)</th><th>Min TTC (s)</th></tr></thead>`;
    const body = table.createTBody();
    for (const r of rows) {
      const tr = body.insertRow();
      for (const v of [`${name} = ${r.value}`, String(r.collisions), r.collisionTime?.toFixed(2) ?? '—', r.minGap?.toFixed(1) ?? '—', r.minTTC?.toFixed(2) ?? '—']) tr.insertCell().textContent = v;
      if (r.collided) tr.className = 'danger';
    }
    t.appendChild(table);
    draw();
  }

  function draw() {
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width) return;
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const w = rect.width;
    const h = rect.height;
    ctx.clearRect(0, 0, w, h);
    const css = (n) => getComputedStyle(canvas).getPropertyValue(n).trim();
    const c = { grid: css('--border'), muted: css('--muted'), accent: css('--accent'), danger: css('--danger') };
    if (!last) {
      ctx.fillStyle = c.muted;
      ctx.font = '11px system-ui, sans-serif';
      ctx.fillText('Choose a parameter and a range, then Run sweep.', 12, 20);
      return;
    }
    const metric = METRICS.find((m) => m.key === $('.sw-metric').value);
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

  $('.sw-param').onchange = () => buildRange();
  $('.sw-metric').onchange = draw;
  $('.sw-run').onclick = () => {
    try {
      const { param } = selected();
      show(param, runSweep(getScenario(), param, sweepValues(range.from, range.to, range.step)));
    } catch (e) {
      $('.sw-msg').textContent = e.message;
    }
  };
  $('.sw-csv').onclick = () => {
    const name = last.param.target === 'scenario' ? last.param.key : `V${last.param.id}_${last.param.key}`;
    const lines = [`${name},collisions,first_collision_s,min_gap_m,min_ttc_s`,
      ...last.rows.map((r) => [r.value, r.collisions, r.collisionTime ?? '', r.minGap ?? '', r.minTTC ?? ''].join(','))];
    onExportCSV(lines.join('\n') + '\n');
  };
  new ResizeObserver(draw).observe(canvas);

  return { sync: syncOptions, show, draw };
}
