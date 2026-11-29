// Tests of the run metrics (min gap, min TTC, collisions), the CSV export and the parameter sweep.
import assert from 'node:assert/strict';
const base = new URL('../js/', import.meta.url).href;
const { Simulation } = await import(base + 'sim.js');
const { EventLog } = await import(base + 'log.js');
const { computeMetrics, toCSV } = await import(base + 'metrics.js');
const { runSweep, sweepValues } = await import(base + 'sweep.js');

const runToEnd = (sc) => { const s = new Simulation(sc, new EventLog()); for (let i = 0; i < 20000 && !s.finished; i++) s.step(); return s; };

// two vehicles, follower 10 m/s faster: gap 45.1 m closes linearly
const sc = { roadLength: 1000, timeStep: 0.05, range: 300,
  vehicles: [{ id: 1, x: 100, speed: 10, targetSpeed: 10, accel: 2 }, { id: 2, x: 50, speed: 20, targetSpeed: 20, accel: 2 }] };
const m = computeMetrics(runToEnd(sc));
assert.equal(m.collisions.length, 1);
assert.deepEqual([m.collisions[0].follower, m.collisions[0].lead], [2, 1]);
// TTC = gap / closing speed: at t = 0 it is 45.1 / 10 = 4.51 s and it falls to 0 at the collision
assert.ok(Math.abs(m.minGap.value) < 1e-9 && m.minGap.follower === 2, `min gap ${m.minGap.value}`);
assert.ok(Math.abs(m.minGap.t - m.collisions[0].t) < 1e-9, 'min gap 0 is reported at the contact time');
assert.ok(m.minTTC.value < 0.06, `min TTC ${m.minTTC.value}`);
assert.equal(m.vehicles.find((v) => v.id === 2).maxSpeed, 20);

// no closing speed -> no TTC; gap stays constant
const safe = computeMetrics(runToEnd({ ...sc, vehicles: [{ id: 1, x: 100, speed: 20, targetSpeed: 20, accel: 2 }, { id: 2, x: 50, speed: 20, targetSpeed: 20, accel: 2 }] }));
assert.equal(safe.collisions.length, 0);
assert.equal(safe.minTTC, null);
assert.ok(Math.abs(safe.minGap.value - 45.1) < 1e-9);

// CSV: header and one row per sample
const sim = runToEnd(sc);
const csv = toCSV(sim).trim().split('\n');
assert.equal(csv[0], 't_s,V1_x_m,V1_v_mps,V2_x_m,V2_v_mps');
assert.equal(csv.length, sim.history.t.length + 1);
assert.equal(csv[1], '0.000,100.000,10.000,50.000,20.000');

// sweep values: inclusive, no floating-point drift
assert.deepEqual(sweepValues(20, 22, 0.5), [20, 20.5, 21, 21.5, 22]);
assert.deepEqual(sweepValues(0.1, 0.3, 0.1), [0.1, 0.2, 0.3]);
assert.deepEqual(sweepValues(0, 1, 0.25), [0, 0.25, 0.5, 0.75, 1]);
assert.throws(() => sweepValues(0, 1000, 1), /at most/);

// sweep: follower target speed 10..20; equal speed is safe, faster collides
const rows = runSweep(sc, { target: 'vehicle', id: 2, key: 'targetSpeed' }, [10, 15, 20]);
assert.deepEqual(rows.map((r) => r.collided), [false, true, true]);
assert.deepEqual(rows.map((r) => r.collisions), [0, 1, 1], 'number of collisions per run');
assert.ok(rows[2].collisionTime < rows[1].collisionTime, 'faster follower collides earlier');
assert.equal(sc.vehicles[1].targetSpeed, 20, 'the sweep does not change the input scenario');

console.log('all metrics tests passed');
