// Inside the ITS station of one CAM sender: what happened between position sample, CAM generation, hand-over
// to the networking & transport layer and reception, for the Station tab (pure: reads the run, changes nothing).
// The blocks follow EN 302 637-2 v1.4.1, clauses 5.1 to 5.3; the timing between them is the ITS station
// model of the scenario (potiRate, handover, camLifetime: model parameters, not from a standard).
import { CAM_WHY, sampleTime } from './cam.js';

const EPS = 1e-9;
const MAX_WAIT = 1; // s, the largest hand-over interval of the parameters: a CAM leaves at most this after it is made

// first index i < n with a[i] >= value (a sorted ascending)
function lower(a, n, value) {
  let lo = 0;
  let hi = n;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (a[mid] < value) lo = mid + 1; else hi = mid; }
  return lo;
}

// Everything of sender `id` inside [from, to] (s), clipped to the simulated time:
// samples: position sample times; checks: CAM check instants; generated: one entry per generated CAM
// { gen, ref, t, why, sent (true, false: dropped, null: waiting), x, speed, rx: [{ to, arrives, lost }] } in
// generation order; stats over them.
export function stationTrace(sim, id, from, to) {
  const sc = sim.scenario;
  const end = Math.min(to, sim.time);
  const v = sim.vehicles.find((u) => u.id === id);
  const rate = sc.potiRate ?? 0;
  const samples = [];
  if (rate > 0 && v?.camGen) {
    for (let k = Math.ceil(from * rate - EPS); k / rate <= end + EPS; k++) samples.push(sampleTime(k / rate, rate));
  }
  const checks = v?.camGen ? v.camGen.checkTimes(from - EPS - v.camGen.period, end).filter((t) => t >= from - EPS) : [];

  const { tx, rx, dropped } = sim.cam;
  const generated = [];
  // tx is in hand-over order and a CAM is handed over after it is made, so the window starts at `from`;
  // the copies of CAM i are the rx entries with rx.tx === i, stored together in tx order
  for (let i = lower(tx.c.t, tx.n, from - EPS); i < tx.n && tx.c.t[i] <= end + MAX_WAIT + EPS; i++) {
    if (tx.c.from[i] !== id || tx.c.gen[i] < from - EPS || tx.c.gen[i] > end + EPS) continue;
    const copies = [];
    for (let j = lower(rx.c.tx, rx.n, i); j < rx.n && rx.c.tx[j] === i; j++) {
      copies.push({ to: rx.c.to[j], arrives: rx.c.arrives[j], lost: rx.c.lost[j] === 1 });
    }
    generated.push({ gen: tx.c.gen[i], ref: tx.c.ref[i], t: tx.c.t[i], why: CAM_WHY[tx.c.why[i]], sent: true,
      x: tx.c.x[i], speed: tx.c.speed[i], rx: copies });
  }
  for (let i = 0; i < dropped.n; i++) {
    if (dropped.c.from[i] !== id || dropped.c.gen[i] < from - EPS || dropped.c.gen[i] > end + EPS) continue;
    generated.push({ gen: dropped.c.gen[i], ref: dropped.c.ref[i], t: dropped.c.t[i], why: CAM_WHY[dropped.c.why[i]],
      sent: false, x: null, speed: null, rx: [] });
  }
  // generated but still waiting for the hand-over (sent: null)
  for (const q of sim.camQueue ?? []) {
    if (q.v.id !== id || q.gen < from - EPS || q.gen > end + EPS) continue;
    generated.push({ gen: q.gen, ref: q.ref, t: q.t, why: q.why, sent: null, x: q.x, speed: q.speed, rx: [] });
  }
  generated.sort((a, b) => a.gen - b.gen);

  const sent = generated.filter((g) => g.sent === true);
  const ages = sent.map((g) => g.t - g.ref); // s, from the position sample to the hand-over
  const arrivals = sent.flatMap((g) => g.rx.filter((c) => !c.lost && c.arrives <= sim.time + EPS).map((c) => c.arrives - g.ref));
  const mean = (a) => (a.length ? a.reduce((p, q) => p + q, 0) / a.length : null);
  return {
    samples,
    checks,
    generated,
    stats: {
      generated: generated.length,
      sent: sent.length,
      dropped: generated.filter((g) => g.sent === false).length,
      waiting: generated.filter((g) => g.sent === null).length,
      meanAgeAtSend: mean(ages),
      maxAgeAtSend: ages.length ? Math.max(...ages) : null,
      meanAgeAtArrival: mean(arrivals), // s, from the position sample to the reception
      maxAgeAtArrival: arrivals.length ? Math.max(...arrivals) : null,
    },
  };
}
