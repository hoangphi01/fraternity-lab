// Results view: summary of the run (collisions, min gap, min TTC) and a table per vehicle.
// Computed only when shown and not running, so it costs nothing during playback.
import { computeMetrics } from '../metrics.js';

const f1 = (v) => (v === null || v === undefined ? '—' : v.toFixed(1));
const f2 = (v) => (v === null || v === undefined ? '—' : v.toFixed(2));

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function table(head, rows) {
  const t = el('table', 'data');
  const tr = el('tr');
  for (const h of head) tr.appendChild(el('th', null, h));
  t.appendChild(el('thead')).appendChild(tr);
  const body = t.appendChild(el('tbody'));
  for (const r of rows) {
    const row = body.appendChild(el('tr'));
    for (const c of r) row.appendChild(el('td', null, c));
  }
  return t;
}

export function createResults(root, { getSim, isPlaying, getStamp }) {
  let builtKey = null;

  function render() {
    const sim = getSim();
    const key = isPlaying() ? 'playing' : `${sim.time}|${sim.vehicles.length}|${sim.started}`;
    if (key === builtKey) return;
    builtKey = key;
    root.innerHTML = '';
    if (!sim.started) { root.appendChild(el('p', 'hint', 'Run or step the scenario to see results.')); return; }
    if (isPlaying()) { root.appendChild(el('p', 'hint', 'Running… results are shown when the run is paused or finished.')); return; }

    const m = computeMetrics(sim);
    root.appendChild(el('p', 'stamp', getStamp()));
    const stats = root.appendChild(el('div', 'stats'));
    const stat = (label, value, sub, danger) => {
      const s = stats.appendChild(el('div', 'stat' + (danger ? ' danger' : '')));
      s.appendChild(el('div', 'stat-label', label));
      s.appendChild(el('div', 'stat-value', value));
      s.appendChild(el('div', 'stat-sub', sub || ''));
    };
    stat('Simulated time', `${f2(m.time)} s`, sim.finished ? 'finished' : 'paused');
    stat('Collisions', String(m.collisions.length), m.collisions.length ? `first at ${f2(m.collisions[0].t)} s` : 'none', m.collisions.length > 0);
    stat('Min gap', m.minGap ? `${f1(m.minGap.value)} m` : '—', m.minGap ? `V${m.minGap.follower} → V${m.minGap.lead} at ${f2(m.minGap.t)} s` : 'needs 2 vehicles');
    stat('Min TTC', m.minTTC ? `${f2(m.minTTC.value)} s` : '—', m.minTTC ? `V${m.minTTC.follower} → V${m.minTTC.lead} at ${f2(m.minTTC.t)} s` : 'no vehicle closing in');

    if (m.collisions.length) {
      root.appendChild(el('h3', null, 'Collisions'));
      root.appendChild(table(['t (s)', 'Follower', 'Vehicle ahead', 'Closing speed (m/s)'],
        m.collisions.map((c) => [f2(c.t), `V${c.follower}`, `V${c.lead}`, f1(c.closing)])));
    }
    root.appendChild(el('h3', null, 'Vehicles'));
    root.appendChild(table(['Vehicle', 'Start x (m)', 'End x (m)', 'End speed (m/s)', 'Max speed (m/s)', 'Crashed at (s)'],
      [...m.vehicles].sort((a, b) => a.id - b.id).map((v) => [`V${v.id}`, f1(v.startX), f1(v.endX), f1(v.endSpeed), f1(v.maxSpeed), f2(v.crashedAt)])));
    root.appendChild(el('p', 'hint', 'Gap: front of a follower to the rear of the vehicle ahead. TTC: gap / closing speed, while the follower is faster.'));
  }

  return { render, invalidate() { builtKey = null; } };
}
