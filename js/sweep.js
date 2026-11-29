// Parameter sweep: run the same scenario many times, changing one parameter, and collect metrics.
// Runs headless (no drawing, no log) and keeps only the metrics of each run, not its history.
import { Simulation } from './sim.js';
import { computeMetrics } from './metrics.js';
import { decimalsOf } from './numbers.js';
import { SILENT_LOG } from './log.js';

export const MAX_RUNS = 200;
const MAX_TIME = 600; // s, a run that never finishes is stopped here

// Values from `from` to `to` (inclusive) in steps of `step`, without floating-point drift.
export function sweepValues(from, to, step) {
  const count = Math.floor((to - from) / step + 1e-9) + 1;
  if (!(step > 0) || count < 1) throw new Error('The sweep range is empty.');
  if (count > MAX_RUNS) throw new Error(`A sweep can have at most ${MAX_RUNS} runs (this one has ${count}).`);
  const d = decimalsOf(step);
  return Array.from({ length: count }, (_, i) => Number((from + i * step).toFixed(d)));
}

// param: { target: 'scenario' | 'vehicle', id (vehicle id), key }
export function runSweep(scenario, param, values) {
  return values.map((value) => {
    const sc = structuredClone(scenario);
    const obj = param.target === 'scenario' ? sc : sc.vehicles.find((v) => v.id === param.id);
    obj[param.key] = value;
    const sim = new Simulation(sc, SILENT_LOG);
    while (!sim.finished && sim.time < MAX_TIME) sim.step();
    const m = computeMetrics(sim);
    return {
      value,
      collided: m.collisions.length > 0,
      collisions: m.collisions.length,
      collisionTime: m.collisions[0]?.t ?? null,
      minGap: m.minGap?.value ?? null,
      minTTC: m.minTTC?.value ?? null,
      missed: m.warnings.missed,
      falseAlarm: m.warnings.falseAlarm,
    };
  });
}
