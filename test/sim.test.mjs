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
assert.match(line, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z  t=0\.000s  \[SIM\] start: 1 vehicles/);
console.log('all sim tests passed');
