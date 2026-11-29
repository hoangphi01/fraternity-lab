// Tests of CAM generation (ETSI EN 302 637-2 v1.4.1, clause 6.1.3) and of the fixed-rate model.
import assert from 'node:assert/strict';
const base = new URL('../js/', import.meta.url).href;
const { createCamGenerator, T_GEN_CAM_MIN, T_GEN_CAM_MAX, N_GEN_CAM } = await import(base + 'cam.js');

assert.equal(T_GEN_CAM_MIN, 0.1);
assert.equal(T_GEN_CAM_MAX, 1);
assert.equal(N_GEN_CAM, 3);

// generation times of one vehicle whose dynamics are given by f(t) -> { x, speed, heading }, up to tEnd
function run(opts, f, tEnd) {
  const g = createCamGenerator(opts);
  const out = [];
  for (const t of g.checkTimes(-1, tEnd)) {
    const why = g.check(t, f(t));
    if (why) out.push([Number(t.toFixed(6)), why]);
  }
  return out;
}
const times = (r) => r.map(([t]) => t);

// constant 20 m/s, check every 0.05 s: 4 m is exceeded after 0.25 s (5 m) -> 4 Hz, by position
let r = run({ mode: 'etsi', check: 0.05 }, (t) => ({ x: 20 * t, speed: 20, heading: 0 }), 1.0);
assert.deepEqual(times(r), [0, 0.25, 0.5, 0.75, 1]);
assert.deepEqual(r.map(([, w]) => w), ['first', 'position', 'position', 'position', 'position']);

// "exceeds 4 m" is strict: check every 0.1 s, 20 m/s gives exactly 4 m at 0.2 s (no CAM), 6 m at 0.3 s
r = run({ mode: 'etsi', check: 0.1 }, (t) => ({ x: 20 * t, speed: 20, heading: 0 }), 1.0);
assert.deepEqual(times(r), [0, 0.3, 0.6, 0.9]);

// standing still: only condition 2 with T_GenCam = T_GenCamMax -> 1 Hz
r = run({ mode: 'etsi', check: 0.05 }, () => ({ x: 100, speed: 0, heading: 0 }), 3.0);
assert.deepEqual(r, [[0, 'first'], [1, 'time'], [2, 'time'], [3, 'time']]);

// fast (70 m/s): never more often than T_GenCamMin = 0.1 s (10 Hz)
r = run({ mode: 'etsi', check: 0.05 }, (t) => ({ x: 70 * t, speed: 70, heading: 0 }), 0.5);
assert.deepEqual(times(r), [0, 0.1, 0.2, 0.3, 0.4, 0.5]);

// after a dynamics trigger, T_GenCam = the elapsed time (0.25 s) is kept for N_GenCam = 3 CAMs of
// condition 2, then T_GenCam = T_GenCamMax: moves 5 m in 0.25 s, then stands still
r = run({ mode: 'etsi', check: 0.05 }, (t) => ({ x: 20 * Math.min(t, 0.25), speed: t < 0.25 ? 20 : 0, heading: 0 }), 3.0);
assert.deepEqual(r, [[0, 'first'], [0.25, 'position'], [0.5, 'time'], [0.75, 'time'], [1, 'time'], [2, 'time'], [3, 'time']]);

// speed change above 0.5 m/s (0.6 m/s after 0.1 s, almost no movement) triggers by speed; exactly 0.5 does not
// (then T_GenCam = 0.1 s is kept for N_GenCam = 3 CAMs: 0.2, 0.3, 0.4 by condition 2, then 1 s)
r = run({ mode: 'etsi', check: 0.05 }, (t) => ({ x: 0, speed: t >= 0.1 ? 0.6 : 0, heading: 0 }), 1.5);
assert.deepEqual(r, [[0, 'first'], [0.1, 'speed'], [0.2, 'time'], [0.3, 'time'], [0.4, 'time'], [1.4, 'time']]);
r = run({ mode: 'etsi', check: 0.05 }, (t) => ({ x: 0, speed: t >= 0.1 ? 0.5 : 0, heading: 0 }), 0.9);
assert.deepEqual(r, [[0, 'first']]);

// heading change above 4°
r = run({ mode: 'etsi', check: 0.05 }, (t) => ({ x: 0, speed: 0, heading: t >= 0.2 ? 4.5 : 0 }), 0.3);
assert.deepEqual(r, [[0, 'first'], [0.2, 'heading']]);

// fixed rate (model of an implementation that sends periodically): 10 Hz
r = run({ mode: 'fixed', rate: 10 }, (t) => ({ x: 20 * t, speed: 20, heading: 0 }), 0.5);
assert.deepEqual(times(r), [0, 0.1, 0.2, 0.3, 0.4, 0.5]);
assert.ok(r.every(([, w]) => w === 'fixed'));

// check times inside (t0, t1], so consecutive simulation steps never check twice
const g = createCamGenerator({ mode: 'etsi', check: 0.05 });
assert.deepEqual(g.checkTimes(0, 0.1).map((t) => Number(t.toFixed(6))), [0.05, 0.1]);
assert.deepEqual(g.checkTimes(-1, 0).map((t) => Number(t.toFixed(6))), [0]);

console.log('all cam tests passed');
