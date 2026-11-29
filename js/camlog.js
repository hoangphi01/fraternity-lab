// Contents of the CAM monitor (no DOM): message lines and summaries per sender and per receiver-sender pair,
// from the CAM records of a run (js/cam.js).
import { CAM_WHY, rateOf, T_GEN_CAM_MAX } from './cam.js';

const WHY_TEXT = {
  first: 'first', heading: 'heading: turned > 4°', position: 'position: moved > 4 m', speed: 'speed: changed > 0.5 m/s',
  time: 'time: T_GenCam elapsed', fixed: 'fixed rate',
};
const pad = (n, w = 2) => String(n).padStart(w, '0');
// local wall-clock time hh:mm:ss.mmm of simulation time t, when the run started at wall0 (ms)
const clock = (wall0, t) => {
  const d = new Date(wall0 + Math.round(t * 1000));
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}  `;
};
const data = (tx, i) => `speed ${tx.c.speed[i].toFixed(1)} m/s · x ${tx.c.x[i].toFixed(1)} m · accel ${tx.c.accel[i].toFixed(1)} m/s²`;

// Lines up to the current time, oldest first: sends and copies (received when they arrive, lost when sent).
// id: only lines about this vehicle; wall0: wall clock (ms) at t = 0, or null; limit: keep the last lines.
export function camLines(sim, { id = null, wall0 = null, limit = Infinity } = {}) {
  const { tx, rx } = sim.cam;
  const now = sim.time + 1e-9;
  const events = [];
  // sends, newest first, numbered per sender (CAM #n); stop after `limit` of them
  const later = new Map(); // CAMs of each sender after index i
  for (let i = tx.n - 1, kept = 0; i >= 0 && kept < limit; i--) {
    const from = tx.c.from[i];
    if (tx.c.t[i] > now) continue;
    const n = sim.cam.sent.get(from).count - (later.get(from) ?? 0);
    later.set(from, (later.get(from) ?? 0) + 1);
    if (id === null || from === id) { events.push({ t: tx.c.t[i], i, k: 0, n }); kept++; }
  }
  // copies, from the last one back; copies are stored in sending order but arrive up to latency + jitter
  // later, so the scan goes on until the sending times are that much before the oldest kept line
  const spread = sim.scenario.latency + sim.scenario.jitter;
  let oldest = Infinity;
  for (let j = rx.n - 1, kept = 0; j >= 0; j--) {
    const i = rx.c.tx[j];
    if (kept >= limit && tx.c.t[i] < oldest - spread - 1e-9) break;
    const lost = rx.c.lost[j] === 1;
    const t = lost ? tx.c.t[i] : rx.c.arrives[j];
    if (t > now || (id !== null && rx.c.to[j] !== id)) continue;
    events.push({ t, i, k: 1 + j, rx: j });
    kept++;
    if (t < oldest) oldest = t;
  }
  events.sort((a, b) => a.t - b.t || a.i - b.i || a.k - b.k);
  const xAt = (vid, t) => sim.history.x[vid]?.[Math.round(t / sim.scenario.timeStep)];
  return events.slice(Math.max(0, events.length - limit)).map((e) => {
    const head = `${wall0 === null ? '' : clock(wall0, e.t)}t=${e.t.toFixed(3)} s  `;
    if (e.rx === undefined) return `${head}V${tx.c.from[e.i]} sends CAM #${e.n} (${WHY_TEXT[CAM_WHY[tx.c.why[e.i]]]}) · ${data(tx, e.i)}`;
    const j = e.rx;
    const link = `V${tx.c.from[e.i]} → V${rx.c.to[j]}`;
    if (rx.c.lost[j] === 1) return `${head}${link}  lost`;
    const delay = rx.c.arrives[j] - tx.c.t[e.i];
    const apart = Math.abs(tx.c.x[e.i] - (xAt(rx.c.to[j], tx.c.t[e.i]) ?? tx.c.x[e.i]));
    return `${head}${link}  received${delay > 1e-9 ? ` after ${delay.toFixed(3)} s` : ''} · ${data(tx, e.i)} · ${apart.toFixed(1)} m apart`;
  });
}

// One row per receiver-sender pair with at least one copy: received, lost, measured rate (Hz), time of the
// last arrival, and a status: 'receiving', 'silent x s' (nothing for more than T_GenCamMax + latency +
// jitter) or 'nothing received'.
export function camPairs(sim, { id = null } = {}, now = sim.time) {
  const { rx } = sim.cam;
  const quiet = T_GEN_CAM_MAX + sim.scenario.latency + sim.scenario.jitter;
  const rows = [];
  for (const p of sim.cam.pairs.values()) {
    if (id !== null && p.to !== id && p.from !== id) continue;
    const last = p.lastRx >= 0 ? rx.c.arrives[p.lastRx] : null;
    const rate = rateOf(p.recent);
    const gap = last === null ? null : now - last;
    rows.push({
      to: p.to, from: p.from, received: p.received, lost: p.lost, last,
      rate: rate === null ? null : Number(rate.toFixed(1)),
      status: last === null ? 'nothing received' : gap > quiet + 1e-9 ? `silent ${gap.toFixed(1)} s` : 'receiving',
    });
  }
  return rows.sort((a, b) => a.to - b.to || a.from - b.from);
}

// One row per sending vehicle: CAMs sent, measured rate (Hz), why the last one was generated, when.
export function camSenders(sim) {
  const { tx } = sim.cam;
  return [...sim.cam.sent.values()].sort((a, b) => a.id - b.id).map((s) => {
    const rate = rateOf(s.recent);
    return { id: s.id, sent: s.count, rate: rate === null ? null : Number(rate.toFixed(1)), why: CAM_WHY[tx.c.why[s.lastTx]], last: tx.c.t[s.lastTx] };
  });
}

// Live V2X status of one vehicle, as lines { text, tone: 'ok' | 'muted' | 'danger' } (Properties > V2X live):
// what it sends, from whom it hears CAMs (and who went silent), which DENMs it holds.
export function liveStatus(sim, id, now = sim.time) {
  const v = sim.vehicles.find((o) => o.id === id);
  if (!v) return [];
  if (!sim.started) return [{ text: 'Setup: run the simulation to see the live V2X traffic.', tone: 'muted' }];
  if (!v.equipped) return [{ text: 'No V2X: this vehicle is not equipped.', tone: 'muted' }];
  const lines = [];
  const rate = (r) => (r === null ? '—' : `${r.toFixed(1)} Hz`);
  if (sim.scenario.cam === false) lines.push({ text: 'CAM off for the scenario', tone: 'muted' });
  else {
    if (v.sendsCam === false) lines.push({ text: 'TX  CAM off for this vehicle (it still receives)', tone: 'muted' });
    else {
      const s = camSenders(sim).find((o) => o.id === id);
      lines.push(s
        ? { text: `TX  CAM ${rate(s.rate)} · ${s.sent} sent · last ${(now - s.last).toFixed(2)} s ago (${WHY_TEXT[s.why]})`, tone: 'ok' }
        : { text: 'TX  no CAM yet', tone: 'muted' });
    }
    const xOf = (vid) => sim.vehicles.find((o) => o.id === vid)?.x;
    const heard = camPairs(sim, { id }, now).filter((p) => p.to === id);
    if (!heard.length) lines.push({ text: 'RX  no CAM received', tone: 'muted' });
    for (const p of heard) {
      const head = `RX  ← V${p.from}  `;
      if (p.status === 'receiving') {
        lines.push({ text: `${head}${rate(p.rate)} · last ${(now - p.last).toFixed(2)} s ago · ${Math.abs(xOf(p.from) - v.x).toFixed(1)} m · ${p.lost} lost`, tone: 'ok' });
      } else {
        lines.push({ text: `${head}${p.status} · ${p.received} received · ${p.lost} lost`, tone: 'danger' });
      }
    }
  }
  const denms = [...(v.denmTable?.values() ?? [])].map((e) => `${e.actionId} from V${e.actionId.split('/')[0]} (${e.state})`);
  lines.push(denms.length ? { text: `DENM  ${denms.join(' · ')}`, tone: 'ok' } : { text: 'DENM  none received', tone: 'muted' });
  return lines;
}
