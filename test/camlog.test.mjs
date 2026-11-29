// Tests of the CAM monitor contents: message lines (send, receive, lost) and the per-pair summary.
import assert from 'node:assert/strict';
const base = new URL('../js/', import.meta.url).href;
const { Simulation } = await import(base + 'sim.js');
const { EventLog } = await import(base + 'log.js');
const { EXAMPLES } = await import(base + 'examples.js');
const { camLines, camPairs, camSenders, liveStatus } = await import(base + 'camlog.js');

const ex = () => structuredClone(EXAMPLES.find((e) => e.name.startsWith('EEBL: emergency brake')).scenario);
const runTo = (sc, t) => { const s = new Simulation(sc, new EventLog()); while (!s.finished && s.time < t - 1e-9) s.step(); return s; };

// lines at 0.25 s, only V2: V2's own CAMs and what V2 receives; wall clock 12:00:00.000 at t = 0
let sim = runTo(ex(), 0.25);
const wall0 = new Date(2026, 10, 29, 12, 0, 0, 0).getTime();
let lines = camLines(sim, { id: 2, wall0 });
assert.equal(lines[0], '12:00:00.000  t=0.000 s  V1 → V2  received · speed 20.0 m/s · x 250.0 m · accel 0.0 m/s² · 22.0 m apart');
assert.ok(lines.includes('12:00:00.000  t=0.000 s  V2 sends CAM #1 (first) · speed 20.0 m/s · x 228.0 m · accel 0.0 m/s²'));
assert.ok(lines.includes('12:00:00.250  t=0.250 s  V2 sends CAM #2 (position: moved > 4 m) · speed 20.0 m/s · x 233.0 m · accel 0.0 m/s²'));
// only lines about V2 (sent by V2 or received by V2)
assert.ok(lines.every((l) => / V2 sends | → V2 /.test(l)));
// all vehicles: 5 sends at 0 s and 5 × 4 copies, at 0 s and at 0.25 s
assert.equal(camLines(sim, { wall0 }).length, 2 * (5 + 20));
// without a wall clock (no run started in the page): time of the simulation only
assert.ok(camLines(sim, { id: 2 })[0].startsWith('t=0.000 s  V1 → V2'));
// limit: the last lines only
assert.equal(camLines(sim, { limit: 3 }).length, 3);

// lost copies
let sc = ex(); sc.loss = 1;
sim = runTo(sc, 0.05); // the CAMs of t = 0 are made by the first step
assert.ok(camLines(sim, { id: 2 }).includes('t=0.000 s  V1 → V2  lost'));

// latency: a copy is listed when it arrives, with the latency
sc = ex(); sc.latency = 0.1;
sim = runTo(sc, 0.05);
assert.equal(camLines(sim, { id: 2 }).filter((l) => l.includes('→ V2')).length, 0);
sim = runTo(sc, 0.1);
assert.ok(camLines(sim, { id: 2 }).includes('t=0.100 s  V1 → V2  received after 0.100 s · speed 20.0 m/s · x 250.0 m · accel 0.0 m/s² · 22.0 m apart'));

// pairs at 1.0 s: V2 ← V1 received 5, 4.0 Hz, last at 1.0 s, receiving
sim = runTo(ex(), 1.0);
const p = camPairs(sim, { id: 2 }).find((r) => r.to === 2 && r.from === 1);
assert.deepEqual({ received: p.received, lost: p.lost, rate: p.rate, last: p.last, status: p.status }, { received: 5, lost: 0, rate: 4, last: 1, status: 'receiving' });
assert.ok(camPairs(sim, { id: 2 }).every((r) => r.to === 2 || r.from === 2));
// senders: V1 sent 5 CAMs, 4.0 Hz, last by position
const s1 = camSenders(sim).find((r) => r.id === 1);
assert.deepEqual({ sent: s1.sent, rate: s1.rate, why: s1.why }, { sent: 5, rate: 4, why: 'position' });

// a pair that stops hearing: V5 leaves the range of V1 (range 10 m, V5 is 88 m behind) -> never heard
sc = ex(); sc.range = 10;
sim = runTo(sc, 1.0);
assert.equal(camPairs(sim, {}).some((r) => r.to === 5 && r.from === 1), false);
// silence: more than T_GenCamMax (1 s) + latency + jitter since the last CAM of a pair
sc = ex(); sc.loss = 0;
sim = runTo(sc, 1.0);
const silent = camPairs(sim, {}, 2.3).find((r) => r.to === 2 && r.from === 1); // asked as if it were 2.3 s
assert.equal(silent.status, 'silent 1.3 s');
// live status of one vehicle (Properties > V2X live)
const text = (lines) => lines.map((l) => l.text);
sim = runTo(ex(), 1.0);
let live = text(liveStatus(sim, 2));
assert.equal(live[0], 'TX  CAM 4.0 Hz · 5 sent · last 0.00 s ago (position: moved > 4 m)');
assert.ok(live.includes('RX  ← V1  4.0 Hz · last 0.00 s ago · 22.0 m · 0 lost'));
assert.ok(live.includes('RX  ← V5  4.0 Hz · last 0.00 s ago · 66.0 m · 0 lost'));
assert.equal(live.at(-1), 'DENM  1/1 from V1 (ACTIVE)');
// silence is marked
const silentLine = liveStatus(sim, 2, 2.3).find((l) => l.text.startsWith('RX  ← V1'));
assert.equal(silentLine.text, 'RX  ← V1  silent 1.3 s · 5 received · 0 lost');
assert.equal(silentLine.tone, 'danger');
// before the run, without V2X, with CAM off
assert.deepEqual(text(liveStatus(new Simulation(ex(), new EventLog()), 2)), ['Setup: run the simulation to see the live V2X traffic.']);
sc = ex(); sc.vehicles[1].equipped = false;
assert.deepEqual(text(liveStatus(runTo(sc, 0.5), 2)), ['No V2X: this vehicle is not equipped.']);
sc = ex(); sc.cam = false;
assert.equal(text(liveStatus(runTo(sc, 0.5), 2))[0], 'CAM off for the scenario');
sc = ex(); sc.vehicles[1].sendsCam = false;
assert.equal(text(liveStatus(runTo(sc, 0.5), 2))[0], 'TX  CAM off for this vehicle (it still receives)');
console.log('all camlog tests passed');
