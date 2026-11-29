// Tests of seeking on the timeline: the state after a seek equals a fresh run to the same time.
import assert from 'node:assert/strict';
const base = new URL('../js/', import.meta.url).href;
const { Simulation } = await import(base + 'sim.js');
const { EventLog } = await import(base + 'log.js');
const { seekTo } = await import(base + 'seek.js');
const { EXAMPLES } = await import(base + 'examples.js');

const sc = structuredClone(EXAMPLES.find((e) => e.name.startsWith('EEBL: emergency brake')).scenario);
const fresh = (t) => { const s = new Simulation(sc, new EventLog()); while (!s.finished && s.time < t - 1e-9) s.step(); return s; };
const state = (s) => JSON.stringify({ t: s.time.toFixed(6), v: s.vehicles.map((v) => [v.x, v.speed, v.braking ?? false, v.crashed ?? false]), c: s.collisions });

const log = new EventLog();
const sim = new Simulation(sc, log);
while (!sim.finished && sim.time < 4.5 - 1e-9) sim.step(); // this example ends at about 5.35 s (every vehicle stopped)
const logged = log.entries.length;

// backward: replay from the start, nothing added to the live log except the seek line; markers returned
const back = seekTo(sim, sc, 3, log);
assert.equal(state(sim), state(fresh(3)));
assert.equal(log.entries.length, logged + 1, 'only the seek line is added');
assert.match(log.entries.at(-1).message, /^seek to 3\.00 s$/);
assert.ok(back.markers.length > 0 && back.markers.every((m) => m.simTime <= 3 + 1e-9), 'markers of the replayed part');

// forward: continue stepping with normal logging
seekTo(sim, sc, 4.2, log);
assert.equal(state(sim), state(fresh(4.2)));

// the target snaps to the time step; beyond the end of the run it stops at the end
seekTo(sim, sc, 2.33, log);
assert.ok(Math.abs(sim.time - 2.35) < 1e-9, `snapped to ${sim.time}`);
seekTo(sim, sc, 1e6, log);
assert.ok(sim.finished);

// seek to 0: back to setup (not started)
seekTo(sim, sc, 0, log);
assert.equal(sim.started, false);
assert.equal(sim.time, 0);

console.log('all seek tests passed');
