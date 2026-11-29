// Tests of the DENM model (ETSI TS 103 831 v2.3.1): repetition timing (6.1.2.3, 8.2.1.5) and the receiving
// protocol operation (8.4.1.5, 8.4.1.6, 8.4.2), then its use for EEBL warnings in the simulation.
import assert from 'node:assert/strict';
const base = new URL('../js/', import.meta.url).href;
const denm = await import(base + 'denm.js');
const { Simulation, newVehicle, SCENARIO_DEFAULTS } = await import(base + 'sim.js');
const { EventLog } = await import(base + 'log.js');
const { EXAMPLES } = await import(base + 'examples.js');
const { compareModes } = await import(base + 'compare.js');

// --- constants from the documents ---
assert.deepEqual(denm.EEBL_EVENT, { causeCode: 99, subCauseCode: 1 });
assert.equal(denm.DEFAULT_VALIDITY, 600);

// --- repetition (6.1.2.3, 8.2.1.5): only when both interval and duration are given; from referenceTime;
//     neither interval nor duration greater than validityDuration ---
assert.deepEqual(denm.repetitionTimes({ referenceTime: 10, detectionTime: 10, validityDuration: 600 }, 0, 5), []);
assert.deepEqual(denm.repetitionTimes({ referenceTime: 10, detectionTime: 10, validityDuration: 600 }, 1, 0), []);
assert.deepEqual(denm.repetitionTimes({ referenceTime: 10, detectionTime: 10, validityDuration: 600 }, 1, 3), [11, 12, 13]);
assert.deepEqual(denm.repetitionTimes({ referenceTime: 10, detectionTime: 10, validityDuration: 2 }, 0.5, 10), [10.5, 11, 11.5, 12], 'duration limited to the validity');

// --- receiving protocol operation (8.4.2) ---
const msg = (o) => ({ actionId: '1/1', detectionTime: 10, referenceTime: 10, validityDuration: 600, termination: null, ...o });
{
  const table = new Map();
  assert.equal(denm.receiveDenm(table, msg({ validityDuration: 1 }), 12).action, 'discard', 'step 1a: T_R_Validity expired');
  assert.equal(denm.receiveDenm(table, msg({ termination: 0 }), 11).action, 'discard', 'step 2a-i: termination for an unknown actionId');
  const r = denm.receiveDenm(table, msg(), 10.1);
  assert.deepEqual([r.action, r.state], ['create', 'ACTIVE'], 'step 2a-ii-2: new entry, ACTIVE');
  assert.equal(denm.receiveDenm(table, msg(), 10.6).action, 'discard', 'step 2b-ii-1: repeated DENM');
  assert.equal(denm.receiveDenm(table, msg({ referenceTime: 9 }), 10.7).action, 'discard', 'step 2b-i: older referenceTime');
  assert.equal(denm.receiveDenm(table, msg({ detectionTime: 9 }), 10.7).action, 'discard', 'step 2b-i: older detectionTime');
  const u = denm.receiveDenm(table, msg({ referenceTime: 11 }), 11.1);
  assert.deepEqual([u.action, u.state], ['update', 'ACTIVE'], 'step 2b-ii-2: update');
  const c = denm.receiveDenm(table, msg({ referenceTime: 12, termination: 0 }), 12.1);
  assert.deepEqual([c.action, c.state], ['update', 'CANCELLED']);
  const n = denm.receiveDenm(table, msg({ referenceTime: 13, termination: 1 }), 13.1);
  assert.equal(n.state, 'NEGATED');
  assert.equal(table.get('1/1').referenceTime, 13, 'the table keeps the most recent values (8.4.1.6)');
}

// --- in the simulation ---
const runSc = (sc) => { const r = new Simulation(sc, new EventLog()); for (let i = 0; i < 200000 && !r.finished && r.time < 300; i++) r.step(); return r; };
const ex = () => structuredClone(EXAMPLES.find((e) => e.name.startsWith('EEBL: emergency brake')).scenario);

// without repetition the results are those of the direct warnings
assert.deepEqual(runSc(ex()).vehicles.map((v) => v.brakeStart), [1, 2, 2, 2, 2]);
assert.equal(compareModes(ex()).verdict, 'EEBL reduces collisions from 4 to 1');

// a vehicle that comes into range after the trigger is warned only by a repetition
const late = (interval, duration, validity = 600) => ({
  roadLength: 2000, timeStep: 0.05, range: 100, ...SCENARIO_DEFAULTS, mode: 'eebl', hardBrake: 4, sensorRange: 50,
  repetitionInterval: interval, repetitionDuration: duration, denmValidity: validity,
  vehicles: [
    newVehicle({ id: 1, x: 500, speed: 10, brakeEvent: true, brakeAt: 1, brakeDecel: 4 }),
    newVehicle({ id: 2, x: 300, speed: 30, equipped: true }), // 200 m behind, closing at 20 m/s and more
  ],
});
{
  const once = runSc(late(0, 0));
  assert.equal(once.vehicles[1].eeblAt, undefined, 'out of range at the trigger, no repetition: no EEBL warning');
  const rep = runSc(late(0.5, 10));
  const v2 = rep.vehicles[1];
  assert.ok(v2.eeblAt !== undefined, 'warned by a repetition');
  assert.ok(Math.abs((v2.eeblAt - 1) / 0.5 - Math.round((v2.eeblAt - 1) / 0.5)) < 1e-9, `warned at a repetition time (${v2.eeblAt})`);
  assert.equal(v2.denmInformed, 1, 'repeated DENMs are discarded: the driver is informed once');
  const shortValidity = runSc(late(0.5, 10, 2));
  assert.equal(shortValidity.vehicles[1].eeblAt, undefined, 'repetitions stop at the end of the validity');
}

// no termination is sent (end of an EEBL event: TS 101 539-1, not used): entries stay ACTIVE
{
  const r = runSc(ex());
  const v3 = r.vehicles.find((v) => v.id === 3);
  assert.equal(v3.denmTable.get('1/1').state, 'ACTIVE');
}

// message log for the viewport: one transmission of V1 reaches the 4 vehicles behind; with total loss all
// deliveries are marked lost; with repetitions, transmissions = 1 + repetitions
{
  const r = runSc(ex());
  const tx = r.messages.filter((m) => m.kind === 'tx' && m.from === 1);
  const rx = r.messages.filter((m) => m.kind === 'rx' && m.from === 1);
  assert.equal(tx.length, 1);
  assert.deepEqual(rx.map((m) => m.to).sort(), [2, 3, 4, 5]);
  assert.ok(rx.every((m) => m.t === 1 && m.arrives === 1 && !m.lost));
  const lossy = ex(); lossy.loss = 1;
  const l = runSc(lossy).messages.filter((m) => m.kind === 'rx' && m.from === 1);
  assert.equal(l.length, 4);
  assert.ok(l.every((m) => m.lost));
  const rep = ex(); rep.repetitionInterval = 0.5; rep.repetitionDuration = 2;
  assert.equal(runSc(rep).messages.filter((m) => m.kind === 'tx' && m.from === 1).length, 1 + 4);
}

console.log('all DENM tests passed');
