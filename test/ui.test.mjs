// Tests of the pure UI helpers: camera, number field rounding, parameter schema, timeline end.
import assert from 'node:assert/strict';
const base = new URL('../js/', import.meta.url).href;
const cam = await import(base + 'camera.js');
const { normalize, decimalsOf } = await import(base + 'ui/numfield.js');
const { PARAMS, defaultScenario } = await import(base + 'sim.js');
const { expectedEnd } = await import(base + 'ui/timeline.js');

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

// camera: round trip and fit
const view = { cx: 250, cy: 0, ppm: 3 };
const [sx, sy] = cam.toScreen(view, 800, 400, 100, 2);
const [wx, wy] = cam.toWorld(view, 800, 400, sx, sy);
near(wx, 100); near(wy, 2);
const fit = cam.fitView(500, 1096, 400); // (1096 - 2 * 48) / 500 = 2 px/m
near(fit.ppm, 2); near(fit.cx, 250);
near(cam.toScreen(fit, 1096, 400, 0, 0)[0], 48);   // road start at the left margin
near(cam.toScreen(fit, 1096, 400, 500, 0)[0], 1048); // road end at the right margin

// frame a span: [100, 160] m fills the width minus the margins, centred
const fs = cam.frameSpan(100, 160, 1096, 400);
near(cam.toScreen(fs, 1096, 400, 100, 0)[0], 48);
near(cam.toScreen(fs, 1096, 400, 160, 0)[0], 1048);
near(fs.cy, 0);

// zoom keeps the point under the cursor fixed
const z = cam.zoomAt(view, 800, 400, 123, 77, 2.5);
const before = cam.toWorld(view, 800, 400, 123, 77);
const after = cam.toWorld(z, 800, 400, 123, 77);
near(before[0], after[0]); near(before[1], after[1]);
near(z.ppm, 7.5);
assert.equal(cam.zoomAt(view, 800, 400, 0, 0, 1e6).ppm, cam.MAX_PPM);

// pan: dragging right by 30 px moves the world left by 30 / ppm metres
near(cam.pan(view, 30, 0).cx, 240);

// grid step: minor lines at least 12 px apart
assert.equal(cam.gridStep(3), 5);   // 5 m * 3 px/m = 15 px
assert.equal(cam.gridStep(0.5), 50);

// number field rounding and clamping, dot decimals
assert.equal(decimalsOf(0.01), 2);
assert.equal(decimalsOf(0.5), 1);
assert.equal(decimalsOf(10), 0);
assert.equal(decimalsOf(0.25), 2, 'all decimals of the step, not only the first significant one');
assert.equal(decimalsOf(0.125), 3);
assert.equal(decimalsOf(1e-7), 7);
assert.equal(normalize(0.25, { min: 0, max: 1, step: 0.25 }), 0.25);
assert.equal(normalize(0.054, { min: 0.01, max: 1, step: 0.01 }), 0.05);
assert.equal(normalize(-5, { min: 0, max: 70, step: 0.5 }), 0);
assert.equal(normalize(71, { min: 0, max: 70, step: 0.5 }), 70);
assert.equal(normalize(12.26, { min: 0, max: 70, step: 0.5 }), 12.5);

// parameter schema: every default is inside its range and on its step
const sc = defaultScenario();
for (const p of PARAMS.filter((q) => !q.type)) { // numbers only; lists, toggles and choices are checked in io.test
  const objs = p.target === 'scenario' ? [sc] : sc.vehicles;
  const max = typeof p.max === 'string' ? sc[p.max] : p.max;
  for (const o of objs) {
    assert.ok(p.key in o, `${p.key} missing`);
    assert.ok(o[p.key] >= p.min && o[p.key] <= max, `${p.key}=${o[p.key]} outside [${p.min}, ${max}]`);
    assert.equal(normalize(o[p.key], { min: p.min, max, step: p.step }), o[p.key], `${p.key} not on step`);
  }
}

// timeline end: slowest vehicle reaches the end of the road
assert.equal(expectedEnd({ roadLength: 500, vehicles: [{ x: 100, speed: 20 }, { x: 0, speed: 10 }] }), 50);
assert.equal(expectedEnd({ roadLength: 500, vehicles: [{ x: 100, speed: 0 }] }), 60);

console.log('all ui tests passed');
