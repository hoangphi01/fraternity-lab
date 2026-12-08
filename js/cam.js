// CAM generation, written from ETSI EN 302 637-2 v1.4.1 (CA basic service), clause 6.1.3 and annex C.2,
// for a vehicle ITS-S on ITS-G5. No encoding, no security, no DCC: T_GenCam_Dcc is not provided by a
// management entity, so it is T_GenCamMin (6.1.3). Also a fixed-rate model, for implementations that
// send periodically (not the standard).

export const T_GEN_CAM_MIN = 0.1;  // s, 6.1.3: the generation interval is not less than 100 ms (10 Hz)
export const T_GEN_CAM_MAX = 1;    // s, 6.1.3: and not more than 1 000 ms (1 Hz)
export const N_GEN_CAM = 3;        // 6.1.3: default and maximum value of N_GenCam
const HEADING_DELTA = 4;           // °, 6.1.3 condition 1: heading difference exceeds 4°
const POSITION_DELTA = 4;          // m, 6.1.3 condition 1: distance exceeds 4 m
const SPEED_DELTA = 0.5;           // m/s, 6.1.3 condition 1: speed difference exceeds 0,5 m/s
const EPS = 1e-9;                  // "exceeds" and "equal to or greater than" on floating-point times and distances

// opts: { mode: 'etsi' | 'fixed', check: T_CheckCamGen in s (etsi; 6.1.3: at most T_GenCamMin), rate: Hz (fixed) }
// check(t, { x, speed, heading }) returns why a CAM is generated at t ('first', 'heading', 'position',
// 'speed', 'time', 'fixed') or null. The first check generates the first CAM (model choice: the
// conditions compare with a previous CAM, and there is none yet).
export function createCamGenerator({ mode = 'etsi', check = 0.05, rate = 10 } = {}) {
  const period = mode === 'fixed' ? 1 / rate : Math.min(check, T_GEN_CAM_MIN);
  const dcc = T_GEN_CAM_MIN; // T_GenCam_Dcc when not provided (6.1.3)
  let last = null;           // the data of the last generated CAM (originating message table, C.2.3)
  let tGenCam = T_GEN_CAM_MAX; // default value of T_GenCam (6.1.3)
  let n = 0;                 // consecutive CAMs of condition 2 since the last one of condition 1

  return {
    period, // s, between two checks (T_CheckCamGen, or 1 / rate for the fixed-rate model)
    // the check instants k·period inside (t0, t1] (the T_CheckCamGen timer restarts after each check, C.2.4)
    checkTimes(t0, t1) {
      const out = [];
      for (let k = Math.max(0, Math.floor(t0 / period + EPS) + 1); k * period <= t1 + EPS; k++) out.push(k * period);
      return out;
    },
    check(t, cur) {
      const keep = (why) => { last = { t, x: cur.x, speed: cur.speed, heading: cur.heading }; return why; };
      if (!last) return keep(mode === 'fixed' ? 'fixed' : 'first');
      if (mode === 'fixed') return keep('fixed');
      const elapsed = t - last.t;
      if (elapsed + EPS < dcc) return null;
      // condition 1: dynamics; T_GenCam becomes the elapsed time
      const why = Math.abs(cur.heading - last.heading) - HEADING_DELTA > EPS ? 'heading'
        : Math.abs(cur.x - last.x) - POSITION_DELTA > EPS ? 'position'
        : Math.abs(cur.speed - last.speed) - SPEED_DELTA > EPS ? 'speed' : null;
      if (why) { tGenCam = elapsed; n = 0; return keep(why); }
      // condition 2: time; after N_GenCam such CAMs, T_GenCam returns to T_GenCamMax
      if (elapsed + EPS >= tGenCam) {
        if (tGenCam < T_GEN_CAM_MAX && ++n >= N_GEN_CAM) { tGenCam = T_GEN_CAM_MAX; n = 0; }
        return keep('time');
      }
      return null;
    },
  };
}

// ITS station model of the sender (model parameters, not from a standard). EN 302 637-2 v1.4.1 places the
// CA basic service between the data provisioning facilities, e.g. POTI for position and time (5.1, 5.3.2),
// and the networking & transport layer, to which it hands each CAM (5.3.3); it does not say how often an
// implementation samples the position or when it hands a CAM over. Rate 0 and interval 0 mean "at once".
// The time of the newest position sample at t, with samples at k / rate (Hz).
export function sampleTime(t, rate) {
  return rate > 0 ? Math.floor(t * rate + EPS) / rate : t;
}
// The hand-over time of a CAM generated at t, at the next multiple of the interval (s).
export function handoverTime(t, interval) {
  return interval > 0 ? Math.ceil(t / interval - EPS) * interval : t;
}

// Why a CAM was generated, stored as a small number in the records.
export const CAM_WHY = ['first', 'heading', 'position', 'speed', 'time', 'fixed'];
const RECENT = 6; // arrival times kept per pair (and send times per vehicle) to measure the rate

// Growable columns of numbers (Float64Array): compact for the many CAMs of a long run.
function columns(names) {
  let cap = 256;
  const c = Object.fromEntries(names.map((k) => [k, new Float64Array(cap)]));
  const col = {
    n: 0,
    c,
    push(values) {
      if (col.n === cap) {
        cap *= 2;
        for (const k of names) { const a = new Float64Array(cap); a.set(c[k]); c[k] = a; }
      }
      names.forEach((k, i) => { c[k][col.n] = values[i]; });
      return col.n++;
    },
  };
  return col;
}

const keepRecent = (list, t) => { list.push(t); if (list.length > RECENT) list.shift(); };

// Measured rate (Hz) from the last arrival or send times, or null with fewer than two.
export function rateOf(recent) {
  if (recent.length < 2) return null;
  const span = Math.max(...recent) - Math.min(...recent);
  return span > 0 ? (recent.length - 1) / span : null;
}

// Records of a run: every CAM sent (tx) and every copy to a receiver (rx), and summaries per receiver-sender
// pair and per sender. A copy counts as received when the simulation time reaches its arrival time.
// tx.t is the hand-over (transmission) time, tx.gen the generation time, tx.ref the time of the position
// sample in the CAM (generationDeltaTime: "time of the reference position", annex B.3 and B.19).
// CAMs dropped before the hand-over are in `dropped`.
export function createCamRecord() {
  const tx = columns(['t', 'from', 'x', 'speed', 'accel', 'why', 'gen', 'ref']);
  const dropped = columns(['t', 'from', 'why', 'gen', 'ref']);
  const rx = columns(['tx', 'to', 'arrives', 'lost']);
  const pairs = new Map(); // `${to}<${from}` -> { to, from, received, lost, lastRx, recent }
  const sent = new Map();  // id -> { id, count, lastTx, recent }
  let pending = [];        // rx indices not arrived yet
  const pairOf = (to, from) => {
    const key = `${to}<${from}`;
    if (!pairs.has(key)) pairs.set(key, { to, from, received: 0, lost: 0, lastRx: -1, recent: [] });
    return pairs.get(key);
  };
  return {
    tx,
    rx,
    dropped,
    pairs,
    sent,
    send(t, from, x, speed, accel, why, gen = t, ref = t) {
      const i = tx.push([t, from, x, speed, accel, CAM_WHY.indexOf(why), gen, ref]);
      if (!sent.has(from)) sent.set(from, { id: from, count: 0, lastTx: -1, recent: [] });
      const s = sent.get(from);
      s.count++;
      s.lastTx = i;
      keepRecent(s.recent, t);
      return i;
    },
    drop(t, from, why, gen, ref) {
      return dropped.push([t, from, CAM_WHY.indexOf(why), gen, ref]);
    },
    receive(i, to, arrives, lost) {
      const j = rx.push([i, to, arrives, lost ? 1 : 0]);
      if (lost) pairOf(to, tx.c.from[i]).lost++;
      else pending.push(j);
      return j;
    },
    deliver(now) {
      const still = [];
      for (const j of pending) {
        if (rx.c.arrives[j] > now + 1e-9) { still.push(j); continue; }
        const p = pairOf(rx.c.to[j], tx.c.from[rx.c.tx[j]]);
        p.received++;
        p.lastRx = j;
        keepRecent(p.recent, rx.c.arrives[j]);
      }
      pending = still;
    },
  };
}
