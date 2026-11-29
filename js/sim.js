// Simulation core: state and time stepping only, no drawing and no DOM.
// Kept separate so that recorded runs (ROS bag, pcap) can later be replayed through the same view.

export const VEHICLE_DEFAULTS = {
  length: 4.9, // m
  width: 1.9,  // m
  speed: 20,   // m/s
};

// Editable parameters, used to generate the Properties editor.
// target: which object holds the value; tab and panel: where it is shown.
// max: a number, or the name of a scenario key that bounds it.
export const PARAMS = [
  { target: 'scenario', tab: 'scenario', panel: 'Road', key: 'roadLength', label: 'Length', unit: 'm', min: 100, max: 5000, step: 10 },
  { target: 'scenario', tab: 'scenario', panel: 'Time', key: 'timeStep', label: 'Time step', unit: 's', min: 0.01, max: 1, step: 0.01 },
  { target: 'scenario', tab: 'channel', panel: 'Range model', key: 'range', label: 'Range D', unit: 'm', min: 10, max: 2000, step: 10,
    note: 'Model parameter: vehicles closer than D can communicate. No loss or delay yet.' },
  { target: 'vehicle', tab: 'vehicle', panel: 'Motion', key: 'x', label: 'Start position', unit: 'm', min: 0, max: 'roadLength', step: 1 },
  { target: 'vehicle', tab: 'vehicle', panel: 'Motion', key: 'speed', label: 'Speed', unit: 'm/s', min: 0, max: 70, step: 0.5 },
];

export function defaultScenario() {
  return {
    roadLength: 500, // m
    timeStep: 0.05,  // s per simulation step
    range: 300,      // m, model parameter: two vehicles closer than this can communicate
    vehicles: [
      { id: 1, x: 120, speed: 20 },
      { id: 2, x: 80, speed: 20 },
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
      x0: v.x,
    }));
    this.links = this.computeLinks();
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
      if (v.done) continue;
      v.x += v.speed * dt;
      if (v.x >= this.scenario.roadLength) {
        v.x = this.scenario.roadLength;
        v.done = true;
        this.log.add(this.time, `V${v.id}`, 'reached the end of the road');
      }
    }
    const links = this.computeLinks();
    for (const l of links) if (!this.links.has(l)) this.log.add(this.time, 'LINK', `V${l.replace('-', ' <-> V')} in range`);
    for (const l of this.links) if (!links.has(l)) this.log.add(this.time, 'LINK', `V${l.replace('-', ' <-> V')} out of range`);
    this.links = links;
    if (this.vehicles.every((v) => v.done)) {
      this.finished = true;
      this.log.add(this.time, 'SIM', 'finished');
    }
  }
}
