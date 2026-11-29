// Simulation core: state and time stepping only, no drawing and no DOM.
// Kept separate so that recorded runs (ROS bag, pcap) can later be replayed through the same view.

export const VEHICLE_DEFAULTS = {
  length: 4.9,      // m
  width: 1.9,       // m
  speed: 20,        // m/s, initial speed
  targetSpeed: 20,  // m/s
  accel: 2,         // m/s², model parameter: rate of speed change toward the target
};

const MOTION_NOTE = 'Model, not vehicle physics: speed changes linearly toward the target speed. '
  + 'When a vehicle reaches the rear of the vehicle ahead, both stop at once (collision).';

// Editable parameters, used to generate the Properties editor.
// target: which object holds the value; tab and panel: where it is shown.
// max: a number, or the name of a scenario key that bounds it.
export const PARAMS = [
  { target: 'scenario', tab: 'scenario', panel: 'Road', key: 'roadLength', label: 'Length', unit: 'm', min: 100, max: 5000, step: 10 },
  { target: 'scenario', tab: 'scenario', panel: 'Time', key: 'timeStep', label: 'Time step', unit: 's', min: 0.01, max: 1, step: 0.01 },
  { target: 'scenario', tab: 'channel', panel: 'Range model', key: 'range', label: 'Range D', unit: 'm', min: 10, max: 2000, step: 10,
    note: 'Model parameter: vehicles closer than D can communicate. No loss or delay yet.' },
  { target: 'vehicle', tab: 'vehicle', panel: 'Motion', key: 'x', label: 'Start position', unit: 'm', min: 0, max: 'roadLength', step: 1 },
  { target: 'vehicle', tab: 'vehicle', panel: 'Motion', key: 'speed', label: 'Initial speed', unit: 'm/s', min: 0, max: 70, step: 0.5 },
  { target: 'vehicle', tab: 'vehicle', panel: 'Motion', key: 'targetSpeed', label: 'Target speed', unit: 'm/s', min: 0, max: 70, step: 0.5 },
  { target: 'vehicle', tab: 'vehicle', panel: 'Motion', key: 'accel', label: 'Acceleration', unit: 'm/s²', min: 0.1, max: 10, step: 0.1,
    note: MOTION_NOTE },
];

export function defaultScenario() {
  return {
    roadLength: 500, // m
    timeStep: 0.05,  // s per simulation step
    range: 300,      // m, model parameter: two vehicles closer than this can communicate
    vehicles: [
      { id: 1, x: 120, speed: 20, targetSpeed: 20, accel: 2 },
      { id: 2, x: 80, speed: 20, targetSpeed: 30, accel: 2 }, // speeds up and hits V1 after about 6 s
    ],
  };
}

export class Simulation {
  constructor(scenario, log) {
    this.log = log;
    this.load(scenario);
  }

  // Back to the start of the given scenario (setup mode, parameters editable).
  load(scenario) {
    this.scenario = structuredClone(scenario);
    this.time = 0;
    this.started = false;
    this.finished = false;
    this.vehicles = this.scenario.vehicles.map((v) => ({
      ...VEHICLE_DEFAULTS,
      ...v,
      targetSpeed: v.targetSpeed ?? v.speed ?? VEHICLE_DEFAULTS.targetSpeed, // default: keep the initial speed
      x0: v.x,
    }));
    this.links = this.computeLinks();
    this.history = [this.sample()];
  }

  // Speeds of all vehicles at the current time (for the speed chart).
  sample() {
    const speeds = {};
    for (const v of this.vehicles) speeds[v.id] = v.speed;
    return { t: this.time, speeds };
  }

  // Follower reaches the rear of the vehicle ahead: both stop at once (model).
  checkCollisions() {
    const onRoad = this.vehicles.filter((v) => !v.done).sort((a, b) => b.x - a.x);
    for (let i = 0; i + 1 < onRoad.length; i++) {
      const lead = onRoad[i];
      const f = onRoad[i + 1];
      const rear = lead.x - lead.length;
      if (f.x < rear - 1e-9) continue;
      f.x = rear; // no overlap
      if (f.crashed && lead.crashed) continue;
      const closing = f.speed - lead.speed;
      this.log.add(this.time, 'COLLISION', `V${f.id} hit the rear of V${lead.id}, closing speed ${closing.toFixed(1)} m/s`);
      for (const v of [f, lead]) {
        v.speed = 0;
        v.targetSpeed = 0;
        v.crashed = true;
        v.crashedAt ??= this.time;
      }
    }
  }

  // Pairs of vehicle ids in communication range (simple disc model, no loss or delay yet).
  computeLinks() {
    const links = new Set();
    const vs = this.vehicles;
    for (let i = 0; i < vs.length; i++) {
      for (let j = i + 1; j < vs.length; j++) {
        if (Math.abs(vs[i].x - vs[j].x) <= this.scenario.range) {
          const [a, b] = [vs[i].id, vs[j].id].sort((p, q) => p - q);
          links.add(`${a}-${b}`);
        }
      }
    }
    return links;
  }

  step() {
    if (this.finished) return;
    if (!this.started) {
      this.started = true;
      this.log.add(this.time, 'SIM', `start: ${this.vehicles.length} vehicles, road ${this.scenario.roadLength} m, range ${this.scenario.range} m, dt ${this.scenario.timeStep} s`);
      for (const l of this.links) this.log.add(this.time, 'LINK', `V${l.replace('-', ' <-> V')} in range`);
    }
    const dt = this.scenario.timeStep;
    this.time += dt;
    for (const v of this.vehicles) {
      if (v.done || v.crashed) continue;
      const before = v.speed;
      const dv = v.targetSpeed - v.speed;
      const maxDv = v.accel * dt;
      v.speed = Math.abs(dv) <= maxDv ? v.targetSpeed : v.speed + Math.sign(dv) * maxDv;
      v.x += ((before + v.speed) / 2) * dt; // exact for constant acceleration
      if (v.speed === 0 && v.targetSpeed === 0 && !v.idle) {
        v.idle = true;
        this.log.add(this.time, `V${v.id}`, 'stopped');
      }
      if (v.x >= this.scenario.roadLength) {
        v.x = this.scenario.roadLength;
        v.done = true;
        this.log.add(this.time, `V${v.id}`, 'reached the end of the road');
      }
    }
    this.checkCollisions();
    this.history.push(this.sample());
    const links = this.computeLinks();
    for (const l of links) if (!this.links.has(l)) this.log.add(this.time, 'LINK', `V${l.replace('-', ' <-> V')} in range`);
    for (const l of this.links) if (!links.has(l)) this.log.add(this.time, 'LINK', `V${l.replace('-', ' <-> V')} out of range`);
    this.links = links;
    if (this.vehicles.every((v) => v.done || v.crashed || v.idle)) {
      this.finished = true;
      this.log.add(this.time, 'SIM', 'finished');
    }
  }
}
