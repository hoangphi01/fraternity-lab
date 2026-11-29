// Results view: summary of the run (collisions, min gap, min TTC) and a table per vehicle.
// Computed only when shown and not running, so it costs nothing during playback.
import { computeMetrics } from '../metrics.js';
import { compareModes } from '../compare.js';
import { scenarioId } from '../stamp.js';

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

export function createResults(root, { getSim, getScenario, isPlaying, getStamp, getRecording }) {
  let builtKey = null;
  let comparison = null; // { id, result } for the setup it was computed from

  // Recorded run vs the model scenario derived from it (cross-check), and the what-if comparison
  let recCache = null;
  function recordingCard(rec) {
    if (!recCache || recCache.id !== rec.id) recCache = { id: rec.id, c: rec.compare() };
    const { recorded, model, whatIf } = recCache.c;
    const box = el('div', 'compare');
    box.appendChild(el('div', 'prop-title', `Recorded run vs model · ${rec.name}`));
    box.appendChild(table(['', 'Recorded', 'Model (derived)'], [
      ['Collision or contact', recorded.collision ? 'yes' : 'no', model.collisions ? `yes (${model.collisions})` : 'no'],
      ['First contact (s)', f2(recorded.firstContactAt), f2(model.firstCollisionAt)],
      ['Min gap (m)', f1(recorded.minGap), f1(model.minGap)],
      ['Min TTC (s)', f2(recorded.minTTC), f2(model.minTTC)],
    ]));
    box.appendChild(el('p', 'hint', `Times on the model's base (the recording minus ${rec.offset.toFixed(1)} s). The model follows each vehicle with a 10-point speed profile and the detected emergency brakes; differences of about a second come from that approximation. Recorded min gap and TTC cover the whole log.`));
    box.appendChild(el('p', 'verdict', `What if the drivers were people (reaction ${getScenario().vehicles[0]?.reactionTime ?? 1} s)? ${whatIf.verdict}.`));
    return box;
  }

  // A/B card: the setup scenario run with sensor-only drivers and with EEBL warnings
  function compareCard() {
    const box = el('div', 'compare');
    const head = box.appendChild(el('div', 'compare-head'));
    const btn = head.appendChild(el('button', 'primary'));
    btn.innerHTML = '<i data-lucide="git-compare"></i> Compare sensor-only vs EEBL';
    head.appendChild(el('span', 'hint', 'Runs the setup twice (headless). Model: brake lights of the vehicle ahead vs EEBL warnings to equipped vehicles within range D.'));
    btn.onclick = () => {
      comparison = { id: scenarioId(getScenario()), result: compareModes(getScenario()) };
      builtKey = null;
      render();
    };
    if (comparison && comparison.id === scenarioId(getScenario())) {
      const { sensor, eebl, verdict } = comparison.result;
      box.appendChild(el('p', 'verdict' + (eebl.collisions < sensor.collisions ? ' good' : ''), verdict));
      const row = (label, f) => [label, f(sensor), f(eebl)];
      box.appendChild(table(['', 'Sensor only', 'Sensor + EEBL'], [
        row('Collisions', (r) => String(r.collisions)),
        row('First collision (s)', (r) => f2(r.firstCollisionAt)),
        row('Min gap (m)', (r) => f1(r.minGap)),
        row('Min TTC (s)', (r) => f2(r.minTTC)),
      ]));
      // per vehicle: when the driver brakes in each mode, and how much earlier with EEBL
      const cause = (c) => ({ event: 'brake event', lights: 'brake lights', EEBL: 'EEBL warning' }[c] ?? '');
      const pv = comparison.result.perVehicle;
      box.appendChild(el('h3', null, 'Per vehicle'));
      box.appendChild(table(['Vehicle', 'Brakes, sensor only (s)', 'Brakes, with EEBL (s)', 'Earlier by (s)', 'Crash (sensor / EEBL)'],
        pv.map((v) => [
          `V${v.id}`,
          v.sensorBrake === null ? '—' : `${f2(v.sensorBrake)} · ${cause(v.sensorCause)}`,
          v.eeblBrake === null ? '—' : `${f2(v.eeblBrake)} · ${cause(v.eeblCause)}`,
          v.earlier === null ? '—' : v.earlier > 0 ? `${f2(v.earlier)}` : '0',
          `${v.sensorCrash ? 'yes' : 'no'} / ${v.eeblCrash ? 'yes' : 'no'}`,
        ])));
    }
    return box;
  }


  function render() {
    const sim = getSim();
    const key = isPlaying() ? 'playing' : `${sim.time}|${sim.vehicles.length}|${sim.started}|${scenarioId(getScenario())}`;
    if (key === builtKey) return;
    builtKey = key;
    root.innerHTML = '';
    const rec = getRecording && getRecording();
    if (rec) root.appendChild(recordingCard(rec));
    root.appendChild(compareCard());
    lucide.createIcons();
    if (!sim.started) { root.appendChild(el('p', 'hint', 'Run or step the scenario to see the results of this run.')); return; }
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
    const live = new Map(sim.vehicles.map((v) => [v.id, v]));
    const why = (c) => ({ event: 'brake event', lights: 'brake lights', EEBL: 'EEBL warning' }[c] ?? '—');
    root.appendChild(table(['Vehicle', 'Start x (m)', 'End x (m)', 'End speed (m/s)', 'Max speed (m/s)', 'Warned at (s)', 'Brakes at (s)', 'Cause', 'Crashed at (s)'],
      [...m.vehicles].sort((a, b) => a.id - b.id).map((v) => {
        const s = live.get(v.id);
        return [`V${v.id}`, f1(v.startX), f1(v.endX), f1(v.endSpeed), f1(v.maxSpeed), f2(s?.warnedAt), f2(s?.brakeStart), s?.brakeStart === undefined ? '—' : why(s.brakeCause), f2(v.crashedAt)];
      })));
    root.appendChild(el('p', 'hint', 'Gap: front of a follower to the rear of the vehicle ahead. TTC: gap / closing speed, while the follower is faster.'));
  }

  return { render, invalidate() { builtKey = null; } };
}
