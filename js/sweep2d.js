// 2D sweep: a grid of two parameters. Every cell runs the scenario with sensor-only drivers and with EEBL
// (paired), over `seeds` seeds when the channel is random; it keeps the mean and a 95 % interval of each
// metric (normal approximation, 1.96 · s / √n). Headless; used directly or from a Web Worker.
import { compareModes } from './compare.js';

export const MAX_GRID_RUNS = 4000; // simulations (cells × seeds × 2 modes)

function stats(values) {
  const n = values.length;
  const mean = values.reduce((s, v) => s + v, 0) / n;
  if (n < 2) return { mean, ci: 0 };
  const sd = Math.sqrt(values.reduce((s, v) => s + (v - mean) ** 2, 0) / (n - 1));
  return { mean, ci: (1.96 * sd) / Math.sqrt(n) };
}

function setParam(sc, p, value) {
  const obj = p.target === 'scenario' ? sc : sc.vehicles.find((v) => v.id === p.id);
  obj[p.key] = value;
}

export function sweepGrid(scenario, px, xs, py, ys, { seeds = 1, onProgress } = {}) {
  const runs = xs.length * ys.length * seeds * 2;
  if (runs > MAX_GRID_RUNS) throw new Error(`A 2D sweep can run at most ${MAX_GRID_RUNS} simulations (this one needs ${runs}).`);
  const cells = [];
  let done = 0;
  for (const y of ys) {
    for (const x of xs) {
      const per = { sensor: { collisions: [], minGap: [] }, eebl: { collisions: [], minGap: [] }, avoided: [] };
      for (let k = 0; k < seeds; k++) {
        const sc = structuredClone(scenario);
        setParam(sc, px, x);
        setParam(sc, py, y);
        sc.seed = (scenario.seed ?? 1) + k;
        const r = compareModes(sc);
        for (const m of ['sensor', 'eebl']) {
          per[m].collisions.push(r[m].collisions);
          per[m].minGap.push(r[m].minGap ?? 0);
        }
        per.avoided.push(r.sensor.collisions - r.eebl.collisions);
      }
      cells.push({
        x, y,
        sensor: { collisions: stats(per.sensor.collisions), minGap: stats(per.sensor.minGap) },
        eebl: { collisions: stats(per.eebl.collisions), minGap: stats(per.eebl.minGap) },
        avoided: stats(per.avoided),
      });
      done++;
      if (onProgress) onProgress(done, xs.length * ys.length);
    }
  }
  return { px, py, xs, ys, seeds, cells };
}
