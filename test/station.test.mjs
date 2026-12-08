// Tests of the ITS station model of the CAM sender (model parameters, not from a standard): position samples
// (POTI), hand-over to the networking & transport layer, lifetime of a waiting CAM. The CAM generation rules
// are those of EN 302 637-2 v1.4.1, clause 6.1.3; expected values are written from the clause text.
import assert from 'node:assert/strict';
const base = new URL('../js/', import.meta.url).href;
const { Simulation } = await import(base + 'sim.js');
const { EventLog } = await import(base + 'log.js');
const { EXAMPLES } = await import(base + 'examples.js');
const { CAM_WHY } = await import(base + 'cam.js');
const { stationTrace } = await import(base + 'station.js');

const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;
const runTo = (sc, t) => { const s = new Simulation(sc, new EventLog()); while (!s.finished && s.time < t - 1e-9) s.step(); return s; };

// V1 at a constant 10 m/s, V2 50 m ahead (a receiver). T_CheckCamGen 0.1 s, POTI 3 Hz (samples at k/3 s,
// 3.33 m apart), hand-over every 0.25 s, a waiting CAM is dropped when it is older than 0.1 s.
const scenario = (timeStep) => ({
  roadLength: 500, timeStep, range: 300, camCheck: 0.1, potiRate: 3, handover: 0.25, camLifetime: 0.1,
  vehicles: [{ id: 1, x: 0, speed: 10, targetSpeed: 10 }, { id: 2, x: 50, speed: 10, targetSpeed: 10 }],
});

// Expected, from 6.1.3 ("elapsed" since the last CAM generation, on the check instants k · 0.1 s), with the
// CAM content from the newest sample, and no check while the sample is the one of the last CAM:
//   0.0 s: first CAM, sample 0
//   0.7 s: sample 2/3 s, 6.67 m since the last CAM (> 4 m): condition 1, T_GenCam = 0.7 s
//          (0.4 s: sample 1/3 s, 3.33 m, elapsed 0.4 s < T_GenCam = 1 s: none)
//   1.4 s: sample 4/3 s, 6.67 m (1.0 s: sample 1 s, 3.33 m, elapsed 0.3 s < 0.7 s: none)
//   2.0 s: sample 2 s, 6.67 m (1.7 s: sample 5/3 s, 3.33 m, elapsed 0.3 s: none)
// Hand-over at the next multiple of 0.25 s: 0, 0.75, 1.5, 2.0 s; ages (hand-over - sample) 0, 1/12, 1/6, 0 s:
// the CAM of 1.4 s waits longer than 0.1 s and is dropped.
const GEN = [[0, 0, 'first'], [0.7, 2 / 3, 'position'], [1.4, 4 / 3, 'position'], [2.0, 2, 'position']];
const SENT = [[0, 0, 0], [0.75, 0.7, 2 / 3], [2.0, 2.0, 2]]; // [hand-over, generation, sample]

for (const dt of [0.05, 0.3, 0.07]) {
  const sim = runTo(scenario(dt), 2.05);
  const { tx, dropped } = sim.cam;
  const sent = [];
  for (let i = 0; i < tx.n; i++) if (tx.c.from[i] === 1) sent.push(i);
  assert.equal(sent.length, SENT.length, `dt ${dt}: CAMs sent by V1`);
  sent.forEach((i, k) => {
    const [t, gen, ref] = SENT[k];
    assert.ok(near(tx.c.t[i], t) && near(tx.c.gen[i], gen) && near(tx.c.ref[i], ref),
      `dt ${dt}: CAM ${k} sent ${tx.c.t[i]}, generated ${tx.c.gen[i]}, sample ${tx.c.ref[i]}`);
  });
  // the CAM carries the position of its sample: 10 m/s · 2/3 s
  assert.ok(near(tx.c.x[sent[1]], 20 / 3), `dt ${dt}: x of the sample`);
  // the dropped CAM
  const drops = [];
  for (let i = 0; i < dropped.n; i++) if (dropped.c.from[i] === 1) drops.push(i);
  assert.equal(drops.length, 1, `dt ${dt}: dropped`);
  assert.ok(near(dropped.c.gen[drops[0]], 1.4) && near(dropped.c.ref[drops[0]], 4 / 3) && near(dropped.c.t[drops[0]], 1.5),
    `dt ${dt}: dropped CAM`);
  assert.equal(CAM_WHY[dropped.c.why[drops[0]]], 'position');
  // V2 receives the CAM of 0.7 s when it is handed over (no channel latency)
  let arrival = null;
  for (let j = 0; j < sim.cam.rx.n; j++) if (sim.cam.rx.c.tx[j] === sent[1] && sim.cam.rx.c.to[j] === 2) arrival = sim.cam.rx.c.arrives[j];
  assert.ok(near(arrival, 0.75), `dt ${dt}: arrival ${arrival}`);

  // the trace of the station view
  const tr = stationTrace(sim, 1, 0, 2.05);
  assert.deepEqual(tr.generated.map((g) => [Number(g.gen.toFixed(9)), Number(g.ref.toFixed(9)), g.why]),
    GEN.map(([g, r, w]) => [Number(g.toFixed(9)), Number(r.toFixed(9)), w]), `dt ${dt}: generated`);
  assert.deepEqual(tr.generated.map((g) => g.sent), [true, true, false, true]);
  assert.equal(tr.stats.generated, 4);
  assert.equal(tr.stats.sent, 3);
  assert.equal(tr.stats.dropped, 1);
  assert.ok(near(tr.stats.maxAgeAtSend, 1 / 12), `dt ${dt}: max age at hand-over ${tr.stats.maxAgeAtSend}`);
  // POTI samples k/3 s inside [0, 2.05] and check instants k · 0.1 s
  assert.equal(tr.samples.length, 7);
  assert.equal(tr.checks.length, 21);
}

// at 0.7 s (dt 0.05) the CAM of 0.7 s is made but waits for its hand-over at 0.75 s
{
  const tr = stationTrace(runTo(scenario(0.05), 0.7), 1, 0, 0.7);
  assert.deepEqual(tr.generated.map((g) => g.sent), [true, null]);
  assert.equal(tr.stats.waiting, 1);
  assert.ok(near(tr.generated[1].t, 0.75));
}

// Default model parameters (0): the CAM is built from the state at the check instant and handed over at once,
// as before: generation, sample and hand-over times are the same, nothing is dropped, and the times of the
// EEBL example are unchanged (V1: 0, 0.25, 0.5, 0.75, 1.0 by position, 1.1 by speed; see camsim.test.mjs).
{
  const sc = structuredClone(EXAMPLES.find((e) => e.name.startsWith('EEBL: emergency brake')).scenario);
  const sim = runTo(sc, 1.2);
  const { tx } = sim.cam;
  for (let i = 0; i < tx.n; i++) assert.ok(tx.c.gen[i] === tx.c.t[i] && tx.c.ref[i] === tx.c.t[i]);
  assert.equal(sim.cam.dropped.n, 0);
  const v1 = [];
  for (let i = 0; i < tx.n; i++) if (tx.c.from[i] === 1) v1.push([Number(tx.c.t[i].toFixed(6)), CAM_WHY[tx.c.why[i]]]);
  assert.deepEqual(v1.slice(0, 6), [[0, 'first'], [0.25, 'position'], [0.5, 'position'], [0.75, 'position'], [1, 'position'], [1.1, 'speed']]);
}

console.log('station: ok');
