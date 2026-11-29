// Tests of the 2D sweep (grid of two parameters, both modes per cell, seeds and confidence intervals).
import assert from 'node:assert/strict';
const base = new URL('../js/', import.meta.url).href;
const { sweepGrid, MAX_GRID_RUNS } = await import(base + 'sweep2d.js');
const { compareModes } = await import(base + 'compare.js');
const { EXAMPLES } = await import(base + 'examples.js');

const ex = structuredClone(EXAMPLES.find((e) => e.name.startsWith('EEBL: emergency brake')).scenario);
const px = { target: 'scenario', key: 'latency' };
const py = { target: 'vehicle', id: 1, key: 'brakeDecel' };
const xs = [0, 1, 2];
const ys = [5, 6];
let calls = 0;
const g = sweepGrid(ex, px, xs, py, ys, { seeds: 1, onProgress: () => { calls++; } });
assert.equal(g.cells.length, 6);
assert.equal(calls, 6, 'progress after every cell');
// each cell equals compareModes on the same scenario
for (const c of g.cells) {
  const sc = structuredClone(ex); sc.latency = c.x; sc.vehicles[0].brakeDecel = c.y;
  const ref = compareModes(sc);
  assert.equal(c.sensor.collisions.mean, ref.sensor.collisions);
  assert.equal(c.eebl.collisions.mean, ref.eebl.collisions);
  assert.equal(c.avoided.mean, ref.sensor.collisions - ref.eebl.collisions);
  assert.equal(c.avoided.ci, 0, 'one seed: no interval');
}
// latency 0 with the example's lead deceleration 6: 4 vs 1 -> 3 avoided
assert.equal(g.cells.find((c) => c.x === 0 && c.y === 6).avoided.mean, 3);
assert.equal(ex.latency, 0, 'input not changed');

// seeds: without random channel effects every seed gives the same run (interval 0)
const s = sweepGrid(ex, px, [0.5], py, [6], { seeds: 5 });
assert.equal(s.cells[0].eebl.collisions.ci, 0);
// with loss, seeds differ; mean within [0, 4] and an interval >= 0
const lossy = { ...structuredClone(ex), loss: 0.5 };
const l = sweepGrid(lossy, px, [0], py, [6], { seeds: 20 });
const c = l.cells[0].eebl.collisions;
assert.ok(c.mean >= 1 && c.mean <= 4 && c.ci > 0, `mean ${c.mean} ± ${c.ci}`);

// size limit
assert.throws(() => sweepGrid(ex, px, Array.from({ length: 100 }, (_, i) => i / 100), py, Array.from({ length: 30 }, () => 6), { seeds: 1 }), new RegExp(`at most ${MAX_GRID_RUNS}`));

console.log('all 2D sweep tests passed');
