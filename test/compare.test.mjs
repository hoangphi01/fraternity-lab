// Tests of the sensor-only vs EEBL comparison.
import assert from 'node:assert/strict';
const base = new URL('../js/', import.meta.url).href;
const { compareModes } = await import(base + 'compare.js');
const { EXAMPLES } = await import(base + 'examples.js');

const ex = EXAMPLES.find((e) => e.name.startsWith('EEBL: emergency brake')).scenario;
const c = compareModes(ex);
assert.equal(c.sensor.collisions, 4);
assert.equal(c.eebl.collisions, 1);
assert.ok(Math.abs(c.sensor.firstCollisionAt - 4.35) < 1e-3 && Math.abs(c.eebl.firstCollisionAt - 4.35) < 1e-3);
assert.equal(c.sensor.safe, false);
assert.equal(c.eebl.safe, false);
assert.equal(c.verdict, 'EEBL reduces collisions from 4 to 1');
assert.equal(ex.mode, 'eebl', 'the input scenario is not changed');

// per vehicle: when each one brakes in both modes, why, and how much earlier with EEBL
assert.deepEqual(c.sensor.vehicles.map((v) => v.brakeStart), [1, 2, 3, 4, 5]);
assert.deepEqual(c.eebl.vehicles.map((v) => v.brakeStart), [1, 2, 2, 2, 2]);
assert.deepEqual(c.perVehicle.map((v) => v.earlier), [0, 0, 1, 2, 3]);
assert.deepEqual(c.sensor.vehicles.map((v) => v.cause), ['event', 'lights', 'lights', 'lights', 'lights']);
assert.deepEqual(c.eebl.vehicles.map((v) => v.cause), ['event', 'lights', 'EEBL', 'EEBL', 'EEBL']);
assert.deepEqual(c.perVehicle.map((v) => [v.sensorCrash, v.eeblCrash]), [[true, true], [true, true], [true, false], [true, false], [true, false]]);

// wider spacing (gap 25.1 m > 20 m): no collision in either mode
const wide = structuredClone(ex);
wide.vehicles.forEach((v, i) => { v.x = 250 - i * 30; });
const w = compareModes(wide);
assert.equal(w.sensor.collisions, 0);
assert.equal(w.eebl.collisions, 0);
// the smallest gap is V1-V2: V2 is directly behind V1, so it reacts at the same time in both modes (5.1 m)
assert.ok(Math.abs(w.sensor.minGap - 5.1) < 1e-6 && Math.abs(w.eebl.minGap - 5.1) < 1e-6);
assert.equal(w.verdict, 'No collision in either mode; same min gap (5.1 m)');

console.log('all compare tests passed');
