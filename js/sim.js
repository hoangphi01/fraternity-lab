// Simulation core: state and time stepping only, no drawing and no DOM.
import { SILENT_LOG } from './log.js';
import { mulberry32, gaussian } from './random.js';
import { EEBL_EVENT, DEFAULT_VALIDITY, repetitionTimes, receiveDenm } from './denm.js';
import { createCamGenerator, createCamRecord, sampleTime, handoverTime } from './cam.js';
// Kept separate so that recorded runs (ROS bag, pcap) can later be replayed through the same view.

export const VEHICLE_DEFAULTS = {
  lane: 1,          // lane number, from the top of the view (not the ETSI LanePosition numbering)
  length: 4.9,      // m
  width: 1.9,       // m
  speed: 20,        // m/s, initial speed
  targetSpeed: 20,  // m/s
  accel: 2,         // m/s², model parameter: rate of speed change toward the target
};

// Driver and V2X model parameters (not from a standard; see the notes in PARAMS).
export const DRIVER_DEFAULTS = {
  reactionTime: 1,   // s
  brakeDecel: 6,     // m/s²
  brakeJerk: 0,      // m/s³, rate at which the deceleration rises (automated braking); 0: full deceleration at once
  equipped: true,    // has V2X (receives and sends EEBL warnings)
  brakeEvent: false, // emergency braking at brakeAt
  brakeAt: 0,        // s
  sendsCam: true,    // sends CAMs (if equipped and CAM is on for the scenario); always receives them
  camMode: 'default', // CAM generation of this vehicle: 'default' (the scenario's), 'etsi' or 'fixed'
  camRate: 10,       // Hz, when camMode is 'fixed'
};

// A vehicle of a scenario with every field set (defaults for the missing ones).
export function newVehicle(fields) {
  const v = { speed: VEHICLE_DEFAULTS.speed, accel: VEHICLE_DEFAULTS.accel, lane: VEHICLE_DEFAULTS.lane, length: VEHICLE_DEFAULTS.length, width: VEHICLE_DEFAULTS.width, ...DRIVER_DEFAULTS, ...fields };
  v.targetSpeed = fields.targetSpeed ?? v.speed;
  return v;
}

export const SCENARIO_DEFAULTS = {
  lanes: 1, mode: 'none', hardBrake: 6, sensorRange: 150, latency: 0, jitter: 0, loss: 0, seed: 1,
  denmValidity: 600, repetitionInterval: 0, repetitionDuration: 0,
  cam: true, camMode: 'etsi', camCheck: 0.05, camRate: 10,
  potiRate: 0, handover: 0, camLifetime: 0, // ITS station model of the CAM sender (0: ideal)
  posErrorLon: 0, posErrorLat: 0, speedError: 0,
};

const MOTION_NOTE = 'Model, not vehicle physics: speed changes linearly toward the target speed. '
  + 'When a vehicle reaches the rear of the vehicle ahead, both stop at once (collision).';

// Lanes: model parameter, all lanes straight and parallel, no lane changes.
export const LANE_WIDTH = 3.5; // m
// Lateral position (m, positive to the left of the driving direction, i.e. up in the view) of the centre of
// lane `lane` (1 = top) on a road of `lanes` lanes centred on y = 0.
export function laneY(lane, lanes) {
  return ((lanes + 1) / 2 - lane) * LANE_WIDTH;
}

// Editable parameters, used to generate the Properties editor.
// target: which object holds the value; tab and panel: where it is shown.
// max: a number, or the name of a scenario key that bounds it.
export const PARAMS = [
  { target: 'scenario', tab: 'scenario', panel: 'Road', key: 'roadLength', label: 'Length', unit: 'm', min: 100, max: 5000, step: 10 },
  { target: 'scenario', tab: 'scenario', panel: 'Road', key: 'lanes', label: 'Lanes', unit: '', min: 1, max: 4, step: 1,
    note: 'Model: straight parallel lanes, 3.5 m wide, numbered from the top of the view (not the ETSI LanePosition '
      + 'numbering); vehicles keep their lane. Collisions and brake lights concern the vehicle ahead in the same lane; '
      + 'an EEBL warning is relevant only if its event position lies in the receiver\'s lane (within 1.75 m of the lane centre).' },
  { target: 'scenario', tab: 'scenario', panel: 'Time', key: 'timeStep', label: 'Time step', unit: 's', min: 0.01, max: 1, step: 0.01 },
  { target: 'scenario', tab: 'scenario', panel: 'Drivers', key: 'mode', type: 'choice', label: 'Reaction',
    options: [['none', 'None (drivers do not react)'], ['sensor', 'Sensor only (brake lights ahead)'], ['eebl', 'Sensor + EEBL warning']] },
  { target: 'scenario', tab: 'scenario', panel: 'Drivers', key: 'hardBrake', label: 'Hard braking from', unit: 'm/s²', min: 1, max: 10, step: 0.5,
    note: 'Model parameters. A vehicle braking at least this hard is seen by the driver behind (brake lights) and, '
      + 'if equipped, sends an EEBL warning to equipped vehicles behind it within range D. The ETSI trigger condition '
      + 'for EEBL (TS 101 539-1, clause 6.3.4) is not used here. Default 6 m/s²; set the threshold of the implementation '
      + 'you compare with.' },
  { target: 'scenario', tab: 'scenario', panel: 'Drivers', key: 'sensorRange', label: 'Sensor range', unit: 'm', min: 5, max: 500, step: 5,
    note: 'Model parameter: a driver sees the brake lights of the vehicle ahead (or a crashed vehicle) when the gap is at most this distance.' },
  { target: 'scenario', tab: 'channel', panel: 'DENM (TS 103 831)', key: 'denmValidity', label: 'validityDuration', unit: 's', min: 1, max: 86400, step: 1 },
  { target: 'scenario', tab: 'channel', panel: 'DENM (TS 103 831)', key: 'repetitionInterval', label: 'repetitionInterval', unit: 's', min: 0, max: 10, step: 0.1 },
  { target: 'scenario', tab: 'channel', panel: 'DENM (TS 103 831)', key: 'repetitionDuration', label: 'repetitionDuration', unit: 's', min: 0, max: 600, step: 1,
    note: 'ETSI TS 103 831 v2.3.1: validityDuration defaults to 600 s (8.2.1.5); repetition only when both interval and duration '
      + 'are above 0, from referenceTime, never longer than the validity (6.1.2.3, 8.2.1.5). Receivers keep a message table and '
      + 'discard expired, repeated and older DENMs (8.4.2); the SSP check is not modelled. Model choices: the DENM is triggered '
      + 'when hard braking starts; no termination is sent (the end of an EEBL event is defined in TS 101 539-1, not used here).' },
  { target: 'scenario', tab: 'channel', panel: 'Range model', key: 'range', label: 'Range D', unit: 'm', min: 10, max: 2000, step: 10,
    note: 'Model parameter: vehicles closer than D can communicate. No loss or delay yet.' },
  { target: 'scenario', tab: 'channel', panel: 'EEBL warnings', key: 'latency', label: 'Latency', unit: 's', min: 0, max: 2, step: 0.01 },
  { target: 'scenario', tab: 'channel', panel: 'EEBL warnings', key: 'jitter', label: 'Jitter', unit: 's', min: 0, max: 1, step: 0.01 },
  { target: 'scenario', tab: 'channel', panel: 'EEBL warnings', key: 'loss', label: 'Loss', unit: '', min: 0, max: 1, step: 0.01 },
  { target: 'scenario', tab: 'channel', panel: 'EEBL warnings', key: 'seed', label: 'Seed', unit: '', min: 0, max: 999999, step: 1,
    note: 'Model parameters, not from a standard. Each EEBL warning (and each CAM) to a vehicle is lost with probability Loss; otherwise '
      + 'it arrives after Latency + Jitter × u (u uniform in [0, 1)). Brake lights have no delay. Random numbers come from '
      + 'the seed (CAMs use their own sequence, so they do not change the EEBL results), so a run can be reproduced.' },
  { target: 'scenario', tab: 'channel', panel: 'Measurement error (model)', key: 'posErrorLon', label: 'Position σ, along', unit: 'm', min: 0, max: 20, step: 0.1 },
  { target: 'scenario', tab: 'channel', panel: 'Measurement error (model)', key: 'posErrorLat', label: 'Position σ, across', unit: 'm', min: 0, max: 5, step: 0.05 },
  { target: 'scenario', tab: 'channel', panel: 'Measurement error (model)', key: 'speedError', label: 'Speed σ', unit: 'm/s', min: 0, max: 5, step: 0.1,
    note: 'Model parameters, not values of a standard: enter the accuracy of the positioning you want to test. Each '
      + 'message carries an independent Gaussian error with these standard deviations on what the sender reports: '
      + 'the DENM event position and the CAM position and speed. The receiver knows its own position exactly. Along the '
      + 'road, the error shifts the area behind the event that the DENM reaches; across, it can put the event into another '
      + 'lane: a warning for the own lane is then missed, or a vehicle in another lane brakes for nothing (false alarm). '
      + 'Errors have their own random numbers (one sequence for DENMs, one for CAMs).' },
  { target: 'scenario', tab: 'channel', panel: 'CAM (EN 302 637-2)', key: 'cam', type: 'toggle', label: 'CAM enabled' },
  { target: 'scenario', tab: 'channel', panel: 'CAM (EN 302 637-2)', key: 'camMode', type: 'choice', label: 'Mode',
    options: [['etsi', 'ETSI 6.1.3 (dynamic)'], ['fixed', 'Fixed rate']] },
  { target: 'scenario', tab: 'channel', panel: 'CAM (EN 302 637-2)', key: 'camCheck', label: 'T_CheckCamGen', unit: 's', min: 0.01, max: 0.1, step: 0.01, enabledBy: 'camMode=etsi' },
  { target: 'scenario', tab: 'channel', panel: 'CAM (EN 302 637-2)', key: 'camRate', label: 'Fixed rate', unit: 'Hz', min: 1, max: 10, step: 1, enabledBy: 'camMode=fixed',
    note: 'EN 302 637-2 v1.4.1, 6.1.3: a CAM when heading, position or speed changed by more than 4°, 4 m or 0.5 m/s since the '
      + 'last CAM, at least T_GenCamMin = 100 ms apart, otherwise after T_GenCam (default T_GenCamMax = 1 s; after a dynamics '
      + 'trigger it is kept for N_GenCam = 3 CAMs). The road is straight, so the heading never changes. Single hop to every '
      + 'equipped vehicle within range D, never forwarded (6.1.1). Model choices: T_CheckCamGen (the standard only requires at most '
      + 'T_GenCamMin), the first CAM at the start, no DCC. CAMs are shown, they do not change how drivers react. '
      + 'Each vehicle can override the mode in Properties > V2X live.' },
  { target: 'scenario', tab: 'channel', panel: 'ITS station (model)', key: 'potiRate', label: 'Position samples', unit: 'Hz', min: 0, max: 100, step: 1 },
  { target: 'scenario', tab: 'channel', panel: 'ITS station (model)', key: 'handover', label: 'Hand-over every', unit: 's', min: 0, max: 1, step: 0.01 },
  { target: 'scenario', tab: 'channel', panel: 'ITS station (model)', key: 'camLifetime', label: 'Max. wait', unit: 's', min: 0, max: 1, step: 0.01,
    note: 'Model parameters, not from a standard: how an implementation of the CAM sender may work inside the ITS '
      + 'station (see the Station tab). EN 302 637-2 v1.4.1 places the CA basic service between the data provisioning '
      + 'facilities, e.g. POTI for position and time (5.1, 5.3.2), and the networking & transport layer, to which it '
      + 'hands each CAM for single-hop broadcast (5.3.3, 5.3.4.1); "the most recent in-vehicle data shall be included" '
      + '(5.2), and generationDeltaTime is the time of the reference position (annex B.3, B.19). Position samples: '
      + 'the position is updated that many times per second, a CAM carries the newest sample, and no CAM is checked '
      + 'while the sample is the one of the last CAM (0: the exact state at each check). Hand-over every: a CAM waits '
      + 'for the next multiple of this interval before it is handed over (0: at once). Max. wait: a CAM older than this '
      + '(hand-over time minus sample time) is dropped instead (0: never). All 0 gives the ideal sender of the CAM panel.' },
  { target: 'vehicle', tab: 'vehicle', panel: 'Motion', key: 'x', label: 'Start position', unit: 'm', min: 0, max: 'roadLength', step: 1 },
  { target: 'vehicle', tab: 'vehicle', panel: 'Motion', key: 'lane', label: 'Lane', unit: '', min: 1, max: 'lanes', step: 1 },
  { target: 'vehicle', tab: 'vehicle', panel: 'Motion', key: 'speed', label: 'Initial speed', unit: 'm/s', min: 0, max: 70, step: 0.5 },
  { target: 'vehicle', tab: 'vehicle', panel: 'Motion', key: 'targetSpeed', label: 'Target speed', unit: 'm/s', min: 0, max: 70, step: 0.5, disabledBy: 'profile' },
  { target: 'vehicle', tab: 'vehicle', panel: 'Motion', key: 'accel', label: 'Acceleration', unit: 'm/s²', min: 0.1, max: 10, step: 0.1, disabledBy: 'profile',
    note: MOTION_NOTE },
  { target: 'vehicle', tab: 'vehicle', panel: 'Size', key: 'length', label: 'Length', unit: 'm', min: 2, max: 20, step: 0.1 },
  { target: 'vehicle', tab: 'vehicle', panel: 'Size', key: 'width', label: 'Width', unit: 'm', min: 1, max: 3, step: 0.1,
    note: 'Used for gaps and collisions (rear of the vehicle ahead) and sent in CAMs (vehicleLength, vehicleWidth). '
      + 'Default 4.9 × 1.9 m.' },
  { target: 'vehicle', tab: 'vehicle', panel: 'Driver', key: 'reactionTime', label: 'Reaction time', unit: 's', min: 0, max: 5, step: 0.1 },
  { target: 'vehicle', tab: 'vehicle', panel: 'Driver', key: 'brakeDecel', label: 'Brake decel.', unit: 'm/s²', min: 1, max: 10, step: 0.5 },
  { target: 'vehicle', tab: 'vehicle', panel: 'Driver', key: 'brakeJerk', label: 'Brake jerk', unit: 'm/s³', min: 0, max: 50, step: 1 },
  { target: 'vehicle', tab: 'vehicle', panel: 'Driver', key: 'equipped', type: 'toggle', label: 'V2X equipped' },
  { target: 'vehicle', tab: 'vehicle', panel: 'Driver', key: 'brakeEvent', type: 'toggle', label: 'Emergency brake event' },
  { target: 'vehicle', tab: 'vehicle', panel: 'Driver', key: 'brakeAt', label: 'Brake at', unit: 's', min: 0, max: 300, step: 0.1, enabledBy: 'brakeEvent',
    note: 'Model parameters. A reacting or emergency-braking vehicle brakes with its brake deceleration until it stops. '
      + 'Brake jerk 0: the full deceleration at once (a driver stamping on the pedal). Above 0: the deceleration rises '
      + 'linearly from 0 at that rate (automated braking through a jerk-limited controller); its system delay is the '
      + 'reaction time. Hard braking (brake lights seen, EEBL triggered) starts when the deceleration reaches the '
      + '"hard braking from" value.' },
  { target: 'vehicle', tab: 'live', panel: 'CAM of this vehicle', key: 'sendsCam', type: 'toggle', label: 'Sends CAM', enabledBy: 'equipped' },
  { target: 'vehicle', tab: 'live', panel: 'CAM of this vehicle', key: 'camMode', type: 'choice', label: 'Mode', enabledBy: 'sendsCam',
    options: [['default', 'Scenario setting'], ['etsi', 'ETSI 6.1.3 (dynamic)'], ['fixed', 'Fixed rate']] },
  { target: 'vehicle', tab: 'live', panel: 'CAM of this vehicle', key: 'camRate', label: 'Fixed rate', unit: 'Hz', min: 1, max: 10, step: 1, enabledBy: 'camMode=fixed',
    note: 'A vehicle can send CAMs another way than the others, for example V1 at a fixed 10 Hz like an implementation '
      + 'under test, the others by EN 302 637-2, 6.1.3. With Sends CAM off, the vehicle still receives CAMs. '
      + 'Changed in setup only (the run is replayed from these settings).' },
  { target: 'vehicle', tab: 'vehicle', panel: 'Speed profile', key: 'profile', type: 'points', maxItems: 10,
    newItem: (v, sc) => {
      const last = v.profile?.at(-1) ?? { s: v.x, v: v.speed };
      return { s: Math.min(sc.roadLength, Math.round(last.s + 50)), v: last.v };
    },
    fields: [
      { key: 's', label: 's', unit: 'm', min: 0, max: 'roadLength', step: 1 },
      { key: 'v', label: 'v', unit: 'm/s', min: 0, max: 70, step: 0.5 },
    ],
    note: 'Like waypoints with speeds: the speed changes linearly with position from the start (initial speed) '
      + 'through these points, and stays after the last one. When set, it replaces target speed and acceleration. '
      + 'A point with 0 m/s stops the vehicle there.' },
];

export const MAX_PROFILE_POINTS = 10;
const LOOK_AHEAD = 0.5; // m: speed is read slightly ahead, so a vehicle starting at 0 m/s can move off
const STOP_SPEED = 0.1; // m/s: below this, a vehicle at a zero-speed point is stopped there

// Speed profile (like waypoints with speeds): the speed is interpolated linearly by position between
// (start position, initial speed) and the profile points ahead of it; constant after the last point.
export function speedAt(v, x0, x) {
  let ps = x0;
  let pv = v.speed0 ?? v.speed; // the initial speed: while running, v.speed is the current speed
  if (x <= ps) return pv;
  for (const p of v.profile) {
    if (p.s <= x0) continue;
    if (x <= p.s) return pv + ((p.v - pv) * (x - ps)) / (p.s - ps);
    ps = p.s;
    pv = p.v;
  }
  return pv;
}

const SAMPLES = 16; // gap samples per step for the collision search

// Vehicles grouped by lane, each group front to back (positions at the start of the step).
function byLane(vehicles) {
  const lanes = new Map();
  for (const v of vehicles) {
    if (!lanes.has(v.lane)) lanes.set(v.lane, []);
    lanes.get(v.lane).push(v);
  }
  return [...lanes.values()].map((g) => g.sort((a, b) => b.x - a.x));
}

// Motion of a vehicle during one step, s in [0, dt]. Target/accel model: constant acceleration until
// the target speed is reached (possibly inside the step), then constant speed. Speed profile: constant
// acceleration from the speed at the start of the step to the profile speed ahead. Stopped vehicles stay.
function motionOf(v, dt, t0) {
  const m = { x0: v.x, v0: v.speed, a: 0, tSat: 0, vEnd: v.speed, freezeAt: Infinity, freezeX: 0 };
  if (v.crashed) { m.v0 = 0; m.vEnd = 0; return m; }
  if (v.braking && v.brakeJerk > 0) return brakeMotion(v.x, v.speed, t0 - v.brakeStart, v.brakeDecel, v.brakeJerk);
  if (v.profile?.length && !v.braking) {
    // dx/dt = v(x): one RK4 step gives the end position; inside the step the motion is taken with
    // constant acceleration through that end position (used by the collision search)
    const f = (x) => speedAt(v, v.x0, x + LOOK_AHEAD);
    const k1 = f(v.x);
    const k2 = f(v.x + (dt / 2) * k1);
    const k3 = f(v.x + (dt / 2) * k2);
    const k4 = f(v.x + dt * k3);
    const x1 = v.x + (dt / 6) * (k1 + 2 * k2 + 2 * k3 + k4);
    m.v0 = k1;
    m.a = (2 * (x1 - v.x - k1 * dt)) / (dt * dt);
    m.vEnd = k1 + m.a * dt;
    m.tSat = dt;
    m.vAfter = f(x1); // speed reported at the end of the step
    return m;
  }
  const dv = v.targetSpeed - v.speed;
  if (dv !== 0 && v.accel > 0) {
    m.a = Math.sign(dv) * v.accel;
    m.tSat = Math.min(dt, Math.abs(dv) / v.accel);
    m.vEnd = m.tSat < dt ? v.targetSpeed : v.speed + m.a * dt;
  }
  return m;
}

function posAt(m, s) {
  if (s >= m.freezeAt) return m.freezeX;
  if (m.next && s >= m.next.at) return posAt(m.next.m, s - m.next.at);
  const s1 = Math.min(s, m.tSat);
  const jerk = m.j ? (m.j * s1 * s1 * s1) / 6 : 0;
  return m.x0 + m.v0 * s1 + 0.5 * m.a * s1 * s1 + jerk + m.vEnd * Math.max(0, s - m.tSat);
}

function velAt(m, s) {
  if (s >= m.freezeAt) return 0;
  if (m.next && s >= m.next.at) return velAt(m.next.m, s - m.next.at);
  if (m.j) return s < m.tSat ? m.v0 + m.a * s + 0.5 * m.j * s * s : m.vEnd;
  if (m.vAfter !== undefined && s >= m.tSat) return m.vAfter;
  return s <= m.tSat ? m.v0 + m.a * s : m.vEnd;
}

// From time s on, the vehicle brakes with deceleration `decel` until it stops; with jerk > 0 the
// deceleration first rises linearly from 0 (see brakeMotion).
function brakeFrom(m, s, decel, jerk = 0) {
  const v0 = velAt(m, s);
  m.next = { at: s, m: jerk > 0 ? brakeMotion(posAt(m, s), v0, 0, decel, jerk)
    : { x0: posAt(m, s), v0, a: -decel, tSat: v0 / decel, vEnd: 0, freezeAt: Infinity, freezeX: 0 } };
}

// Jerk-limited braking from position x0 and speed v0, `tau` seconds after the brake start: the deceleration
// is min(J·(tau + s), D). A ramp segment (jerk -J) until D is reached or the vehicle stops, then constant D.
function brakeMotion(x0, v0, tau, D, J) {
  const a0 = -Math.min(J * tau, D);
  const ramp = (D + a0) / J; // time left until the full deceleration
  const end = { freezeAt: Infinity, freezeX: 0 };
  if (ramp <= 0) return { x0, v0, a: -D, tSat: v0 / D, vEnd: 0, ...end };
  // v0 + a0·s - J·s²/2 = 0
  const stop = (a0 + Math.sqrt(a0 * a0 + 2 * J * v0)) / J;
  if (stop <= ramp) return { x0, v0, a: a0, j: -J, tSat: stop, vEnd: 0, ...end };
  const m = { x0, v0, a: a0, j: -J, tSat: ramp, vEnd: v0 + a0 * ramp - 0.5 * J * ramp * ramp, ...end };
  const x1 = posAt(m, ramp);
  m.next = { at: ramp, m: { x0: x1, v0: m.vEnd, a: -D, tSat: m.vEnd / D, vEnd: 0, ...end } };
  return m;
}

// From time s on, the vehicle stands at x (collision).
function freeze(m, s, x) {
  if (s < m.freezeAt) { m.freezeAt = s; m.freezeX = x; }
}

export function defaultScenario() {
  return {
    roadLength: 500, // m
    timeStep: 0.05,  // s per simulation step
    range: 300,      // m, model parameter: two vehicles closer than this can communicate
    ...SCENARIO_DEFAULTS,
    vehicles: [
      newVehicle({ id: 1, x: 120, speed: 20, targetSpeed: 20, accel: 2 }),
      newVehicle({ id: 2, x: 80, speed: 20, targetSpeed: 30, accel: 2 }), // speeds up and hits V1 after about 6 s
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
    this.scenario = { ...SCENARIO_DEFAULTS, ...structuredClone(scenario) };
    this.time = 0;
    this.started = false;
    this.finished = false;
    this.vehicles = this.scenario.vehicles.map((v) => ({
      ...VEHICLE_DEFAULTS,
      ...DRIVER_DEFAULTS,
      ...v,
      targetSpeed: v.targetSpeed ?? v.speed ?? VEHICLE_DEFAULTS.targetSpeed, // default: keep the initial speed
      profile: v.profile ? [...v.profile].sort((a, b) => a.s - b.s) : undefined, // the setup keeps the user's order
      lane: Math.min(Math.max(1, Math.round(v.lane ?? 1)), this.scenario.lanes ?? 1), // a lane that exists
      x0: v.x,
      speed0: v.speed ?? VEHICLE_DEFAULTS.speed,
    }));
    this.links = this.computeLinks();
    this.rng = mulberry32(this.scenario.seed);
    this.queue = []; // pending DENM events: { t, type: 'tx' | 'rx', ... }
    // DENM traffic for drawing: { kind: 'tx', t, from, actionId } and
    // { kind: 'rx', t, arrives, from, to, actionId, lost } (numbers and ids only; rebuilt by a replay)
    this.messages = [];
    for (const v of this.vehicles) v.denmTable = new Map(); // receiving ITS-S message table (TS 103 831, 8.4.1.6)
    // CAMs (EN 302 637-2): one generator per equipped vehicle, their own random numbers, records for the views
    const sc = this.scenario;
    for (const v of this.vehicles) {
      const own = v.camMode === 'etsi' || v.camMode === 'fixed';
      v.camGen = sc.cam !== false && v.equipped && v.sendsCam !== false
        ? createCamGenerator({ mode: own ? v.camMode : sc.camMode, check: sc.camCheck, rate: own ? v.camRate : sc.camRate })
        : null;
    }
    this.camChecked = -1;
    this.camQueue = []; // generated CAMs waiting for the hand-over: { t, gen, ref, v, x, speed, accel, why, seq }
    this.camSeq = 0;
    for (const v of this.vehicles) { v.potiLast = null; v.camRef = null; } // newest position sample, sample of the last CAM
    this.camRng = mulberry32((this.scenario.seed ^ 0x5bd1e995) >>> 0);
    this.cam = createCamRecord();
    this.denmErrRng = mulberry32((sc.seed ^ 0x27d4eb2f) >>> 0); // measurement errors of DENMs
    this.camErrRng = mulberry32((sc.seed ^ 0x165667b1) >>> 0);  // and of CAMs
    this.collisions = []; // { t, follower, lead, closing }
    this.minGap = null;   // { value, t, follower, lead }: smallest gap, also inside steps
    // History stored by column (plain number arrays, one per vehicle): compact, and easy to plot or export.
    this.history = { t: [], x: {}, v: {} };
    for (const v of this.vehicles) {
      this.history.x[v.id] = [];
      this.history.v[v.id] = [];
    }
    this.record();
  }

  record() {
    const H = this.history;
    H.t.push(this.time);
    for (const v of this.vehicles) {
      H.x[v.id].push(v.x);
      H.v[v.id].push(v.speed);
    }
  }

  // Collisions inside the step. Neighbours are taken in the order at the START of the step (front to
  // back), so a follower cannot pass through the vehicle ahead within one step. The first contact of
  // each pair is found on the continuous motion (16 samples, then bisection); the earliest contact of
  // all pairs is applied first (both stop there, model), then the search repeats with the frozen
  // motion, so several collisions in one step happen in time order. this.minGap keeps the smallest gap.
  findCollisions(onRoad, motion, t0, dt) {
    const pairs = [];
    for (const order of byLane(onRoad)) {
      for (let i = 0; i + 1 < order.length; i++) {
        if (!(order[i].crashed && order[i + 1].crashed)) pairs.push({ lead: order[i], f: order[i + 1] });
      }
    }
    const gapOf = (p) => (s) => posAt(motion.get(p.lead), s) - p.lead.length - posAt(motion.get(p.f), s);
    const firstContact = (p) => {
      const gap = gapOf(p);
      if (gap(0) <= 0) return 0;
      let prev = 0;
      for (let k = 1; k <= SAMPLES; k++) {
        const s = (dt * k) / SAMPLES;
        if (gap(s) <= 0) {
          let lo = prev;
          let hi = s;
          for (let j = 0; j < 40; j++) {
            const mid = (lo + hi) / 2;
            if (gap(mid) <= 0) hi = mid; else lo = mid;
          }
          return hi;
        }
        prev = s;
      }
      return null;
    };

    for (;;) {
      let next = null;
      for (const p of pairs) {
        if (p.hit) continue;
        const s = firstContact(p);
        if (s !== null && (!next || s < next.s)) next = { p, s };
      }
      if (!next) break;
      const { p, s } = next;
      p.hit = true;
      const ml = motion.get(p.lead);
      const mf = motion.get(p.f);
      const closing = velAt(mf, s) - velAt(ml, s);
      const xl = posAt(ml, s);
      freeze(ml, s, xl);
      freeze(mf, s, xl - p.lead.length); // no overlap
      const t = t0 + s;
      this.collisions.push({ t, follower: p.f.id, lead: p.lead.id, closing });
      if (!this.minGap || this.minGap.value > 0) this.minGap = { value: 0, t, follower: p.f.id, lead: p.lead.id }; // exact contact time
      this.log.add(t, 'COLLISION', `V${p.f.id} hit the rear of V${p.lead.id}, closing speed ${closing.toFixed(1)} m/s`);
      for (const v of [p.f, p.lead]) {
        v.x = posAt(motion.get(v), dt);
        v.speed = 0;
        v.targetSpeed = 0;
        v.crashed = true;
        v.crashedAt ??= t;
      }
    }

    // smallest gap inside the step, on the final motion
    for (const p of pairs) {
      const gap = gapOf(p);
      for (let k = 0; k <= SAMPLES; k++) {
        const s = (dt * k) / SAMPLES;
        const g = Math.max(0, gap(s));
        if (!this.minGap || g < this.minGap.value) this.minGap = { value: g, t: t0 + s, follower: p.f.id, lead: p.lead.id };
      }
    }
  }

  // Events inside the step, in time order at their exact times:
  //   - a vehicle starts braking at its brake event (brakeAt) or at its reaction time after a warning;
  //   - sensor (modes sensor and eebl): a driver sees the brake lights of the vehicle directly ahead (or that
  //     vehicle stopped after a crash) when the gap is at most sensorRange, and reacts after the reaction time;
  //   - eebl: a hard-braking equipped vehicle originates an EEBL DENM (js/denm.js); its transmissions
  //     (first, repetitions, cancellation) reach equipped vehicles behind it within range D through the
  //     channel; a receiver whose DEN service creates a new ACTIVE entry warns its driver.
  applyBrakeEvents(onRoad, motion, t0, dt) {
    const sc = this.scenario;
    const mode = sc.mode ?? 'none';
    const tEnd = t0 + dt;
    const due = (v) => (v.crashed || v.braking ? Infinity : Math.min(v.brakeEvent ? Math.max(v.brakeAt, t0) : Infinity, v.reactAt ?? Infinity));
    for (;;) {
      if (mode !== 'none') this.detectBrakeLights(onRoad, motion, t0, dt);
      let v = null;
      for (const u of onRoad) if (due(u) < tEnd && (!v || due(u) < due(v))) v = u;
      let q = -1;
      for (let i = 0; i < this.queue.length; i++) if (this.queue[i].t < tEnd && (q < 0 || this.queue[i].t < this.queue[q].t)) q = i;
      if (!v && q < 0) break;
      if (q >= 0 && (!v || this.queue[q].t < due(v))) {
        this.handleQueued(this.queue.splice(q, 1)[0], onRoad, motion, t0);
        continue;
      }
      const at = due(v);
      const cause = v.reactAt !== undefined && v.reactAt <= at ? 'reacts' : 'emergency brake';
      const m = motion.get(v);
      v.braking = true;
      v.brakeStart = at;
      v.brakeCause = cause === 'reacts' ? v.reactCause : 'event';
      v.targetSpeed = 0;
      v.accel = v.brakeDecel;
      brakeFrom(m, at - t0, v.brakeDecel, v.brakeJerk);
      this.log.add(at, `V${v.id}`, `${cause}: brakes at ${v.brakeDecel} m/s²${v.brakeJerk > 0 ? `, jerk ${v.brakeJerk} m/s³` : ''}`);
      // hard braking from the time the deceleration reaches hardBrake (at once without a jerk limit);
      // never if the vehicle stops before (inside the ramp: after sqrt(2 v0 / J))
      if (v.brakeDecel >= sc.hardBrake) {
        const rise = v.brakeJerk > 0 ? sc.hardBrake / v.brakeJerk : 0;
        if (rise === 0 || rise < Math.sqrt((2 * velAt(m, at - t0)) / v.brakeJerk)) {
          v.hardAt = at + rise;
          if (mode === 'eebl' && v.equipped) {
            if (rise === 0) this.originateDenm(v, at, onRoad, motion, t0);
            else this.queue.push({ t: v.hardAt, type: 'trigger', v });
          }
        }
      }
    }
  }

  // A driver reacts once to the vehicle directly ahead (order at the start of the step): its brake lights
  // (hard braking, on until it stops and while it stands) or a crashed vehicle, within sensorRange.
  detectBrakeLights(onRoad, motion, t0, dt) {
    const sc = this.scenario;
    for (const order of byLane(onRoad)) for (let i = 0; i + 1 < order.length; i++) {
      const lead = order[i];
      const f = order[i + 1];
      const visible = lead.hardAt !== undefined || lead.crashed;
      if (!visible || f.lightsSeen || f.braking || f.crashed) continue;
      const from = lead.crashed && lead.hardAt === undefined ? Math.max(0, (lead.crashedAt ?? t0) - t0) : Math.max(0, lead.hardAt - t0);
      if (from >= dt) continue;
      const ml = motion.get(lead);
      const mf = motion.get(f);
      const far = (s) => posAt(ml, s) - lead.length - posAt(mf, s) - sc.sensorRange;
      let hit = far(from) <= 0 ? from : null;
      for (let k = 1, prev = from; k <= SAMPLES && hit === null; k++) {
        const s = from + ((dt - from) * k) / SAMPLES;
        if (far(s) <= 0) {
          let lo = prev;
          let hi = s;
          for (let j = 0; j < 40; j++) { const mid = (lo + hi) / 2; if (far(mid) <= 0) hi = mid; else lo = mid; }
          hit = hi;
        }
        prev = s;
      }
      if (hit === null) continue;
      f.lightsSeen = true;
      const at = t0 + hit;
      f.lightsAt = at;
      this.scheduleReaction(f, at, `sees ${lead.crashed && !lead.braking ? 'the crashed' : 'the brake lights of'} V${lead.id}`, 'lights');
    }
  }

  // cause: 'lights' | 'EEBL' (kept for the earliest reaction)
  scheduleReaction(u, at, what, cause) {
    const t = at + u.reactionTime;
    if (u.braking || u.crashed || (u.reactAt !== undefined && u.reactAt <= t)) return;
    u.reactAt = t;
    u.reactCause = cause;
    u.warnedAt ??= at;
    this.log.add(at, `V${u.id}`, `${what}, reacts at ${t.toFixed(2)} s`);
  }

  // AppDENM_trigger at the start of hard braking (TS 103 831 v2.3.1, 6.1.2.1-6.1.2.3, 8.2.1.5):
  // actionId = originating station / sequence number; detectionTime = referenceTime = trigger time;
  // repetitions from referenceTime. No termination is sent: the end of an EEBL event is defined in
  // ETSI TS 101 539-1, which is not used here; a vehicle that stopped after emergency braking stays a hazard.
  originateDenm(v, at, onRoad, motion, t0) {
    const sc = this.scenario;
    v.denmSeq = (v.denmSeq ?? 0) + 1;
    const denm = {
      actionId: `${v.id}/${v.denmSeq}`, stationId: v.id, eventType: EEBL_EVENT,
      eventPosition: { x: posAt(motion.get(v), at - t0), y: laneY(v.lane, this.scenario.lanes ?? 1) },
      detectionTime: at, referenceTime: at, validityDuration: sc.denmValidity ?? DEFAULT_VALIDITY, termination: null,
    };
    // measurement error of the reported event position (model): along the road it moves the destination area
    denm.errLon = sc.posErrorLon > 0 ? sc.posErrorLon * gaussian(this.denmErrRng) : 0;
    if (sc.posErrorLat > 0) denm.eventPosition.y += sc.posErrorLat * gaussian(this.denmErrRng);
    denm.eventPosition.x += denm.errLon;
    this.log.add(at, 'DENM', `V${v.id} triggers EEBL DENM ${denm.actionId}`);
    this.transmit(v, denm, at, onRoad, motion, t0);
    for (const t of repetitionTimes(denm, sc.repetitionInterval, sc.repetitionDuration)) this.queue.push({ t, type: 'tx', v, denm });
  }

  // One transmission: every equipped vehicle behind the sender within range D gets it through the channel
  // (model: loss with probability `loss`, otherwise delay latency + jitter·u; random numbers from the seed).
  transmit(v, denm, at, onRoad, motion, t0) {
    const sc = this.scenario;
    const pos = (u) => posAt(motion.get(u), at - t0);
    const xv = pos(v) + (denm.errLon ?? 0); // the area is set from the reported position
    this.messages.push({ kind: 'tx', t: at, from: v.id, actionId: denm.actionId });
    for (const u of onRoad) {
      if (u === v || !u.equipped || u.crashed) continue;
      const xu = pos(u);
      if (xu >= xv || xv - xu > sc.range) continue;
      if (sc.loss > 0 && this.rng() < sc.loss) {
        this.log.add(at, 'DENM', `${denm.actionId} to V${u.id}: lost`);
        this.messages.push({ kind: 'rx', t: at, arrives: at, from: v.id, to: u.id, actionId: denm.actionId, lost: true });
        continue;
      }
      const arrives = at + sc.latency + (sc.jitter > 0 ? sc.jitter * this.rng() : 0);
      this.messages.push({ kind: 'rx', t: at, arrives, from: v.id, to: u.id, actionId: denm.actionId, lost: false });
      this.queue.push({ t: arrives, type: 'rx', u, denm });
    }
  }

  handleQueued(ev, onRoad, motion, t0) {
    if (ev.type === 'trigger') {
      if (!ev.v.crashed) this.originateDenm(ev.v, ev.t, onRoad, motion, t0);
    } else if (ev.type === 'tx') {
      this.transmit(ev.v, ev.denm, ev.t, onRoad, motion, t0);
    } else if (ev.type === 'rx') {
      const u = ev.u;
      if (u.crashed || u.done) return;
      const r = receiveDenm(u.denmTable, ev.denm, ev.t);
      if (r.action === 'discard') return;
      if (r.action === 'create' && ev.denm.eventType === EEBL_EVENT) {
        // relevance (application): the event lies in the receiver's lane
        const dy = Math.abs(ev.denm.eventPosition.y - laneY(u.lane, this.scenario.lanes ?? 1));
        const sameLane = this.vehicles.find((o) => o.id === ev.denm.stationId)?.lane === u.lane; // truth, for counting
        if (dy > LANE_WIDTH / 2 + 1e-9) {
          u.ignored = (u.ignored ?? 0) + 1;
          if (sameLane) u.missed = (u.missed ?? 0) + 1;
          this.log.add(ev.t, 'EEBL', `V${u.id} receives ${ev.denm.actionId} from V${ev.denm.stationId}: not relevant (other lane)${sameLane ? ' — missed: the reported position is off by the error' : ''}`);
          return;
        }
        if (!sameLane) {
          u.falseAlarm = (u.falseAlarm ?? 0) + 1;
          this.log.add(ev.t, 'EEBL', `V${u.id}: false alarm, the reported event position falls into its lane`);
        }
        u.denmInformed = (u.denmInformed ?? 0) + 1;
        u.eeblAt ??= ev.t;
        this.log.add(ev.t, 'EEBL', `V${u.id} receives ${ev.denm.actionId} from V${ev.denm.stationId}`);
        this.scheduleReaction(u, ev.t, 'EEBL warning', 'EEBL');
      }
    }
  }

  // CAMs at the check instants inside the step, on the final motion of the step (after brakes and collisions).
  // Single hop to every equipped vehicle within range D, ahead or behind (EN 302 637-2, 6.1.1); the channel
  // model is the one of the EEBL warnings, with its own random numbers. The ITS station model (potiRate,
  // handover, camLifetime; 0: ideal) decides which position a CAM carries and when it is handed over.
  generateCams(onRoad, motion, t0, dt) {
    const sc = this.scenario;
    if (sc.cam === false) return;
    const t1 = t0 + dt;
    const rate = sc.potiRate ?? 0;
    // state of v at time t of this step (position, speed, acceleration), from its motion
    const stateAt = (v, t) => {
      const m = motion.get(v);
      const s = Math.max(0, t - t0);
      const speed = velAt(m, s);
      const h = Math.min(1e-3, dt);
      const accel = s >= h ? (speed - velAt(m, s - h)) / h : (velAt(m, s + h) - speed) / h;
      return { t, x: posAt(m, s), speed, accel };
    };
    // the newest position sample at t: in this step from the motion, otherwise the one kept from a step before
    const sampleAt = (v, t) => {
      const ts = sampleTime(t, rate);
      return ts >= t0 - 1e-9 || !v.potiLast ? stateAt(v, ts) : v.potiLast;
    };
    // check instants of every sender (each has its own period), in time order, then vehicle order
    const checks = [];
    for (const v of onRoad) if (v.camGen) for (const tc of v.camGen.checkTimes(this.camChecked, t1)) checks.push({ tc, v });
    checks.sort((a, b) => a.tc - b.tc);
    for (const { tc, v } of checks) {
      const smp = rate > 0 ? sampleAt(v, tc) : stateAt(v, tc);
      if (rate > 0 && v.camRef !== null && Math.abs(smp.t - v.camRef) < 1e-9) continue; // no new sample yet
      const why = v.camGen.check(tc, { x: smp.x, speed: smp.speed, heading: 0 });
      if (!why) continue;
      v.camRef = smp.t;
      // reported position and speed with the measurement error (model); the radio range uses the true positions
      const ex = sc.posErrorLon > 0 ? sc.posErrorLon * gaussian(this.camErrRng) : 0;
      const es = sc.speedError > 0 ? sc.speedError * gaussian(this.camErrRng) : 0;
      this.camQueue.push({ t: handoverTime(tc, sc.handover ?? 0), gen: tc, ref: smp.t, v,
        x: smp.x + ex, speed: smp.speed + es, accel: smp.accel, why, seq: this.camSeq++ });
    }
    // hand-over inside this step, in time order (then generation order); the queue keeps the later ones
    this.camQueue.sort((a, b) => a.t - b.t || a.seq - b.seq);
    const receivers = onRoad.filter((v) => v.equipped);
    while (this.camQueue.length && this.camQueue[0].t <= t1 + 1e-9) {
      const q = this.camQueue.shift();
      if (!motion.has(q.v)) continue; // the sender left the road before the hand-over
      if (sc.camLifetime > 0 && q.t - q.ref > sc.camLifetime + 1e-9) {
        this.cam.drop(q.t, q.v.id, q.why, q.gen, q.ref);
        continue;
      }
      const s = Math.max(0, q.t - t0);
      const xs = posAt(motion.get(q.v), s);
      const tx = this.cam.send(q.t, q.v.id, q.x, q.speed, q.accel, q.why, q.gen, q.ref);
      for (const u of receivers) {
        if (u === q.v || Math.abs(posAt(motion.get(u), s) - xs) > sc.range) continue;
        if (sc.loss > 0 && this.camRng() < sc.loss) { this.cam.receive(tx, u.id, q.t, true); continue; }
        this.cam.receive(tx, u.id, q.t + sc.latency + (sc.jitter > 0 ? sc.jitter * this.camRng() : 0), false);
      }
    }
    // keep the newest sample of each sender for the checks of later steps
    if (rate > 0) for (const v of onRoad) if (v.camGen) {
      const ts = sampleTime(t1, rate);
      if (ts >= t0 - 1e-9) v.potiLast = stateAt(v, ts);
    }
    this.camChecked = t1;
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
    const t0 = this.time;
    const onRoad = this.vehicles.filter((v) => !v.done);
    const motion = new Map(onRoad.map((v) => [v, motionOf(v, dt, t0)]));
    this.applyBrakeEvents(onRoad, motion, t0, dt);
    this.findCollisions(onRoad, motion, t0, dt);
    this.generateCams(onRoad, motion, t0, dt);
    this.time = t0 + dt;
    this.cam.deliver(this.time);
    for (const v of onRoad) {
      if (v.crashed) continue;
      const m = motion.get(v);
      v.x = posAt(m, dt);
      v.speed = velAt(m, dt);
      if (v.profile?.length && !v.braking) {
        const zero = v.profile.find((p) => p.v === 0 && p.s > v.x0 && p.s >= v.x - 1);
        if (v.speed < STOP_SPEED && zero && zero.s - v.x <= 1) {
          v.x = zero.s;
          v.speed = 0;
          v.targetSpeed = 0;
        }
      }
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
    this.record();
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

// Speeds of one vehicle driving alone (no collisions), from the same core: the "planned" profile.
export function plannedTrace(scenario, vehicle, tMax) {
  const sim = new Simulation({ ...scenario, vehicles: [vehicle] }, SILENT_LOG);
  while (!sim.finished && sim.time < tMax) sim.step();
  return { t: sim.history.t, v: sim.history.v[vehicle.id] };
}
