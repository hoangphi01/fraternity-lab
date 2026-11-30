// Tests of scenario files and share links, and of the example scenarios.
import assert from 'node:assert/strict';
const base = new URL('../js/', import.meta.url).href;
const io = await import(base + 'scenario-io.js');
const { EXAMPLES } = await import(base + 'examples.js');
const { defaultScenario, Simulation } = await import(base + 'sim.js');
const { EventLog } = await import(base + 'log.js');
const { computeMetrics } = await import(base + 'metrics.js');

// round trip through a file and through a link
const sc = defaultScenario();
assert.deepEqual(io.parseScenario(io.serializeScenario(sc)), sc);
assert.deepEqual(io.decodeHash(io.encodeHash(sc)).scenario, sc);
assert.match(io.encodeHash(sc), /^#s=[A-Za-z0-9_-]+$/, 'link part is URL-safe');

// a bare scenario object (without the file wrapper) is accepted
assert.deepEqual(io.parseScenario(JSON.stringify(sc)), sc);

// values are clamped and rounded to the parameter ranges; unknown keys are dropped
const bad = io.parseScenario(JSON.stringify({
  roadLength: 99999, timeStep: 0.0001, range: 300, evil: '<script>',
  vehicles: [{ id: 1, x: 99999, speed: -5, targetSpeed: 12.26, accel: 50, color: 'red' }],
}));
assert.equal(bad.roadLength, 5000);
assert.equal(bad.timeStep, 0.01);
assert.equal(bad.vehicles[0].x, 5000, 'x is bounded by the road length');
assert.equal(bad.vehicles[0].speed, 0);
assert.equal(bad.vehicles[0].targetSpeed, 12.5);
assert.equal(bad.vehicles[0].accel, 10);
assert.ok(!('evil' in bad) && !('color' in bad.vehicles[0]));

// missing optional values get defaults; duplicate or missing ids are renumbered
const fixed = io.parseScenario(JSON.stringify({ vehicles: [{ x: 10 }, { id: 3, x: 20 }, { id: 3, x: 30 }] }));
assert.deepEqual(fixed.vehicles.map((v) => v.id), [1, 3, 4]);
assert.equal(fixed.vehicles[0].speed, 20);
assert.equal(fixed.vehicles[0].targetSpeed, 20, 'target speed defaults to the initial speed');
assert.equal(fixed.roadLength, 500);

// speed profiles: sorted by position, clamped, at most 10 points, empty list dropped
const prof = io.parseScenario(JSON.stringify({ vehicles: [{ x: 0, profile: [{ s: 300, v: 99 }, { s: 100, v: 12.26 }, { s: 'x', v: 1 }, 7] }, { x: 5, profile: [] }] }));
assert.deepEqual(prof.vehicles[0].profile, [{ s: 100, v: 12.5 }, { s: 300, v: 70 }]);
assert.ok(!('profile' in prof.vehicles[1]));
const many = io.parseScenario(JSON.stringify({ vehicles: [{ x: 0, profile: Array.from({ length: 15 }, (_, i) => ({ s: i * 10, v: 5 })) }] }));
assert.equal(many.vehicles[0].profile.length, 10);

// rejected inputs
assert.throws(() => io.parseScenario('not json'), /not valid JSON/);
assert.throws(() => io.parseScenario('{"vehicles": []}'), /at least one vehicle/);
assert.throws(() => io.parseScenario(JSON.stringify({ vehicles: Array.from({ length: 51 }, (_, i) => ({ x: i })) })), /at most 50/);
assert.throws(() => io.decodeHash('#s=@@@'), /link/);
assert.equal(io.decodeHash(''), null, 'no scenario in the link');

// every example is a valid scenario and runs to the end
for (const ex of EXAMPLES) {
  assert.deepEqual(io.parseScenario(JSON.stringify(ex.scenario)), ex.scenario, `${ex.name} is normalised`);
  const sim = new Simulation(ex.scenario, new EventLog());
  for (let i = 0; i < 20000 && !sim.finished; i++) sim.step();
  assert.ok(sim.finished, `${ex.name} finishes`);
  // exact expectations (hand-calculated or regression values, see js/examples.js), checked at two time steps
  for (const dt of [ex.scenario.timeStep, 0.01]) {
    const r = new Simulation({ ...structuredClone(ex.scenario), timeStep: dt }, new EventLog());
    for (let i = 0; i < 200000 && !r.finished; i++) r.step();
    const m = computeMetrics(r);
    assert.equal(m.collisions.length, ex.expect.collisions, `${ex.name} (dt ${dt}): collisions`);
    if (ex.expect.firstCollisionAt !== undefined) assert.ok(Math.abs(m.collisions[0].t - ex.expect.firstCollisionAt) < 2e-3, `${ex.name} (dt ${dt}): first collision ${m.collisions[0].t}`);
    if (ex.expect.minGap !== undefined) assert.ok(Math.abs(m.minGap.value - ex.expect.minGap) < 1e-6, `${ex.name} (dt ${dt}): min gap ${m.minGap.value}`);
  }
  assert.ok(['hand', 'regression'].includes(ex.expect.check), `${ex.name}: say where the expected values come from`);
}

// CAM settings survive a file or a link: scenario toggle, per-vehicle toggle, override and rate;
// unknown values fall back to the defaults
{
  const c = structuredClone(EXAMPLES[0].scenario);
  c.cam = false;
  c.vehicles[0].sendsCam = false;
  c.vehicles[1].camMode = 'fixed';
  c.vehicles[1].camRate = 5;
  const back = io.parseScenario(io.serializeScenario(c));
  assert.equal(back.cam, false);
  assert.equal(back.vehicles[0].sendsCam, false);
  assert.equal(back.vehicles[1].camMode, 'fixed');
  assert.equal(back.vehicles[1].camRate, 5);
  const odd = io.parseScenario(JSON.stringify({ ...c, cam: 'yes', vehicles: [{ ...c.vehicles[1], camMode: 'loud', camRate: 99 }] }));
  assert.equal(odd.cam, true);
  assert.equal(odd.vehicles[0].camMode, 'default');
  assert.equal(odd.vehicles[0].camRate, 10);
}

// vehicle size: kept by files and links; missing -> defaults (4.9 x 1.9 m); clamped to the field range
{
  const c = structuredClone(EXAMPLES[0].scenario);
  c.vehicles[0].length = 10; c.vehicles[0].width = 2.5;
  const back = io.parseScenario(io.serializeScenario(c));
  assert.equal(back.vehicles[0].length, 10);
  assert.equal(back.vehicles[0].width, 2.5);
  const old = io.parseScenario(JSON.stringify({ ...c, vehicles: [{ id: 1, x: 10 }] }));
  assert.equal(old.vehicles[0].length, 4.9);
  assert.equal(old.vehicles[0].width, 1.9);
  assert.equal(io.parseScenario(JSON.stringify({ ...c, vehicles: [{ id: 1, x: 10, length: 99 }] })).vehicles[0].length, 20);
}

// an optional description (plain text) is kept by files and links; other types are dropped; long text is cut
{
  const c = structuredClone(EXAMPLES[0].scenario);
  c.description = 'Three vehicles from a recorded run.\nSecond line.';
  assert.equal(io.parseScenario(io.serializeScenario(c)).description, c.description);
  assert.equal(io.decodeHash(io.encodeHash(c)).scenario.description, c.description);
  assert.equal('description' in io.parseScenario(JSON.stringify({ ...c, description: 42 })), false);
  assert.equal(io.parseScenario(JSON.stringify({ ...c, description: 'x'.repeat(5000) })).description.length, 2000);
  assert.equal('description' in io.parseScenario(io.serializeScenario(EXAMPLES[0].scenario)), false);
}

console.log('all io tests passed');
