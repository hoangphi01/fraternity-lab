// Seek on the timeline. The core is deterministic, so any time can be reached again:
// forward: keep stepping; backward: reload the scenario and replay up to the time, without writing the
// replayed events into the live log again (they are returned as markers for the timeline).
// The target snaps to the time step. Returns { markers } (null when markers are unchanged).
import { EventLog } from './log.js';

export function seekTo(sim, scenario, t, log) {
  const dt = sim.scenario.timeStep;
  const target = Math.max(0, Math.round(t / dt) * dt);
  if (target < sim.time - 1e-9) {
    const capture = new EventLog();
    sim.log = capture;
    sim.load(scenario);
    while (!sim.finished && sim.time < target - 1e-9) sim.step();
    sim.log = log;
    log.add(sim.time, 'SIM', `seek to ${sim.time.toFixed(2)} s`);
    return { markers: capture.entries.filter((e) => e.source !== 'SIM' || !/^start/.test(e.message)) };
  }
  while (!sim.finished && sim.time < target - 1e-9) sim.step();
  return { markers: null };
}
