// The same scenario twice: drivers with sensors only (brake lights of the vehicle ahead), then sensors plus
// EEBL warnings. Headless runs; returns a summary of each and a one-line verdict.
import { Simulation } from './sim.js';
import { SILENT_LOG } from './log.js';
import { computeMetrics } from './metrics.js';

const MAX_TIME = 600; // s

function summary(scenario) {
  const sim = new Simulation(scenario, SILENT_LOG);
  while (!sim.finished && sim.time < MAX_TIME) sim.step();
  const m = computeMetrics(sim);
  return {
    collisions: m.collisions.length,
    firstCollisionAt: m.collisions[0]?.t ?? null,
    minGap: m.minGap?.value ?? null,
    minTTC: m.minTTC?.value ?? null,
    safe: m.collisions.length === 0,
    missed: m.warnings.missed,
    falseAlarm: m.warnings.falseAlarm,
    vehicles: sim.vehicles.map((v) => ({ id: v.id, brakeStart: v.brakeStart ?? null, cause: v.brakeCause ?? null, warnedAt: v.warnedAt ?? null, crashed: Boolean(v.crashed) })),
  };
}

export function compareModes(scenario) {
  const sensor = summary({ ...structuredClone(scenario), mode: 'sensor' });
  const eebl = summary({ ...structuredClone(scenario), mode: 'eebl' });
  let verdict;
  if (sensor.collisions > eebl.collisions) verdict = `EEBL reduces collisions from ${sensor.collisions} to ${eebl.collisions}`;
  else if (sensor.collisions < eebl.collisions) verdict = `EEBL increases collisions from ${sensor.collisions} to ${eebl.collisions}`;
  else if (sensor.collisions > 0) verdict = `Same number of collisions (${sensor.collisions}) in both modes`;
  else {
    const a = sensor.minGap?.toFixed(1);
    const b = eebl.minGap?.toFixed(1);
    verdict = a === b ? `No collision in either mode; same min gap (${a} m)`
      : `No collision in either mode; EEBL ${Number(b) > Number(a) ? 'increases' : 'decreases'} the min gap from ${a} to ${b} m`;
  }
  // per vehicle: braking time in both modes; earlier = how much sooner the driver brakes with EEBL
  const perVehicle = sensor.vehicles.map((s) => {
    const e = eebl.vehicles.find((v) => v.id === s.id);
    const earlier = s.brakeStart !== null && e.brakeStart !== null ? Number((s.brakeStart - e.brakeStart).toFixed(9)) : null;
    return { id: s.id, sensorBrake: s.brakeStart, eeblBrake: e.brakeStart, earlier, sensorCause: s.cause, eeblCause: e.cause, sensorCrash: s.crashed, eeblCrash: e.crashed };
  });
  return { sensor, eebl, verdict, perVehicle };
}
