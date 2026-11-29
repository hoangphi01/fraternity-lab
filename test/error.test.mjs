// Tests of the measurement error model: Gaussian errors on the position and speed a vehicle sends (DENM event
// position, CAM reference position and speed); missed and false EEBL warnings because of the lateral error.
import assert from 'node:assert/strict';
const base = new URL('../js/', import.meta.url).href;
const { Simulation, newVehicle, SCENARIO_DEFAULTS } = await import(base + 'sim.js');
const { EventLog, SILENT_LOG } = await import(base + 'log.js');
const { mulberry32, gaussian } = await import(base + 'random.js');
const { computeMetrics } = await import(base + 'metrics.js');
const { EXAMPLES } = await import(base + 'examples.js');

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);
const runTo = (sc, t, log = SILENT_LOG) => { const s = new Simulation(sc, log); while (!s.finished && s.time < t - 1e-9) s.step(); return s; };

// standard normal numbers (Box-Muller): mean 0, standard deviation 1
{
  const rng = mulberry32(7);
  const xs = Array.from({ length: 20000 }, () => gaussian(rng));
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  const sd = Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / xs.length);
  near(mean, 0, 0.02, 'mean');
  near(sd, 1, 0.02, 'sd');
}

// no error (0): exactly the results without the error parameters
{
  const ex = EXAMPLES.find((e) => e.name.startsWith('Two lanes')).scenario;
  const plain = structuredClone(ex);
  delete plain.posErrorLon; delete plain.posErrorLat; delete plain.speedError;
  const a = runTo(structuredClone(ex), 8);
  const b = runTo(plain, 8);
  assert.equal(JSON.stringify(a.messages), JSON.stringify(b.messages));
  assert.equal(JSON.stringify(a.vehicles.map((v) => v.brakeStart)), JSON.stringify(b.vehicles.map((v) => v.brakeStart)));
}

// one lane, lateral error σ = 1.75 m: the receiver ignores the warning when |e| > 1.75 m (half a lane):
// P = 2·(1 − Φ(1)) = 31.73 % (missed warnings); over 1000 seeds within ±3 %
const oneLane = (seed) => ({
  roadLength: 600, timeStep: 0.05, range: 300, ...SCENARIO_DEFAULTS, mode: 'eebl', seed, posErrorLat: 1.75,
  vehicles: [newVehicle({ id: 1, x: 250, brakeEvent: true, brakeAt: 1 }), newVehicle({ id: 2, x: 200 })],
});
let missed = 0;
for (let seed = 1; seed <= 1000; seed++) missed += runTo(oneLane(seed), 1.1).vehicles[1].missed ?? 0;
near(missed / 1000, 0.3173, 0.03, 'missed share');

// two lanes, V2 in lane 2 (centre 3.5 m from the event lane): it accepts the warning when the reported
// event lies in its lane, e in [−5.25, −1.75] m: P = Φ(−1) − Φ(−3) = 15.73 % (false alarms), and then brakes
const twoLanes = (seed) => ({ ...oneLane(seed), lanes: 2, vehicles: [newVehicle({ id: 1, x: 250, lane: 1, brakeEvent: true, brakeAt: 1 }), newVehicle({ id: 2, x: 200, lane: 2 })] });
let alarms = 0;
for (let seed = 1; seed <= 1000; seed++) {
  const s = runTo(twoLanes(seed), 2.5);
  const v2 = s.vehicles[1];
  if (v2.falseAlarm) {
    alarms++;
    assert.equal(v2.brakeCause, 'EEBL', `seed ${seed}: a false alarm makes the driver brake`);
  } else assert.equal(v2.brakeStart, undefined, `seed ${seed}: no false alarm, no braking`);
}
near(alarms / 1000, 0.1573, 0.03, 'false alarm share');

// the same seed gives the same run
assert.equal(JSON.stringify(runTo(twoLanes(5), 3).messages), JSON.stringify(runTo(twoLanes(5), 3).messages));

// metrics count them; one run with a false alarm
{
  let seed = 1;
  while (!runTo(twoLanes(seed), 1.1).vehicles[1].falseAlarm) seed++;
  const m = computeMetrics(runTo(twoLanes(seed), 10));
  assert.equal(m.warnings.falseAlarm, 1);
  assert.equal(m.warnings.missed, 0);
}

// CAM errors: the reported speed and position differ from the true ones, the DENM errors and the EEBL
// results do not depend on the CAM settings (separate random numbers)
{
  const sc = { ...twoLanes(3), speedError: 1, posErrorLon: 2 };
  const s = runTo(sc, 1);
  let differs = 0;
  for (let i = 0; i < s.cam.tx.n; i++) if (Math.abs(s.cam.tx.c.speed[i] - 20) > 1e-9) differs++;
  assert.ok(differs > s.cam.tx.n * 0.9, 'reported speeds carry the error');
  const fixed = { ...structuredClone(sc), camMode: 'fixed', camRate: 10 };
  assert.equal(JSON.stringify(runTo(sc, 5).messages), JSON.stringify(runTo(fixed, 5).messages));
}
console.log('all error tests passed');
