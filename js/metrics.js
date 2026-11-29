// Metrics of a finished (or paused) run, computed from the recorded history, and CSV export.
// Gap: distance from the front of a follower to the rear of the vehicle ahead in the same lane.
// TTC (time to collision): gap / closing speed, only while the follower is faster.

export function computeMetrics(sim) {
  const H = sim.history;
  const n = H.t.length;
  const L = sim.scenario.roadLength;
  const ids = sim.vehicles.map((v) => v.id);
  const len = {};
  const lane = {};
  for (const v of sim.vehicles) { len[v.id] = v.length; lane[v.id] = v.lane ?? 1; }

  let minGap = null;
  let minTTC = null;
  const onRoad = []; // reused for every sample
  for (let i = 0; i < n; i++) {
    onRoad.length = 0;
    for (const id of ids) if (H.x[id][i] < L) onRoad.push(id);
    onRoad.sort((a, b) => lane[a] - lane[b] || H.x[b][i] - H.x[a][i]); // by lane, front to back
    for (let k = 0; k + 1 < onRoad.length; k++) {
      const lead = onRoad[k];
      const f = onRoad[k + 1];
      if (lane[lead] !== lane[f]) continue; // the vehicle ahead is in the same lane only
      const gap = H.x[lead][i] - len[lead] - H.x[f][i];
      if (!minGap || gap < minGap.value) minGap = { value: gap, t: H.t[i], follower: f, lead };
      const closing = H.v[f][i] - H.v[lead][i];
      if (closing > 0 && gap > 0) {
        const ttc = gap / closing;
        if (!minTTC || ttc < minTTC.value) minTTC = { value: ttc, t: H.t[i], follower: f, lead };
      }
    }
  }

  if (sim.minGap && (!minGap || sim.minGap.value <= minGap.value)) minGap = { ...sim.minGap }; // inside steps (exact contact time)

  const vehicles = sim.vehicles.map((v) => ({
    id: v.id,
    startX: H.x[v.id][0],
    endX: H.x[v.id][n - 1],
    endSpeed: H.v[v.id][n - 1],
    maxSpeed: Math.max(...H.v[v.id]),
    crashedAt: v.crashedAt ?? null,
  }));
  // EEBL warnings not acted on because the event was in another lane, and the ones decided wrongly because
  // of the position error (missed in the own lane, false alarm in another lane)
  const sum = (k) => sim.vehicles.reduce((a, v) => a + (v[k] ?? 0), 0);
  const warnings = { ignored: sum('ignored'), missed: sum('missed'), falseAlarm: sum('falseAlarm') };
  return { time: sim.time, collisions: sim.collisions.slice(), minGap, minTTC, vehicles, warnings };
}

export function toCSV(sim) {
  const H = sim.history;
  const ids = sim.vehicles.map((v) => v.id).sort((a, b) => a - b);
  const lines = [['t_s', ...ids.flatMap((id) => [`V${id}_x_m`, `V${id}_v_mps`])].join(',')];
  for (let i = 0; i < H.t.length; i++) {
    const row = [H.t[i].toFixed(3)];
    for (const id of ids) row.push(H.x[id][i].toFixed(3), H.v[id][i].toFixed(3));
    lines.push(row.join(','));
  }
  return lines.join('\n') + '\n';
}
