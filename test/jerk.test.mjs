// Tests of jerk-limited braking (automated braking): the deceleration rises at brakeJerk until brakeDecel.
// Expected values by hand: ramp a(τ) = -J·τ until D, v = v0 - J·τ²/2, x = v0·τ - J·τ³/6, then constant D.
import assert from 'node:assert/strict';
const base = new URL('../js/', import.meta.url).href;
const { Simulation, newVehicle, SCENARIO_DEFAULTS } = await import(base + 'sim.js');
const { EventLog } = await import(base + 'log.js');

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);
const one = (dt, fields) => ({
  roadLength: 1000, timeStep: dt, range: 300, ...SCENARIO_DEFAULTS,
  vehicles: [newVehicle({ id: 1, x: 100, speed: 20, brakeEvent: true, brakeAt: 1, brakeDecel: 6, ...fields })],
});
const run = (sc) => { const s = new Simulation(sc, new EventLog()); for (let k = 0; !s.finished && k < 100000; k++) s.step(); return s; };
const at = (sim, t) => Math.round(t / sim.scenario.timeStep);

// 20 m/s, J = 10, D = 6, from t = 1 s: ramp 0.6 s (v 18.2 m/s, 11.64 m), then 18.2² / 12 = 27.6033 m;
// stopping distance 39.2433 m (33.333 m without the jerk limit), stopped at 1 + 0.6 + 18.2 / 6 = 4.6333 s
let sim = run(one(0.05, { brakeJerk: 10 }));
near(sim.vehicles[0].x, 100 + 20 + 11.64 + 18.2 ** 2 / 12, 1e-6, 'stop position');
near(sim.history.v[1][at(sim, 1.6)], 18.2, 1e-9, 'speed at the end of the ramp');
assert.ok(sim.history.v[1][at(sim, 4.6)] > 0 && sim.history.v[1][at(sim, 4.65)] === 0, 'stops between 4.60 and 4.65 s');
near(run(one(0.05, {})).vehicles[0].x, 100 + 20 + 400 / 12, 1e-6, 'no jerk limit: 33.333 m');

// the same stop point for any time step (exact motion inside the step)
for (const dt of [0.2, 0.01]) near(run(one(dt, { brakeJerk: 10 })).vehicles[0].x, 100 + 20 + 11.64 + 18.2 ** 2 / 12, 1e-6, `dt ${dt}`);

// slow: 1 m/s stops inside the ramp, after sqrt(2 v0 / J) = 0.44721 s and v0·t - J·t³/6 = 0.29814 m
sim = run(one(0.05, { speed: 1, targetSpeed: 1, brakeJerk: 10 }));
near(sim.vehicles[0].x, 100 + 1 + 0.298142, 1e-6, 'stop inside the ramp');

// hard braking (DENM, brake lights) starts when the deceleration reaches hardBrake (4 m/s²): 1 + 4 / 10 = 1.4 s
const pair = (fields) => ({
  roadLength: 1000, timeStep: 0.05, range: 300, ...SCENARIO_DEFAULTS, mode: 'eebl', hardBrake: 4, // threshold of these hand values
  vehicles: [
    newVehicle({ id: 1, x: 300, brakeEvent: true, brakeAt: 1, ...fields }),
    newVehicle({ id: 2, x: 250 }),
  ],
});
sim = run(pair({ brakeJerk: 10 }));
const tx = sim.messages.filter((m) => m.kind === 'tx');
near(tx[0].t, 1.4, 1e-9, 'DENM when the deceleration reaches 4 m/s²');
near(sim.vehicles[1].lightsAt, 1.4, 1e-9, 'brake lights seen from 1.4 s');
near(sim.vehicles[1].warnedAt, 1.4, 1e-9, 'warned at 1.4 s');
// without the jerk limit: at the brake start, as before
sim = run(pair({}));
near(sim.messages.find((m) => m.kind === 'tx').t, 1, 1e-9, 'no jerk: DENM at the brake start');

// a vehicle that stops before reaching hardBrake sends no DENM: 0.5 m/s, J = 10 stops after sqrt(2·0.5/10)
// = 0.316 s, when the deceleration is only 10·0.316 = 3.16 m/s² (< 4). (1 m/s would reach 4.47 m/s² and send.)
sim = run(pair({ speed: 0.5, targetSpeed: 0.5, brakeJerk: 10 }));
assert.equal(sim.messages.filter((m) => m.from === 1).length, 0);
assert.equal(sim.vehicles[0].hardAt, undefined);
sim = run(pair({ speed: 1, targetSpeed: 1, brakeJerk: 10 }));
near(sim.messages.find((m) => m.from === 1).t, 1.4, 1e-9, '1 m/s reaches 4 m/s² at 0.4 s, before it stops at 0.447 s');
console.log('all jerk tests passed');
