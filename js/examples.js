// Example scenarios for demos. Followers do not react yet (no driver or V2X model): these runs are
// the baseline that warning messages such as DENM (EEBL) are meant to improve.
import { defaultScenario } from './sim.js';

export const EXAMPLES = [
  {
    name: 'Rear-end collision',
    description: 'V2 speeds up from 20 to 30 m/s and reaches V1, which keeps 20 m/s.',
    expect: 'collision',
    scenario: defaultScenario(),
  },
  {
    name: 'Safe following',
    description: 'Two vehicles at the same speed keep their gap to the end of the road.',
    expect: 'no-collision',
    scenario: {
      roadLength: 500, timeStep: 0.05, range: 300,
      vehicles: [
        { id: 1, x: 120, speed: 20, targetSpeed: 20, accel: 2 },
        { id: 2, x: 80, speed: 20, targetSpeed: 20, accel: 2 },
      ],
    },
  },
  {
    name: 'Lead vehicle brakes (5 vehicles)',
    description: 'V1 brakes hard to a stop (6 m/s²); the followers keep 20 m/s with 30 m spacing and do not react.',
    expect: 'collision',
    scenario: {
      roadLength: 500, timeStep: 0.05, range: 300,
      vehicles: [
        { id: 1, x: 200, speed: 20, targetSpeed: 0, accel: 6 },
        { id: 2, x: 170, speed: 20, targetSpeed: 20, accel: 2 },
        { id: 3, x: 140, speed: 20, targetSpeed: 20, accel: 2 },
        { id: 4, x: 110, speed: 20, targetSpeed: 20, accel: 2 },
        { id: 5, x: 80, speed: 20, targetSpeed: 20, accel: 2 },
      ],
    },
  },
  {
    name: 'Speed profile (waypoints)',
    description: 'V1 follows a speed profile: 15 m/s at the start, 25 m/s at 150 m, 5 m/s at 300 m, 20 m/s at 420 m. V2 drives 18 m/s behind and catches up while V1 slows down.',
    expect: 'collision',
    scenario: {
      roadLength: 500, timeStep: 0.05, range: 300,
      vehicles: [
        { id: 1, x: 60, speed: 15, targetSpeed: 15, accel: 2, profile: [{ s: 150, v: 25 }, { s: 300, v: 5 }, { s: 420, v: 20 }] },
        { id: 2, x: 20, speed: 18, targetSpeed: 18, accel: 2 },
      ],
    },
  },
  {
    name: 'Coming into range',
    description: 'V2 starts 300 m behind V1 (range D = 250 m), closes in while slowing to V1’s speed, and stays in range.',
    expect: 'no-collision',
    scenario: {
      roadLength: 1000, timeStep: 0.05, range: 250,
      vehicles: [
        { id: 1, x: 400, speed: 15, targetSpeed: 15, accel: 2 },
        { id: 2, x: 100, speed: 25, targetSpeed: 15, accel: 0.5 },
      ],
    },
  },
];
