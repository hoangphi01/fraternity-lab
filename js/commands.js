// Commands of the command window. Each command validates its values with PARAMS (same ranges as the
// Properties editor) and returns the text to print. `app` gives access to the scenario and the run.
import { PARAMS, VEHICLE_DEFAULTS, MAX_PROFILE_POINTS, newVehicle } from './sim.js';
import { normalize } from './numbers.js';
import { computeMetrics } from './metrics.js';
import { sweepValues, runSweep } from './sweep.js';
import { EXAMPLES } from './examples.js';
import { compareModes } from './compare.js';

export const HELP = `Commands (values in SI units: m, s, m/s, m/s²):
  help                         this list
  list                         vehicles of the scenario
  add(x, v)                    add a vehicle at x m with speed v m/s; also add(x=…, v=…, target=…, accel=…)
  del(id)                      remove vehicle id
  set(id, key, value)          vehicle: x, speed, targetSpeed, accel, reactionTime, brakeDecel,
                               equipped (true/false), brakeEvent (true/false), brakeAt
  set(key, value)              scenario: roadLength, timeStep, range, hardBrake, mode (none, sensor, eebl)
  point(id, s, v)              add a speed-profile point: v m/s at s m
  clearpoints(id)              remove the speed profile of vehicle id
  example(name or number)      load an example (example lists them)
  run(seconds)                 simulate that long at once (no animation)
  step(n)                      n simulation steps
  reset                        back to setup
  results                      collisions, min gap, min TTC
  compare                      the scenario with sensor-only drivers vs with EEBL warnings
  sweep(id, key, from, to, step)   run once per value and compare (sweep(key, …) for the scenario)
  csv                          download the run as CSV
  clear                        clear this window
Separate commands with ; and use % for comments.`;

const SCENARIO_KEYS = PARAMS.filter((p) => p.target === 'scenario').map((p) => p.key);
const VEHICLE_KEYS = PARAMS.filter((p) => p.target === 'vehicle' && p.type !== 'points').map((p) => p.key);

function paramValue(key, target, value, scenario) {
  const p = PARAMS.find((q) => q.key === key && q.target === target);
  if (p.type === 'toggle') {
    if ([true, 'true', 'on', 1].includes(value)) return true;
    if ([false, 'false', 'off', 0].includes(value)) return false;
    throw new Error(`${key} needs true or false`);
  }
  if (p.type === 'choice') {
    if (p.options.some(([k]) => k === value)) return value;
    throw new Error(`${key} is one of: ${p.options.map(([k]) => k).join(', ')}`);
  }
  if (typeof value !== 'number') throw new Error(`${key} needs a number`);
  return normalize(value, { min: p.min, max: typeof p.max === 'string' ? scenario[p.max] : p.max, step: p.step });
}

export function createCommands(app) {
  const sc = () => app.scenario;
  const vehicle = (id) => {
    const v = sc().vehicles.find((o) => o.id === id);
    if (!v) throw new Error(`there is no vehicle V${id}`);
    return v;
  };
  const editable = () => {
    if (app.sim.started) throw new Error('the scenario is running: type reset first');
  };
  const f = (n, d = 1) => Number(n).toFixed(d);

  const commands = {
    help: () => HELP,
    clear: () => { app.clearConsole(); return null; },

    list() {
      return [`mode=${sc().mode}  hardBrake=${sc().hardBrake} m/s²  range=${sc().range} m`, ...sc().vehicles.map((v) => `V${v.id}  x=${v.x} m  speed=${v.speed} m/s  target=${v.targetSpeed} m/s  accel=${v.accel} m/s²  reaction=${v.reactionTime} s  brake=${v.brakeDecel} m/s²  ${v.equipped ? 'V2X' : 'no V2X'}${v.brakeEvent ? `  brakes at ${v.brakeAt} s` : ''}`
        + (v.profile?.length ? `  profile: ${v.profile.map((p) => `${p.v} m/s at ${p.s} m`).join(', ')}` : ''))].join('\n');
    },

    add(args, kw) {
      editable();
      if (sc().vehicles.length >= app.maxVehicles) throw new Error(`at most ${app.maxVehicles} vehicles`);
      const x = kw.x ?? args[0];
      const speed = kw.v ?? args[1] ?? VEHICLE_DEFAULTS.speed;
      if (typeof x !== 'number') throw new Error('add needs a position: add(x, v)');
      const id = Math.max(0, ...sc().vehicles.map((o) => o.id)) + 1;
      const v = newVehicle({ id, x: paramValue('x', 'vehicle', x, sc()), speed: paramValue('speed', 'vehicle', speed, sc()) });
      v.targetSpeed = paramValue('targetSpeed', 'vehicle', kw.target ?? args[2] ?? v.speed, sc());
      v.accel = paramValue('accel', 'vehicle', kw.accel ?? args[3] ?? VEHICLE_DEFAULTS.accel, sc());
      sc().vehicles.push(v);
      app.changed(id);
      return `added V${id} at ${v.x} m, ${v.speed} m/s`;
    },

    del([id]) {
      editable();
      vehicle(id);
      if (sc().vehicles.length <= 1) throw new Error('the scenario needs at least one vehicle');
      app.scenario.vehicles = sc().vehicles.filter((o) => o.id !== id);
      app.changed(null);
      return `removed V${id}`;
    },

    set(args) {
      editable();
      if (typeof args[0] === 'string') {
        const [key, value] = args;
        if (!SCENARIO_KEYS.includes(key)) throw new Error(`scenario keys: ${SCENARIO_KEYS.join(', ')}`);
        sc()[key] = paramValue(key, 'scenario', value, sc());
        if (key === 'roadLength') for (const v of sc().vehicles) v.x = Math.min(v.x, sc()[key]);
        app.changed();
        return `${key} = ${sc()[key]}`;
      }
      const [id, key, value] = args;
      const v = vehicle(id);
      if (!VEHICLE_KEYS.includes(key)) throw new Error(`vehicle keys: ${VEHICLE_KEYS.join(', ')}`);
      v[key] = paramValue(key, 'vehicle', value, sc());
      app.changed(id);
      return `V${id}.${key} = ${v[key]}`;
    },

    point([id, s, speed]) {
      editable();
      const v = vehicle(id);
      if ((v.profile?.length ?? 0) >= MAX_PROFILE_POINTS) throw new Error(`at most ${MAX_PROFILE_POINTS} points`);
      const spec = PARAMS.find((q) => q.key === 'profile');
      const [fs, fv] = spec.fields;
      if (typeof s !== 'number' || typeof speed !== 'number') throw new Error('point needs numbers: point(id, s, v)');
      const p = { s: normalize(s, { min: fs.min, max: sc().roadLength, step: fs.step }), v: normalize(speed, fv) };
      v.profile = [...(v.profile || []), p];
      app.changed(id);
      const behind = p.s <= v.x ? ` (note: at or behind the start position ${v.x} m, so it has no effect)` : '';
      return `V${id}: ${p.v} m/s at ${p.s} m${behind}`;
    },

    clearpoints([id]) {
      editable();
      delete vehicle(id).profile;
      app.changed(id);
      return `V${id}: speed profile removed`;
    },

    example([which]) {
      if (which === undefined) return EXAMPLES.map((e, i) => `${i + 1}. ${e.name} — ${e.description}`).join('\n');
      const ex = typeof which === 'number' ? EXAMPLES[which - 1] : EXAMPLES.find((e) => e.name.toLowerCase() === String(which).toLowerCase());
      if (!ex) throw new Error('unknown example; type example to list them');
      app.load(ex.scenario, `example "${ex.name}"`);
      return `loaded "${ex.name}"`;
    },

    run([seconds]) {
      if (typeof seconds !== 'number' || seconds <= 0) throw new Error('run needs a duration in seconds: run(10)');
      const end = app.sim.time + seconds;
      while (!app.sim.finished && app.sim.time < end - 1e-9) app.sim.step();
      app.refresh();
      return `t = ${f(app.sim.time, 2)} s${app.sim.finished ? ' (finished)' : ''}`;
    },

    step([n = 1]) {
      for (let i = 0; i < n && !app.sim.finished; i++) app.sim.step();
      app.refresh();
      return `t = ${f(app.sim.time, 2)} s`;
    },

    reset() { app.reset(); return 'back to setup'; },

    results() {
      if (!app.sim.started) throw new Error('nothing has run yet: run(…) or step first');
      const m = computeMetrics(app.sim);
      const lines = [`t = ${f(m.time, 2)} s, collisions: ${m.collisions.length}`];
      for (const c of m.collisions) lines.push(`  ${f(c.t, 2)} s  V${c.follower} hit V${c.lead}, closing ${f(c.closing)} m/s`);
      lines.push(m.minGap ? `min gap ${f(m.minGap.value)} m (V${m.minGap.follower} → V${m.minGap.lead} at ${f(m.minGap.t, 2)} s)` : 'min gap —');
      lines.push(m.minTTC ? `min TTC ${f(m.minTTC.value, 2)} s (V${m.minTTC.follower} → V${m.minTTC.lead} at ${f(m.minTTC.t, 2)} s)` : 'min TTC — (no vehicle closing in)');
      return lines.join('\n');
    },

    sweep(args) {
      const scenarioParam = typeof args[0] === 'string';
      const [id, key, from, to, step] = scenarioParam ? [null, ...args] : args;
      if (scenarioParam ? !SCENARIO_KEYS.includes(key) : !VEHICLE_KEYS.includes(key)) {
        throw new Error(scenarioParam ? `scenario keys: ${SCENARIO_KEYS.join(', ')}` : `vehicle keys: ${VEHICLE_KEYS.join(', ')}`);
      }
      if (!scenarioParam) vehicle(id);
      if (![from, to, step].every((n) => typeof n === 'number')) throw new Error('sweep needs from, to and step');
      const param = scenarioParam ? { target: 'scenario', key } : { target: 'vehicle', id, key };
      const rows = runSweep(sc(), param, sweepValues(from, to, step));
      app.showSweep(param, rows);
      return rows.map((r) => `${key} = ${r.value}: ${r.collided ? `${r.collisions} collision${r.collisions > 1 ? 's' : ''}, first at ${f(r.collisionTime, 2)} s` : 'no collision'}, min gap ${r.minGap === null ? '—' : f(r.minGap) + ' m'}, min TTC ${r.minTTC === null ? '—' : f(r.minTTC, 2) + ' s'}`).join('\n');
    },

    compare() {
      const { sensor, eebl, verdict, perVehicle } = compareModes(sc());
      const line = (name, r) => `${name.padEnd(14)} collisions ${r.collisions}, first ${r.firstCollisionAt === null ? '—' : f(r.firstCollisionAt, 2) + ' s'}, min gap ${r.minGap === null ? '—' : f(r.minGap) + ' m'}, min TTC ${r.minTTC === null ? '—' : f(r.minTTC, 2) + ' s'}`;
      const per = perVehicle.map((v) => `  V${v.id}: brakes ${v.sensorBrake === null ? '—' : f(v.sensorBrake, 2) + ' s'} (sensor) / ${v.eeblBrake === null ? '—' : f(v.eeblBrake, 2) + ' s'} (EEBL)${v.earlier > 0 ? `, ${f(v.earlier, 2)} s earlier` : ''}${v.sensorCrash || v.eeblCrash ? `, crash ${v.sensorCrash ? 'yes' : 'no'} / ${v.eeblCrash ? 'yes' : 'no'}` : ''}`);
      return [verdict, line('sensor only', sensor), line('sensor + EEBL', eebl), ...per].join('\n');
    },

    csv() { app.csv(); return 'CSV downloaded'; },
  };

  return function exec(cmd) {
    const fn = commands[cmd.name.toLowerCase()];
    if (!fn) throw new Error(`unknown command "${cmd.name}"; type help`);
    return fn(cmd.args, cmd.kw);
  };
}
