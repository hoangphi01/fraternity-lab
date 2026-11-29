// Tests of the channel model for EEBL warnings: latency, jitter, loss, seeded random numbers.
import assert from 'node:assert/strict';
const base = new URL('../js/', import.meta.url).href;
const { Simulation } = await import(base + 'sim.js');
const { EventLog } = await import(base + 'log.js');
const { mulberry32 } = await import(base + 'random.js');
const { EXAMPLES } = await import(base + 'examples.js');
const { compareModes } = await import(base + 'compare.js');

const ex = () => structuredClone(EXAMPLES.find((e) => e.name.startsWith('EEBL: emergency brake')).scenario);
const runSc = (sc) => { const r = new Simulation(sc, new EventLog()); for (let i = 0; i < 200000 && !r.finished && r.time < 300; i++) r.step(); return r; };
const starts = (r) => r.vehicles.map((v) => (v.brakeStart === undefined ? null : Number(v.brakeStart.toFixed(6))));

// PRNG: deterministic, in [0, 1), roughly uniform
const a = mulberry32(42); const b = mulberry32(42);
const xs = Array.from({ length: 10000 }, () => a());
assert.deepEqual(xs.slice(0, 5), Array.from({ length: 5 }, () => b()));
assert.ok(xs.every((x) => x >= 0 && x < 1));
const mean = xs.reduce((s, x) => s + x, 0) / xs.length;
assert.ok(Math.abs(mean - 0.5) < 0.01, `mean ${mean}`); // std of the mean = 0.29 / 100 = 0.003

// no latency, no loss: the same as before the channel existed
assert.deepEqual(starts(runSc(ex())), [1, 2, 2, 2, 2]);
assert.equal(compareModes(ex()).verdict, 'EEBL reduces collisions from 4 to 1');

// fixed latency 0.3 s: EEBL reactions at 1 + 0.3 + 1; V2 still reacts to the brake lights at 2
{
  const sc = ex(); sc.latency = 0.3;
  assert.deepEqual(starts(runSc(sc)), [1, 2, 2.3, 2.3, 2.3]);
}

// latency longer than the brake-light chain: the brake lights win for V3 (3.0 < 1 + 1.5 + 1)
{
  const sc = ex(); sc.latency = 1.5;
  assert.deepEqual(starts(runSc(sc)), [1, 2, 3, 3.5, 3.5]);
}

// total loss: only brake lights, like sensor only
{
  const sc = ex(); sc.loss = 1;
  const r = runSc(sc);
  assert.deepEqual(starts(r), [1, 2, 3, 4, 5]);
  assert.equal(r.collisions.length, 4);
}

// jitter and partial loss: same seed, same run; the stamp of the scenario includes the seed
{
  const sc = ex(); sc.jitter = 0.4; sc.loss = 0.5; sc.seed = 7;
  assert.deepEqual(starts(runSc(sc)), starts(runSc(structuredClone(sc))));
  const runs = [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => JSON.stringify(starts(runSc({ ...structuredClone(sc), seed }))));
  assert.ok(new Set(runs).size > 1, 'different seeds can give different runs');
}

console.log('all channel tests passed');
