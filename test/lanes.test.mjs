// Tests of several lanes: "the vehicle directly ahead" (collisions, brake lights) is taken per lane, and an
// EEBL warning about an event in another lane is not relevant (the receiver does not react).
import assert from 'node:assert/strict';
const base = new URL('../js/', import.meta.url).href;
const { Simulation, newVehicle, SCENARIO_DEFAULTS, laneY, LANE_WIDTH } = await import(base + 'sim.js');
const { EventLog } = await import(base + 'log.js');
const io = await import(base + 'scenario-io.js');

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);
const run = (sc) => { const s = new Simulation(sc, new EventLog()); for (let k = 0; !s.finished && k < 100000; k++) s.step(); return s; };

// lane centres (lanes numbered from the top of the view), 3.5 m wide
assert.equal(LANE_WIDTH, 3.5);
assert.equal(laneY(1, 1), 0);
assert.equal(laneY(1, 2), 1.75);
assert.equal(laneY(2, 2), -1.75);
assert.equal(laneY(2, 3), 0);

// V1 (lane 1) brakes hard at 1 s; V2 (lane 2) drives 10 m behind it; V3 (lane 1) 50 m behind V1
const sc = (mode, lanes = 2) => ({
  roadLength: 600, timeStep: 0.05, range: 300, ...SCENARIO_DEFAULTS, mode, lanes,
  vehicles: [
    newVehicle({ id: 1, x: 250, lane: 1, brakeEvent: true, brakeAt: 1 }),
    newVehicle({ id: 2, x: 240, lane: 2 }),
    newVehicle({ id: 3, x: 200, lane: 1 }),
  ],
});

// sensor only: V2 sees no brake lights in its lane and passes V1 without a collision; V3 sees V1's lights at
// 1 s (gap 45.1 m < 150 m) and brakes at 2 s, as if V2 were not there; gap 45.1 - 20 = 25.1 m, no collision
let sim = run(sc('sensor'));
assert.equal(sim.collisions.length, 0);
assert.equal(sim.vehicles[1].brakeStart, undefined);
assert.ok(sim.vehicles[1].x > 250, 'V2 passed V1 in the other lane');
near(sim.vehicles[2].lightsAt, 1, 1e-9, 'V3 sees V1');
near(sim.vehicles[2].brakeStart, 2, 1e-9, 'V3 brakes');

// the same with one lane: V2 is directly behind V1 and V3 behind V2 (the old behaviour)
sim = run(sc('sensor', 1));
near(sim.vehicles[1].lightsAt, 1, 1e-9, 'one lane: V2 sees V1');

// EEBL: V2 receives V1's DENM but the event is in another lane: not relevant, no reaction
sim = run(sc('eebl'));
assert.equal(sim.vehicles[1].ignored, 1);
assert.equal(sim.vehicles[1].brakeStart, undefined);
assert.equal(sim.vehicles[1].eeblAt, undefined);
near(sim.vehicles[2].eeblAt, 1, 1e-9, 'V3 warned by EEBL');
near(sim.vehicles[2].brakeStart, 2, 1e-9, 'V3 brakes');
assert.equal(sim.collisions.length, 0);
// the DEN service still stored the DENM (the relevance is the application's decision)
assert.equal(sim.vehicles[1].denmTable.size, 1);

// a file or link keeps the lanes; a lane above the number of lanes is clamped
const back = io.parseScenario(io.serializeScenario(sc('eebl')));
assert.equal(back.lanes, 2);
assert.deepEqual(back.vehicles.map((v) => v.lane), [1, 2, 1]);
const odd = io.parseScenario(JSON.stringify({ ...sc('eebl'), lanes: 2, vehicles: [{ id: 1, x: 10, lane: 7 }] }));
assert.equal(odd.vehicles[0].lane, 2);
assert.equal(io.parseScenario(JSON.stringify({ ...sc('eebl'), lanes: undefined })).lanes, 1);
console.log('all lanes tests passed');
