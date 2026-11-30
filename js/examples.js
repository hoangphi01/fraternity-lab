// Example scenarios for demos. Followers do not react yet (no driver or V2X model): these runs are
// the baseline that warning messages such as DENM (EEBL) are meant to improve.
import { defaultScenario, newVehicle, SCENARIO_DEFAULTS } from './sim.js';

export const EXAMPLES = [
  {
    name: 'Rear-end collision',
    description: 'V2 speeds up from 20 to 30 m/s and reaches V1, which keeps 20 m/s.',
    // hand: gap 35.1 m; 25 m closed while V2 speeds up (5 s), 10.1 m at 10 m/s -> 6.01 s
    expect: { collisions: 1, firstCollisionAt: 6.01, check: 'hand' },
    scenario: defaultScenario(),
  },
  {
    name: 'Safe following',
    description: 'Two vehicles at the same speed keep their gap to the end of the road.',
    // hand: equal speeds, gap 120 - 4.9 - 80 = 35.1 m
    expect: { collisions: 0, minGap: 35.1, check: 'hand' },
    scenario: {
      roadLength: 500, timeStep: 0.05, range: 300, ...SCENARIO_DEFAULTS,
      vehicles: [
        newVehicle({ id: 1, x: 120, speed: 20, targetSpeed: 20, accel: 2 }),
        newVehicle({ id: 2, x: 80, speed: 20, targetSpeed: 20, accel: 2 }),
      ],
    },
  },
  {
    name: 'Lead vehicle brakes (5 vehicles)',
    description: 'V1 brakes hard to a stop (6 m/s²); the followers keep 20 m/s with 30 m spacing and do not react.',
    // hand: gap 25.1 m closes as 3 t² while V1 brakes -> first collision at sqrt(25.1 / 3) = 2.8925 s
    expect: { collisions: 4, firstCollisionAt: 2.8925, check: 'hand' },
    scenario: {
      roadLength: 500, timeStep: 0.05, range: 300, ...SCENARIO_DEFAULTS,
      vehicles: [
        newVehicle({ id: 1, x: 200, speed: 20, targetSpeed: 0, accel: 6 }),
        newVehicle({ id: 2, x: 170, speed: 20, targetSpeed: 20, accel: 2 }),
        newVehicle({ id: 3, x: 140, speed: 20, targetSpeed: 20, accel: 2 }),
        newVehicle({ id: 4, x: 110, speed: 20, targetSpeed: 20, accel: 2 }),
        newVehicle({ id: 5, x: 80, speed: 20, targetSpeed: 20, accel: 2 }),
      ],
    },
  },
  {
    name: 'Speed profile (waypoints)',
    description: 'V1 follows a speed profile: 15 m/s at the start, 25 m/s at 150 m, 5 m/s at 300 m, 20 m/s at 420 m. V2 drives 18 m/s behind and catches up while V1 slows down.',
    // regression value computed by the tool (no closed form); the same to 0.1 ms for dt from 0.2 to 0.002 s
    expect: { collisions: 1, firstCollisionAt: 14.6097, check: 'regression' },
    scenario: {
      roadLength: 500, timeStep: 0.05, range: 300, ...SCENARIO_DEFAULTS,
      vehicles: [
        newVehicle({ id: 1, x: 60, speed: 15, targetSpeed: 15, accel: 2, profile: [{ s: 150, v: 25 }, { s: 300, v: 5 }, { s: 420, v: 20 }] }),
        newVehicle({ id: 2, x: 20, speed: 18, targetSpeed: 18, accel: 2 }),
      ],
    },
  },
  {
    name: 'EEBL: emergency brake, 5 vehicles',
    description: 'V1 brakes at 6 m/s² at t = 1 s; four followers at 20 m/s with 22 m spacing (17.1 m gap, less than '
      + '20 m/s × 1 s reaction). Sensor only: a chain of 4 collisions. Sensor + EEBL: equipped followers all brake 1 s after V1; '
      + 'only V2, directly behind, still hits it. Use Compare in Results.',
    // hand (V2 -> V1): V1 stops at 4.333 s, rear at 298.433 m; V2 brakes from 268 m at t = 2 s:
    // 20 s - 3 s² = 30.433 -> s = 2.350 -> 4.350 s, closing speed 20 - 6 * 2.35 = 5.9 m/s
    expect: { collisions: 1, firstCollisionAt: 4.350, check: 'hand' },
    scenario: {
      roadLength: 600, timeStep: 0.05, range: 300, ...SCENARIO_DEFAULTS, mode: 'eebl',
      vehicles: [
        newVehicle({ id: 1, x: 250, brakeEvent: true, brakeAt: 1 }),
        newVehicle({ id: 2, x: 228 }),
        newVehicle({ id: 3, x: 206 }),
        newVehicle({ id: 4, x: 184 }),
        newVehicle({ id: 5, x: 162 }),
      ],
    },
  },
  {
    name: 'Automated braking (jerk-limited)',
    description: 'Same five vehicles as the EEBL example, but automated: system delay 0.1 s (reaction time) and a jerk '
      + 'limit of 10 m/s³ (illustrative values; enter your measured ones). Hard braking (brake lights, EEBL) starts when '
      + 'the deceleration reaches 6 m/s², 0.6 s after the brake start.',
    // hand: every follower starts braking 0.6 s + 0.1 s = 0.7 s after the vehicle ahead with the same braking
    // profile, so each gap shrinks by 20 m/s × 0.7 s = 14 m: 17.1 -> 3.1 m, no collision
    expect: { collisions: 0, minGap: 3.1, check: 'hand' },
    scenario: {
      roadLength: 600, timeStep: 0.05, range: 300, ...SCENARIO_DEFAULTS, mode: 'eebl',
      vehicles: [250, 228, 206, 184, 162].map((x, i) => newVehicle({
        id: i + 1, x, reactionTime: 0.1, brakeJerk: 10, ...(i === 0 ? { brakeEvent: true, brakeAt: 1 } : {}),
      })),
    },
  },
  {
    name: 'Two lanes: EEBL only for the braking lane',
    description: 'V1 (lane 1) brakes hard at 1 s. V2 drives in lane 2, 10 m behind V1: it receives the EEBL warning '
      + 'but the event is in another lane, so it does not react, and it passes V1. V3 (lane 1) is warned and brakes.',
    // hand: V3 is 45.1 m behind V1's rear and brakes 1 s later (reaction time) with the same deceleration:
    // the gap shrinks by 20 m/s × 1 s = 20 m -> 25.1 m; V2 is alone in lane 2
    expect: { collisions: 0, minGap: 25.1, check: 'hand' },
    scenario: {
      roadLength: 600, timeStep: 0.05, range: 300, ...SCENARIO_DEFAULTS, mode: 'eebl', lanes: 2,
      vehicles: [
        newVehicle({ id: 1, x: 250, lane: 1, brakeEvent: true, brakeAt: 1 }),
        newVehicle({ id: 2, x: 240, lane: 2 }),
        newVehicle({ id: 3, x: 200, lane: 1 }),
      ],
    },
  },
  {
    name: 'Coming into range',
    description: 'V2 starts 300 m behind V1 (range D = 250 m), closes in while slowing to V1’s speed, and stays in range.',
    // hand: closing speed 10 m/s falls to 0 at 0.5 m/s² -> 100 m closed, gap 295.1 - 100 = 195.1 m
    expect: { collisions: 0, minGap: 195.1, check: 'hand' },
    scenario: {
      roadLength: 1000, timeStep: 0.05, range: 250, ...SCENARIO_DEFAULTS,
      vehicles: [
        newVehicle({ id: 1, x: 400, speed: 15, targetSpeed: 15, accel: 2 }),
        newVehicle({ id: 2, x: 100, speed: 25, targetSpeed: 15, accel: 0.5 }),
      ],
    },
  },
];
