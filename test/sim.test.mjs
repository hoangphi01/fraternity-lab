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
// gap 100 - 4.9 - 50 = 45.1 m closes at 10 m/s -> 4.51 s
assert.ok(Math.abs(hit.simTime - 4.55) < 0.051, `collision at ${hit.simTime}`);
assert.match(hit.message, /^V2 hit the rear of V1, closing speed 10\.0 m\/s$/);
assert.ok(sim.finished, 'finished when all vehicles are crashed');

// 9. history: one sample per step plus the start, for the speed chart
assert.equal(sim.history.length, Math.round(sim.time / 0.05) + 1);
assert.equal(sim.history[0].t, 0);
assert.equal(sim.history[0].speeds[2], 20);
assert.equal(sim.history.at(-1).speeds[2], 0);

// 10. deterministic: same scenario, same result
const run = () => { const s2 = new Simulation(defaultScenario(), new EventLog()); for (let i = 0; i < 300; i++) s2.step(); return JSON.stringify(s2.vehicles); };
assert.equal(run(), run());

console.log('all sim tests passed');
