// Recorded runs from the simulator (CSV: host_timestamp,ros_domain_id,x,y,z, one row per vehicle and sample).
// The file is read in the browser only. Each vehicle (ros_domain_id) is projected on the lane axis (the overall
// driving direction), resampled on a common time grid; speeds come from differences. The same metrics as for
// model runs are computed, and a model scenario is derived to compare recorded and modelled behaviour.
import { computeMetrics } from './metrics.js';
import { Simulation, newVehicle, SCENARIO_DEFAULTS, MAX_PROFILE_POINTS } from './sim.js';
import { SILENT_LOG } from './log.js';
import { compareModes } from './compare.js';

const HEADER = 'host_timestamp,ros_domain_id,x,y,z';
const DECEL_WINDOW = 0.5; // s, window for the deceleration from recorded speeds
const SPEED_HALF_WINDOW = 0.25; // s: speed = slope of a local linear fit (sample-time jitter makes differences noisy)
const MOVING_SPEED = 5; // m/s: the model scenario starts when every vehicle drives at least this fast

export function parsePositionsCSV(text) {
  const lines = text.trim().split(/\r?\n/);
  const first = lines[0].replace(/^\uFEFF/, '').trim();
  if (first !== HEADER) {
    if (first.startsWith('# V2X Lab')) throw new Error('This file is an export of V2X Lab (run data or a sweep), not a position log of the simulator.');
    throw new Error(`Not a position log: its first line is "${first.slice(0, 60)}", but it must be "${HEADER}".`);
  }
  // timestamps are Unix seconds (about 1.8e9): keep them relative to the first row, adding the whole
  // seconds and the fraction separately, so that differences keep sub-microsecond precision
  const tracks = {};
  let base = null;
  for (const line of lines.slice(1)) {
    const cols = line.split(',');
    const [whole, frac = '0'] = cols[0].trim().split('.');
    const [id, x, y] = cols.slice(1, 4).map(Number);
    if (base === null) base = Number(whole);
    const t = Number(whole) - base + Number(`0.${frac}`);
    if (![t, id, x, y].every(Number.isFinite)) continue;
    (tracks[id] ??= []).push({ t, x, y });
  }
  if (!Object.keys(tracks).length) throw new Error('The position log has no valid rows.');
  for (const id in tracks) tracks[id].sort((a, b) => a.t - b.t);
  return { tracks };
}

// position along the track at time t (linear interpolation, clamped at the ends)
function interp(pts, t, key) {
  if (t <= pts[0].t) return pts[0][key];
  if (t >= pts.at(-1).t) return pts.at(-1)[key];
  let lo = 0;
  let hi = pts.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (pts[mid].t <= t) lo = mid; else hi = mid; }
  const a = pts[lo];
  const b = pts[hi];
  return a[key] + ((b[key] - a[key]) * (t - a.t)) / (b.t - a.t);
}

// slope of the least-squares line through (t[i], x[i]) for i in [a, b]
function slope(t, x, a, b) {
  const n = b - a + 1;
  if (n < 2) return 0;
  let st = 0, sx = 0, stt = 0, stx = 0;
  for (let i = a; i <= b; i++) { st += t[i]; sx += x[i]; stt += t[i] * t[i]; stx += t[i] * x[i]; }
  return (n * stx - st * sx) / (n * stt - st * st);
}

export function buildRecording({ tracks }, { vehicleLength = 4.9, dt } = {}) {
  const ids = Object.keys(tracks).map(Number).sort((a, b) => a - b);
  // lane axis: the summed displacement of all vehicles (driving direction)
  let dx = 0;
  let dy = 0;
  for (const id of ids) { dx += tracks[id].at(-1).x - tracks[id][0].x; dy += tracks[id].at(-1).y - tracks[id][0].y; }
  const n = Math.hypot(dx, dy);
  const axis = n > 0 ? [dx / n, dy / n] : [1, 0];
  const normal = [-axis[1], axis[0]];
  const all = ids.flatMap((id) => tracks[id]);
  const proj = (p) => p.x * axis[0] + p.y * axis[1];
  const s0 = Math.min(...all.map(proj)); // the origin: s >= 0 everywhere
  const lats = all.map((p) => p.x * normal[0] + p.y * normal[1]).sort((a, b) => a - b);
  const latMid = lats[lats.length >> 1];
  const maxLateral = Math.max(...lats.map((l) => Math.abs(l - latMid)));
  for (const id of ids) for (const p of tracks[id]) p.s = proj(p) - s0;

  // common time grid over the span covered by every vehicle
  const start = Math.max(...ids.map((id) => tracks[id][0].t));
  const end = Math.min(...ids.map((id) => tracks[id].at(-1).t));
  const gaps = tracks[ids[0]].slice(1).map((p, i) => p.t - tracks[ids[0]][i].t).sort((a, b) => a - b);
  const step = dt ?? Math.max(0.01, Number((gaps[gaps.length >> 1] || 0.1).toFixed(3)));
  const K = Math.max(1, Math.floor((end - start) / step + 1e-9) + 1);
  const H = { t: [], x: {}, v: {} };
  for (let k = 0; k < K; k++) H.t.push(Number((k * step).toFixed(9)));
  const maxDecel = {};
  for (const id of ids) {
    const xs = H.t.map((t) => interp(tracks[id], start + t, 's'));
    const hw = Math.max(1, Math.round(SPEED_HALF_WINDOW / step));
    const vs = xs.map((_, k) => slope(H.t, xs, Math.max(0, k - hw), Math.min(K - 1, k + hw)));
    H.x[id] = xs;
    H.v[id] = vs;
    const w = Math.max(1, Math.round(DECEL_WINDOW / step));
    let md = 0;
    for (let k = 0; k + w < K; k++) md = Math.max(md, (vs[k] - vs[k + w]) / (w * step));
    maxDecel[id] = md;
  }
  const sim = {
    history: H,
    vehicles: ids.map((id) => ({ id, length: vehicleLength })),
    scenario: { roadLength: Math.max(...ids.map((id) => Math.max(...H.x[id]))) + 1 },
    collisions: [],
    minGap: null,
    time: H.t.at(-1),
  };
  return { axis, maxLateral, dt: step, start, ids, sim, metrics: computeMetrics(sim), maxDecel, vehicleLength };
}

// A model scenario from the recording. It starts when every vehicle drives at least 5 m/s (the simulator starts
// vehicles from standstill at different times); `offset` is that time in the recording. Per vehicle: position and
// speed at the start, a speed profile (up to 10 points) of the recorded speeds, and a brake event where the recorded
// deceleration first reaches hardBrake (time, and mean deceleration until it stops). Drivers do not react (mode
// none): the recording already contains what each vehicle did.
export function scenarioFromRecording(rec, { hardBrake = SCENARIO_DEFAULTS.hardBrake } = {}) {
  const H = rec.sim.history;
  const K = H.t.length;
  const w = Math.max(1, Math.round(DECEL_WINDOW / rec.dt));
  const round = (v, step) => Number((Math.round(v / step) * step).toFixed(6));
  let k0 = H.t.findIndex((_, k) => rec.ids.every((id) => H.v[id][k] >= MOVING_SPEED));
  if (k0 < 0) k0 = 0;
  const offset = H.t[k0];
  const shift = Math.min(...rec.ids.map((id) => H.x[id][k0]));
  const road = Math.min(5000, Math.ceil((rec.sim.scenario.roadLength - shift + 50) / 10) * 10); // on the 10 m step of the Length field
  const vehicles = rec.ids.map((id) => {
    const xs = H.x[id].map((x) => x - shift);
    const vs = H.v[id];
    const v0 = Math.max(0, round(vs[k0], 0.5));
    const base = { id, x: Math.round(xs[k0]), speed: v0, targetSpeed: v0, accel: 2 };
    // emergency brake: the deceleration reaches hardBrake AND the vehicle comes (nearly) to a stop with a mean
    // deceleration of at least 0.75 hardBrake; shorter dips in speed stay in the speed profile
    let kb = -1;
    for (let i = k0; i + w < K && kb < 0; i++) {
      if (!(vs[i] > 1 && (vs[i] - vs[i + w]) / (w * rec.dt) >= hardBrake)) continue;
      let stop = i;
      while (stop + 1 < K && vs[stop + 1] < vs[stop] + 0.5 && vs[stop] > 0.5) stop++;
      if (vs[stop] <= 0.5 && (vs[i] - vs[stop]) / Math.max(rec.dt, H.t[stop] - H.t[i]) >= 0.75 * hardBrake) kb = i;
    }
    const kEnd = kb >= 0 ? kb : K - 1;
    const profile = [];
    if (Math.max(...vs.slice(k0, kEnd + 1)) - Math.min(...vs.slice(k0, kEnd + 1)) > 1) {
      for (let j = 1; j <= MAX_PROFILE_POINTS; j++) {
        const i = k0 + Math.round((j * (kEnd - k0)) / MAX_PROFILE_POINTS);
        const sPos = Math.round(xs[i]);
        if (sPos > base.x && (!profile.length || sPos > profile.at(-1).s)) profile.push({ s: sPos, v: Math.max(0, round(vs[i], 0.5)) });
      }
    }
    const extra = profile.length ? { profile } : {};
    if (kb >= 0) {
      let stop = kb;
      while (stop + 1 < K && vs[stop + 1] > 0.1) stop++;
      const decel = (vs[kb] - vs[stop]) / Math.max(rec.dt, H.t[stop] - H.t[kb]);
      return newVehicle({ ...base, ...extra, brakeEvent: true, brakeAt: round(H.t[kb] - offset, 0.1), brakeDecel: Math.min(10, Math.max(1, round(decel, 0.5))) });
    }
    return newVehicle({ ...base, ...extra });
  });
  return { scenario: { roadLength: road, timeStep: 0.05, range: 300, ...SCENARIO_DEFAULTS, hardBrake, mode: 'none', vehicles }, offset };
}

// first time the recorded gap of any pair reaches 0 (interpolated between samples), or null
function firstContact(rec) {
  const H = rec.sim.history;
  const L = rec.vehicleLength;
  let prev = null;
  for (let k = 0; k < H.t.length; k++) {
    const order = [...rec.ids].sort((a, b) => H.x[b][k] - H.x[a][k]);
    let g = Infinity;
    for (let i = 0; i + 1 < order.length; i++) g = Math.min(g, H.x[order[i]][k] - L - H.x[order[i + 1]][k]);
    if (g <= 0) return prev === null ? H.t[k] : H.t[k - 1] + (prev / (prev - g)) * (H.t[k] - H.t[k - 1]);
    prev = g;
  }
  return null;
}

// recorded vs model, on the model's time base (recording time - offset)
export function compareRecording(rec, scenario, offset = 0) {
  const sim = new Simulation(scenario, SILENT_LOG);
  while (!sim.finished && sim.time < Math.max(600, rec.sim.time)) sim.step();
  const m = computeMetrics(sim);
  const contact = firstContact(rec);
  return {
    recorded: { collision: contact !== null, firstContactAt: contact === null ? null : contact - offset, minGap: rec.metrics.minGap?.value ?? null, minTTC: rec.metrics.minTTC?.value ?? null, duration: rec.sim.time },
    model: { collisions: m.collisions.length, firstCollisionAt: m.collisions[0]?.t ?? null, minGap: m.minGap?.value ?? null, minTTC: m.minTTC?.value ?? null },
    whatIf: compareModes(scenario), // the same situation with sensor-only drivers vs with EEBL
  };
}
