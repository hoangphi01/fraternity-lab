// Tests of CAMs inside the simulation: who sends when, who receives, the channel, and that the EEBL
// results do not change.
import assert from 'node:assert/strict';
const base = new URL('../js/', import.meta.url).href;
const { Simulation } = await import(base + 'sim.js');
const { EventLog } = await import(base + 'log.js');
const { EXAMPLES } = await import(base + 'examples.js');
const { CAM_WHY, rateOf } = await import(base + 'cam.js');

const ex = () => structuredClone(EXAMPLES.find((e) => e.name.startsWith('EEBL: emergency brake')).scenario);
const runTo = (sc, t) => { const s = new Simulation(sc, new EventLog()); while (!s.finished && s.time < t - 1e-9) s.step(); return s; };
const sentBy = (sim, id) => {
  const out = [];
  for (let i = 0; i < sim.cam.tx.n; i++) if (sim.cam.tx.c.from[i] === id) out.push([Number(sim.cam.tx.c.t[i].toFixed(6)), CAM_WHY[sim.cam.tx.c.why[i]]]);
  return out;
};

// V1 at 20 m/s (T_CheckCamGen 0.05 s): 0, 0.25, 0.5, 0.75, 1.0 by position; V1 brakes at 1 s (6 m/s²):
// at 1.1 s the speed is 19.4 m/s, 0.6 m/s less than in the CAM of 1.0 s -> a CAM by speed
let sim = runTo(ex(), 1.2);
assert.deepEqual(sentBy(sim, 1).slice(0, 6), [[0, 'first'], [0.25, 'position'], [0.5, 'position'], [0.75, 'position'], [1, 'position'], [1.1, 'speed']]);

// single hop to every equipped vehicle within range D, ahead and behind: V1's first CAM reaches V2..V5,
// and V5's first CAM reaches V1..V4 (all within 300 m)
const rxOf = (sim, txIndex) => { const to = []; for (let j = 0; j < sim.cam.rx.n; j++) if (sim.cam.rx.c.tx[j] === txIndex) to.push(sim.cam.rx.c.to[j]); return to.sort(); };
const firstOf = (sim, id) => { for (let i = 0; i < sim.cam.tx.n; i++) if (sim.cam.tx.c.from[i] === id) return i; return -1; };
assert.deepEqual(rxOf(sim, firstOf(sim, 1)), [2, 3, 4, 5]);
assert.deepEqual(rxOf(sim, firstOf(sim, 5)), [1, 2, 3, 4]);

// pair summary at 1.0 s (no latency): V2 got V1's CAMs of 0, 0.25, 0.5, 0.75, 1.0 -> 5 received, 4 Hz
sim = runTo(ex(), 1.0);
const p = sim.cam.pairs.get('2<1');
assert.equal(p.received, 5);
assert.equal(p.lost, 0);
assert.ok(Math.abs(rateOf(p.recent) - 4) < 1e-9);
assert.equal(sim.cam.sent.get(1).count, 5);

// latency 0.1 s: at 1.0 s the CAM of 1.0 s has not arrived yet
let sc = ex(); sc.latency = 0.1;
assert.equal(runTo(sc, 1.0).cam.pairs.get('2<1').received, 4);

// loss 1: every copy lost, nothing received
sc = ex(); sc.loss = 1;
sim = runTo(sc, 1.0);
assert.equal(sim.cam.pairs.get('2<1').received, 0);
assert.equal(sim.cam.pairs.get('2<1').lost, 5);

// a vehicle without V2X neither sends nor receives
sc = ex(); sc.vehicles[2].equipped = false;
sim = runTo(sc, 1.0);
assert.equal(sentBy(sim, 3).length, 0);
assert.equal(rxOf(sim, firstOf(sim, 1)).includes(3), false);

// fixed rate 10 Hz: 11 CAMs from 0 to 1.0 s
sc = ex(); sc.camMode = 'fixed'; sc.camRate = 10;
assert.equal(sentBy(runTo(sc, 1.0), 1).length, 11);

// CAMs have their own random numbers: with loss and jitter, the DENM traffic is the same as with CAMs
// sent at another rate (a different number of CAM draws)
const denm = (sc) => { const s = runTo(sc, 5); return JSON.stringify(s.messages); };
const a = ex(); a.loss = 0.3; a.jitter = 0.2;
const b = structuredClone(a); b.camMode = 'fixed'; b.camRate = 10;
assert.equal(denm(a), denm(b));

// a stopped vehicle keeps sending at 1 Hz (T_GenCamMax)
sim = runTo(ex(), 9);
const v1 = sentBy(sim, 1).filter(([t]) => t >= 6);
assert.deepEqual(v1.map(([, w]) => w), v1.map(() => 'time'));
// CAM off for the scenario: nothing sent or received
sc = ex(); sc.cam = false;
sim = runTo(sc, 1.0);
assert.equal(sim.cam.tx.n, 0);
assert.equal(sim.cam.rx.n, 0);

// one vehicle does not send CAMs (Sends CAM off) but still receives them
sc = ex(); sc.vehicles[2].sendsCam = false;
sim = runTo(sc, 1.0);
assert.equal(sentBy(sim, 3).length, 0);
assert.equal(rxOf(sim, firstOf(sim, 1)).includes(3), true);

// per-vehicle override: V1 at a fixed 10 Hz, the others by ETSI 6.1.3 (4 Hz at 20 m/s);
// the records stay in time order (the viewport searches them by time)
sc = ex(); sc.vehicles[0].camMode = 'fixed'; sc.vehicles[0].camRate = 10;
sim = runTo(sc, 1.0);
assert.equal(sentBy(sim, 1).length, 11);
assert.deepEqual(sentBy(sim, 2).map(([t]) => t), [0, 0.25, 0.5, 0.75, 1]);
for (let i = 1; i < sim.cam.tx.n; i++) assert.ok(sim.cam.tx.c.t[i] >= sim.cam.tx.c.t[i - 1]);
// 'default' follows the scenario
sc = ex(); sc.camMode = 'fixed'; sc.camRate = 5; sc.vehicles[1].camMode = 'etsi';
sim = runTo(sc, 1.0);
assert.equal(sentBy(sim, 1).length, 6);
assert.equal(sentBy(sim, 2).length, 5);
console.log('all camsim tests passed');
