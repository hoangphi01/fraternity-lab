// Self-check: the core against answers that can be calculated by hand. Runs on page load (a few ms)
// and in the tests. Each case: name, formula (where the expected value comes from), expected value,
// tolerance, and a run() that computes the actual value with the core.
import { Simulation, defaultScenario, speedAt } from './sim.js';
import { SILENT_LOG } from './log.js';
import { computeMetrics } from './metrics.js';
import { repetitionTimes } from './denm.js';

function run(scenario, tMax = 300) {
  const sim = new Simulation(scenario, SILENT_LOG);
  while (!sim.finished && sim.time < tMax) sim.step();
  return sim;
}
const road = (timeStep, vehicles) => ({ roadLength: 500, timeStep, range: 300, vehicles });
const veh = (id, x, speed, targetSpeed = speed, accel = 2) => ({ id, x, speed, targetSpeed, accel });
// the largest deviation over several time steps
const worst = (dts, f, expected) => Math.max(...dts.map((dt) => Math.abs(f(dt) - expected)));

export const CASES = [
  {
    name: 'Stopping distance',
    formula: 'v² / 2a = 20² / (2·5) = 40 m (dt 0.05, 0.3, 0.7 s)',
    expected: 0, tolerance: 1e-6, unit: 'm deviation',
    run: () => worst([0.05, 0.3, 0.7], (dt) => run(road(dt, [veh(1, 0, 20, 0, 5)])).vehicles[0].x, 40),
  },
  {
    name: 'Collision at constant speeds',
    formula: 'gap / closing speed = (100 − 4.9 − 50) / (20 − 10) = 4.51 s (dt 0.05, 0.3, 1 s)',
    expected: 0, tolerance: 1e-6, unit: 's deviation',
    run: () => worst([0.05, 0.3, 1], (dt) => run(road(dt, [veh(1, 100, 10), veh(2, 50, 20)])).collisions[0]?.t ?? Infinity, 4.51),
  },
  {
    name: 'Collision with a braking lead',
    formula: 'lead stops at 140 m after 4 s; follower reaches 135.1 m at 85.1 / 20 = 4.255 s (dt 0.3, 0.07, 0.01 s)',
    expected: 0, tolerance: 1e-3, unit: 's deviation',
    run: () => worst([0.3, 0.07, 0.01], (dt) => run(road(dt, [veh(1, 100, 20, 0, 5), veh(2, 50, 20)])).collisions[0]?.t ?? Infinity, 4.255),
  },
  {
    name: 'No pass-through at a large time step',
    formula: '(110 − 4.9 − 50) / 70 = 0.787 s at dt = 1 s',
    expected: 55.1 / 70, tolerance: 1e-3, unit: 's',
    run: () => run(road(1, [veh(1, 110, 0), veh(2, 50, 70)])).collisions[0]?.t ?? Infinity,
  },
  {
    name: 'Safe following keeps its gap',
    formula: 'equal speeds: min gap = 120 − 4.9 − 80 = 35.1 m, no collision',
    expected: 35.1, tolerance: 1e-9, unit: 'm',
    run: () => {
      const m = computeMetrics(run(road(0.05, [veh(1, 120, 20), veh(2, 80, 20)])));
      return m.collisions.length ? -1 : m.minGap.value;
    },
  },
  {
    name: 'Speed profile follows the points',
    formula: 'speed at the position = linear interpolation of (60 m, 15 m/s) → (177 m, 25 m/s)',
    expected: 0, tolerance: 0.1, unit: 'm/s deviation',
    run: () => {
      const profile = [{ s: 177, v: 25 }, { s: 300, v: 5 }];
      const sim = new Simulation(road(0.05, [{ ...veh(1, 60, 15), profile }]), SILENT_LOG);
      while (sim.vehicles[0].x < 126.5) sim.step();
      return Math.abs(sim.vehicles[0].speed - speedAt({ speed: 15, profile }, 60, sim.vehicles[0].x));
    },
  },
  {
    name: 'Speed profile does not depend on the time step',
    formula: 'first collision of the "Speed profile" example: same time at dt 0.2 and 0.01 s',
    expected: 0, tolerance: 1e-3, unit: 's difference',
    run: () => {
      const sc = (dt) => road(dt, [{ ...veh(1, 60, 15), profile: [{ s: 150, v: 25 }, { s: 300, v: 5 }, { s: 420, v: 20 }] }, veh(2, 20, 18)]);
      return Math.abs(run(sc(0.2)).collisions[0].t - run(sc(0.01)).collisions[0].t);
    },
  },
  {
    name: 'Driver reaction (sensor only)',
    formula: 'equal braking 1 s apart: gap shrinks by v·t_r = 20 m/s × 1 s, so 25.1 m → 5.1 m',
    expected: 5.1, tolerance: 1e-3, unit: 'm',
    run: () => {
      const drv = { reactionTime: 1, brakeDecel: 6, equipped: true, brakeAt: 0 };
      const sim = run({ roadLength: 1000, timeStep: 0.05, range: 300, mode: 'sensor', hardBrake: 4, vehicles: [
        { ...veh(1, 400, 20), ...drv, brakeEvent: true, brakeAt: 1 }, { ...veh(2, 370, 20), ...drv, brakeEvent: false }] });
      return sim.collisions.length ? -1 : computeMetrics(sim).minGap.value;
    },
  },
  {
    name: 'DENM repetition schedule',
    formula: 'TS 103 831 v2.3.1, 6.1.2.3 / 8.2.1.5: from referenceTime 10 s every 1 s for 3 s → 11, 12, 13 s; limited by a 2 s validity → 4 repetitions at 0.5 s',
    expected: 1, tolerance: 0, unit: '',
    run: () => Number(JSON.stringify(repetitionTimes({ referenceTime: 10, detectionTime: 10, validityDuration: 600 }, 1, 3)) === '[11,12,13]'
      && repetitionTimes({ referenceTime: 10, detectionTime: 10, validityDuration: 2 }, 0.5, 10).length === 4),
  },
  {
    name: 'Deterministic',
    formula: 'the same scenario twice gives the same history',
    expected: 1, tolerance: 0, unit: '',
    run: () => Number(JSON.stringify(run(defaultScenario()).history) === JSON.stringify(run(defaultScenario()).history)),
  },
  {
    name: 'CAM sender inside the ITS station (model)',
    formula: '10 m/s, T_CheckCamGen 0.1 s, samples every 1/3 s, hand-over every 0.25 s, max. wait 0.1 s: the CAM of 0.7 s '
      + 'carries the sample of 2/3 s (6.67 m > 4 m, EN 302 637-2 6.1.3) and leaves at 0.75 s, 0.75 − 2/3 = 0.0833 s later; '
      + 'the CAM of 1.4 s (sample 4/3 s, hand-over 1.5 s, 0.167 s > 0.1 s) is dropped (dt 0.05, 0.3, 0.07 s)',
    expected: 0, tolerance: 1e-9, unit: 's deviation',
    run: () => worst([0.05, 0.3, 0.07], (dt) => {
      const sim = run({ ...road(dt, [veh(1, 0, 10), veh(2, 50, 10)]), camCheck: 0.1, potiRate: 3, handover: 0.25, camLifetime: 0.1 }, 1.6);
      const { tx, dropped } = sim.cam;
      let age = Infinity;
      for (let i = 0; i < tx.n; i++) if (tx.c.from[i] === 1 && Math.abs(tx.c.gen[i] - 0.7) < 1e-9) age = tx.c.t[i] - tx.c.ref[i];
      const drops = [];
      for (let i = 0; i < dropped.n; i++) if (dropped.c.from[i] === 1) drops.push(dropped.c.gen[i]);
      const drop = drops.length === 1 && Math.abs(drops[0] - 1.4) < 1e-9 ? 0 : Infinity;
      return age + drop;
    }, 0.75 - 2 / 3),
  },
];

export function runSelfCheck() {
  return CASES.map((c) => {
    let actual;
    try { actual = c.run(); } catch (e) { actual = NaN; }
    return { name: c.name, formula: c.formula, expected: c.expected, actual, tolerance: c.tolerance, unit: c.unit,
      ok: Number.isFinite(actual) && Math.abs(actual - c.expected) <= c.tolerance };
  });
}
