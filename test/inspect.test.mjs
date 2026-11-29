// Tests of the vehicle card: the facts shown when a vehicle is clicked in the viewport.
import assert from 'node:assert/strict';
const base = new URL('../js/', import.meta.url).href;
const { Simulation } = await import(base + 'sim.js');
const { EventLog } = await import(base + 'log.js');
const { vehicleFacts } = await import(base + 'inspect.js');
const { EXAMPLES } = await import(base + 'examples.js');

const sc = structuredClone(EXAMPLES.find((e) => e.name.startsWith('EEBL: emergency brake')).scenario);
const sim = new Simulation(sc, new EventLog());
const row = (f, label) => f.rows.find((r) => r[0] === label)?.[1];

// setup: position and planned speed, nothing happened yet
let f = vehicleFacts(sim, 3);
assert.equal(f.title, 'V3');
assert.equal(f.state, 'Setup');
assert.equal(row(f, 'Position'), '206.0 m');
assert.equal(row(f, 'Speed'), '20.0 m/s');
assert.equal(row(f, 'Size'), '4.9 × 1.9 m');
assert.equal(row(f, 'Warned at'), '—');
assert.equal(row(f, 'V2X'), 'equipped · 0 DENM received');
assert.equal(row(f, 'CAM'), '—');

// t = 3 s: V3 was warned by EEBL at 1 s and brakes since 2 s (reaction time 1 s)
while (!sim.finished && sim.time < 3 - 1e-9) sim.step();
f = vehicleFacts(sim, 3);
assert.equal(f.state, 'Braking · EEBL warning');
assert.equal(row(f, 'Warned at'), '1.00 s');
assert.equal(row(f, 'Brakes at'), '2.00 s · EEBL warning');
// V3's message table holds V1's DENM (1/1, sent at 1 s) and V2's (2/1: V2 also brakes hard, at 2 s)
assert.equal(row(f, 'V2X'), 'equipped · 2 DENM received');
// braking 6 m/s² since 2 s: the speed falls 0.6 m/s per 0.1 s (> 0.5 m/s, EN 302 637-2 6.1.3) -> a CAM
// every 0.1 s (10 Hz); it hears the 4 other vehicles (all within range D = 300 m)
assert.equal(row(f, 'CAM'), 'sends 10.0 Hz · hears 4');
assert.equal(vehicleFacts(sim, 1).state, 'Braking · brake event');

// end: V2 hits V1 at 4.35 s (hand value of the example); V3 stops without a crash
while (!sim.finished) sim.step();
f = vehicleFacts(sim, 2);
assert.equal(f.state, 'Crashed');
assert.equal(row(f, 'Crashed at'), '4.35 s');
assert.equal(vehicleFacts(sim, 3).state, 'Stopped');
assert.equal(vehicleFacts(sim, 3).tone, 'normal');
assert.equal(f.tone, 'danger');

assert.equal(vehicleFacts(sim, 99), null, 'unknown id');
console.log('all inspect tests passed');
