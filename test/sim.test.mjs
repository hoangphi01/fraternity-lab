import assert from 'node:assert/strict';
const base = new URL('../js/', import.meta.url).href;
const { Simulation, defaultScenario } = await import(base + 'sim.js');
const { EventLog } = await import(base + 'log.js');

// 1. motion: x += v*dt
let log = new EventLog();
let sc = defaultScenario();
let sim = new Simulation(sc, log);
for (let i = 0; i < 20; i++) sim.step();          // 20 * 0.05 s = 1 s
assert.ok(Math.abs(sim.time - 1) < 1e-9);
assert.ok(Math.abs(sim.vehicles[0].x - 140) < 1e-9); // 120 + 20 m/s * 1 s
assert.equal(sc.vehicles[0].x, 120, 'setup must not change while running');

// 2. links: 40 m apart, range 300 -> linked; range 30 -> not linked
assert.deepEqual([...sim.links], ['1-2']);
sc.range = 30; sim.load(sc);
assert.equal(sim.links.size, 0);

// 3. link appears when a faster vehicle closes the gap, and is logged
log = new EventLog();
sim = new Simulation({ roadLength: 500, timeStep: 0.1, range: 20,
  vehicles: [{ id: 1, x: 100, speed: 10 }, { id: 2, x: 50, speed: 20 }] }, log);
for (let i = 0; i < 40; i++) sim.step();   // gap 50 m shrinks 10 m/s -> 20 m at t=3 s
const linkIn = log.entries.find(e => e.source === 'LINK' && e.message.includes('in range'));
assert.ok(linkIn, 'link in-range event logged');
assert.ok(Math.abs(linkIn.simTime - 3.0) < 0.11, `link at ${linkIn.simTime}`);

// 4. finish at end of road
sim = new Simulation({ roadLength: 100, timeStep: 0.5, range: 300,
  vehicles: [{ id: 1, x: 90, speed: 10 }] }, log = new EventLog());
for (let i = 0; i < 5; i++) sim.step();
assert.ok(sim.finished);
assert.equal(sim.vehicles[0].x, 100);

// 5. log text format
const line = log.toText().split('\n')[0];
assert.match(line, /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d\.\d{3} [+-]\d\d:\d\d  t=0\.000s  \[SIM\] start: 1 vehicles/);

// local timestamp: same instant in UTC and in a +01:00 zone (checked via the offset the runtime uses)
const { localTimestamp } = await import(base + 'log.js');
const d = new Date('2026-11-29T12:29:25.938Z');
const ts = localTimestamp(d);
const m = ts.match(/^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d)\.(\d{3}) ([+-])(\d\d):(\d\d)$/);
assert.ok(m, ts);
const offMin = (m[8] === '+' ? 1 : -1) * (Number(m[9]) * 60 + Number(m[10]));
const back = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6], +m[7]) - offMin * 60000;
assert.equal(back, d.getTime(), 'local time minus offset gives back the same instant');
// 6. acceleration: speed moves linearly toward the target speed
log = new EventLog();
sim = new Simulation({ roadLength: 1000, timeStep: 0.1, range: 300,
  vehicles: [{ id: 1, x: 0, speed: 10, targetSpeed: 20, accel: 2 }] }, log);
for (let i = 0; i < 20; i++) sim.step();                    // 2 s
assert.ok(Math.abs(sim.vehicles[0].speed - 14) < 1e-9, `speed ${sim.vehicles[0].speed}`);
for (let i = 0; i < 100; i++) sim.step();                   // long enough to reach the target
assert.equal(sim.vehicles[0].speed, 20, 'never overshoots the target');

// 7. deceleration toward a lower target, and stopping at 0
sim = new Simulation({ roadLength: 1000, timeStep: 0.1, range: 300,
  vehicles: [{ id: 1, x: 0, speed: 10, targetSpeed: 0, accel: 5 }] }, log = new EventLog());
for (let i = 0; i < 30; i++) sim.step();
assert.equal(sim.vehicles[0].speed, 0);
assert.ok(sim.finished, 'a run where every vehicle has stopped is finished');
assert.ok(log.entries.some((e) => e.source === 'V1' && e.message === 'stopped'));

// 8. collision: the follower reaches the rear of the leader -> both stop at once, no overlap, logged
log = new EventLog();
sim = new Simulation({ roadLength: 1000, timeStep: 0.05, range: 300,
  vehicles: [{ id: 1, x: 100, speed: 10, targetSpeed: 10, accel: 2 },
             { id: 2, x: 50, speed: 20, targetSpeed: 20, accel: 2 }] }, log);
for (let i = 0; i < 200 && !sim.finished; i++) sim.step();
const [v1, v2] = [1, 2].map((id) => sim.vehicles.find((v) => v.id === id));
assert.equal(v1.speed, 0); assert.equal(v2.speed, 0);
assert.ok(v1.crashed && v2.crashed);
assert.ok(v2.x <= v1.x - v1.length + 1e-9, 'no overlap after the collision');
const hit = log.entries.find((e) => e.source === 'COLLISION');
assert.ok(hit, 'collision logged');
// gap 100 - 4.9 - 50 = 45.1 m closes at 10 m/s -> 4.51 s (exact contact time, not the end of a step)
assert.ok(Math.abs(hit.simTime - 4.51) < 1e-6, `collision at ${hit.simTime}`); // 45.1 m / 10 m/s, found inside the step
assert.match(hit.message, /^V2 hit the rear of V1, closing speed 10\.0 m\/s$/);
assert.ok(sim.finished, 'finished when all vehicles are crashed');

// 9. history, stored by column: one sample per step plus the start
const H = sim.history;
assert.equal(H.t.length, Math.round(sim.time / 0.05) + 1);
assert.equal(H.t[0], 0);
assert.equal(H.v[2][0], 20);
assert.equal(H.v[2].at(-1), 0);
assert.equal(H.x[2][0], 50);
assert.equal(H.x[2].length, H.t.length);
// collisions are recorded with the pair and the closing speed
assert.deepEqual(sim.collisions.map((c) => [c.follower, c.lead]), [[2, 1]]);
assert.ok(Math.abs(sim.collisions[0].closing - 10) < 1e-9);

// 10. deterministic: same scenario, same result
const run = () => { const s2 = new Simulation(defaultScenario(), new EventLog()); for (let i = 0; i < 300; i++) s2.step(); return JSON.stringify(s2.vehicles); };
assert.equal(run(), run());

// 11. speed profile: speed interpolated by position between (start, initial speed) and the points
const { speedAt, plannedTrace } = await import(base + 'sim.js');
const pv = { x: 0, speed: 10, profile: [{ s: 100, v: 30 }, { s: 200, v: 30 }, { s: 300, v: 0 }] };
assert.equal(speedAt(pv, 0, 0), 10);
assert.equal(speedAt(pv, 0, 50), 20, 'halfway between start (10) and the first point (30)');
assert.equal(speedAt(pv, 0, 150), 30);
assert.equal(speedAt(pv, 0, 250), 15);
assert.equal(speedAt(pv, 0, 400), 0, 'after the last point: its speed');
log = new EventLog();
sim = new Simulation({ roadLength: 1000, timeStep: 0.05, range: 300,
  vehicles: [{ id: 1, x: 0, speed: 10, targetSpeed: 10, accel: 2, profile: pv.profile }] }, log);
for (let i = 0; i < 4000 && !sim.finished; i++) sim.step();
assert.ok(sim.finished, 'stops at the zero-speed point and the run finishes');
assert.equal(sim.vehicles[0].x, 300, 'stopped exactly at the zero-speed point');
assert.ok(Math.abs(Math.max(...sim.history.v[1]) - 30) < 1e-9);
assert.ok(log.entries.some((e) => e.source === 'V1' && e.message === 'stopped'));
// regression: while running, the speed follows the profile at every position (the start of the
// profile is the initial speed, not the current speed)
{
  const s2 = new Simulation({ roadLength: 500, timeStep: 0.05, range: 300,
    vehicles: [{ id: 1, x: 60, speed: 15, targetSpeed: 15, accel: 2, profile: [{ s: 177, v: 25 }, { s: 300, v: 5 }] }] }, new EventLog());
  while (s2.vehicles[0].x < 126.5) s2.step();
  const expected = speedAt({ speed: 15, profile: [{ s: 177, v: 25 }, { s: 300, v: 5 }] }, 60, s2.vehicles[0].x);
  assert.ok(Math.abs(s2.vehicles[0].speed - expected) < 0.1, `speed ${s2.vehicles[0].speed} at ${s2.vehicles[0].x}, expected about ${expected}`);
}
// planned trace: the same core, the vehicle alone
const tr = plannedTrace({ roadLength: 1000, timeStep: 0.05, range: 300, vehicles: [] }, { id: 7, x: 0, speed: 10, targetSpeed: 10, accel: 2, profile: pv.profile }, 120);
assert.deepEqual(tr.v, sim.history.v[1].slice(0, tr.v.length));

// 12. collisions at any time step (a follower must not pass through the vehicle ahead within one step)
{
  const { EXAMPLES } = await import(base + 'examples.js');
  const runSc = (sc) => { const r = new Simulation(sc, new EventLog()); for (let i = 0; i < 100000 && !r.finished && r.time < 300; i++) r.step(); return r; };
  // fast follower into a stopped vehicle: (110 - 4.9 - 50) / 70 = 0.787 s at every dt
  for (const dt of [0.01, 0.05, 0.2, 0.5, 1]) {
    const r = runSc({ roadLength: 500, timeStep: dt, range: 300, vehicles: [
      { id: 1, x: 110, speed: 0, targetSpeed: 0, accel: 2 }, { id: 2, x: 50, speed: 70, targetSpeed: 70, accel: 2 }] });
    assert.equal(r.collisions.length, 1, `dt ${dt}: one collision`);
    assert.deepEqual([r.collisions[0].follower, r.collisions[0].lead], [2, 1]);
    assert.ok(Math.abs(r.collisions[0].t - 55.1 / 70) < 1e-3, `dt ${dt}: collision at ${r.collisions[0].t}`);
    const v2 = r.vehicles.find((v) => v.id === 2);
    assert.ok(v2.x <= 110 - 4.9 + 1e-9, `dt ${dt}: no overlap (${v2.x})`);
  }
  // chain collision at dt = 1: only neighbours hit each other, front to back
  const ex = structuredClone(EXAMPLES.find((e) => e.name.startsWith('Lead vehicle brakes')).scenario);
  ex.timeStep = 1;
  assert.deepEqual(runSc(ex).collisions.map((c) => `${c.follower}->${c.lead}`), ['2->1', '3->2', '4->3', '5->4']);
  // collisions in one step are resolved in time order: here the rear pair touches first.
  // V1 stands at 200, V2 at 150 moving 10 m/s (reaches V1's rear 195.1 at 4.51 s),
  // V3 at 100 moving 60 m/s (reaches V2's rear: gap 150-4.9-100 = 45.1 closes at 50 m/s -> 0.902 s).
  // With dt = 5 both happen in the first step; V3->V2 at 0.902 s stops V2, so V2 never reaches V1.
  {
    const r = runSc({ roadLength: 500, timeStep: 5, range: 300, vehicles: [
      { id: 1, x: 200, speed: 0, targetSpeed: 0, accel: 2 },
      { id: 2, x: 150, speed: 10, targetSpeed: 10, accel: 2 },
      { id: 3, x: 100, speed: 60, targetSpeed: 60, accel: 2 }] });
    assert.deepEqual(r.collisions.map((c) => `${c.follower}->${c.lead}`), ['3->2'], 'V2 is stopped by V3 before it reaches V1');
    assert.ok(Math.abs(r.collisions[0].t - 45.1 / 50) < 1e-3);
  }
  // braking lead (20 m/s, 5 m/s², stops at 140 m at t = 4 s), follower at 20 m/s from 50 m:
  // gap 45.1 - 2.5 t² stays > 0 until the lead stops; then the follower reaches 135.1 m at 85.1 / 20 = 4.255 s
  for (const dt of [0.3, 0.07, 0.01]) {
    const r = runSc({ roadLength: 500, timeStep: dt, range: 300, vehicles: [
      { id: 1, x: 100, speed: 20, targetSpeed: 0, accel: 5 }, { id: 2, x: 50, speed: 20, targetSpeed: 20, accel: 2 }] });
    assert.equal(r.collisions.length, 1, `dt ${dt}`);
    assert.ok(Math.abs(r.collisions[0].t - 4.255) < 1e-3, `dt ${dt}: collision at ${r.collisions[0].t}`);
  }
  // a vehicle that reaches its target speed inside a step: exact position (20 -> 0 at 5 m/s² stops after 40 m)
  for (const dt of [0.05, 0.3, 0.7]) {
    const r = runSc({ roadLength: 500, timeStep: dt, range: 300, vehicles: [{ id: 1, x: 0, speed: 20, targetSpeed: 0, accel: 5 }] });
    assert.ok(Math.abs(r.vehicles[0].x - 40) < 1e-9, `dt ${dt}: stopped at ${r.vehicles[0].x}`);
  }
}

// vehicle length: the rear-end example with V1 10 m long (instead of 4.9 m). Hand: gap 120 - 10 - 80 = 30 m;
// V2 closes 25 m while speeding up from 20 to 30 m/s (5 s), the last 5 m at 10 m/s (0.5 s) -> 5.5 s
{
  const sc = defaultScenario(); // the rear-end example
  sc.vehicles[0].length = 10;
  const s = new Simulation(sc, new EventLog());
  for (let k = 0; !s.finished && k < 100000; k++) s.step();
  assert.ok(Math.abs(s.collisions[0].t - 5.5) < 1e-6, `collision at ${s.collisions[0].t}`);
}
console.log('all sim tests passed');
