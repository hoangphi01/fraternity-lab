// Tests of the driver reaction model (sensor-only: brake lights of the vehicle ahead) and of EEBL
// warnings (equipped vehicles behind within range D). All values are model parameters.
import assert from 'node:assert/strict';
const base = new URL('../js/', import.meta.url).href;
const { Simulation } = await import(base + 'sim.js');
const { EventLog } = await import(base + 'log.js');
const { computeMetrics } = await import(base + 'metrics.js');

const runSc = (sc) => { const r = new Simulation(sc, new EventLog()); for (let i = 0; i < 200000 && !r.finished && r.time < 300; i++) r.step(); return r; };
const car = (id, x, extra = {}) => ({ id, x, speed: 20, targetSpeed: 20, accel: 2, reactionTime: 1, brakeDecel: 6, equipped: true, brakeEvent: false, brakeAt: 0, ...extra });
const chain = (mode, spacing, n, dt = 0.05) => ({
  roadLength: 1000, timeStep: dt, range: 300, mode, hardBrake: 4,
  vehicles: Array.from({ length: n }, (_, i) => car(i + 1, 400 - i * spacing, i === 0 ? { brakeEvent: true, brakeAt: 1 } : {})),
});

// 1. no reaction model ('none'): the follower does not brake (old behaviour)
{
  const r = runSc(chain('none', 30, 2));
  assert.equal(r.collisions.length, 1, 'follower keeps 20 m/s and hits');
}

// 2. sensor-only, 2 vehicles, gap 25.1 m: both brake the same way, 1 s apart -> gap shrinks by v*t_r = 20 m
{
  const r = runSc(chain('sensor', 30, 2));
  const m = computeMetrics(r);
  assert.equal(r.collisions.length, 0);
  assert.ok(Math.abs(m.minGap.value - 5.1) < 1e-3, `min gap ${m.minGap.value}`);
  const v2 = r.vehicles.find((v) => v.id === 2);
  assert.ok(Math.abs(v2.brakeStart - 2) < 1e-9, `V2 starts braking at ${v2.brakeStart}`);
}

// 3. sensor-only, gap 15.1 m < 20 m (= v * t_r): collision; the time must not depend on the time step
{
  const a = runSc(chain('sensor', 20, 2, 0.05));
  const b = runSc(chain('sensor', 20, 2, 0.01));
  assert.equal(a.collisions.length, 1);
  assert.ok(Math.abs(a.collisions[0].t - b.collisions[0].t) < 1e-3, 'reaction timing is exact inside a step');
}

// 4. EEBL: all equipped vehicles behind within D brake 1 s after the lead (not 1 s after the one ahead)
{
  const r = runSc(chain('eebl', 30, 5));
  for (const id of [2, 3, 4, 5]) {
    const v = r.vehicles.find((o) => o.id === id);
    assert.ok(Math.abs(v.brakeStart - 2) < 1e-9, `V${id} brakes at ${v.brakeStart}`);
  }
  // sensor-only chain: each vehicle 1 s after the one ahead
  const s = runSc(chain('sensor', 30, 5));
  assert.deepEqual(s.vehicles.map((v) => Number(v.brakeStart.toFixed(6))), [1, 2, 3, 4, 5]);
  assert.equal(s.collisions.length, 0, 'gap 25.1 m > 20 m for every pair');
}

// 5. EEBL helps where sensor-only fails: spacing 22 m (gap 17.1 m < 20 m)
{
  const s = runSc(chain('sensor', 22, 5));
  const e = runSc(chain('eebl', 22, 5));
  assert.ok(s.collisions.length > 0, 'sensor-only: chain collisions');
  assert.ok(e.collisions.length < s.collisions.length, `EEBL: fewer collisions (${e.collisions.length} vs ${s.collisions.length})`);
}

// 6. not equipped, or out of range D: no EEBL warning, only brake lights
{
  const sc = chain('eebl', 30, 3);
  sc.vehicles[2].equipped = false;
  const r = runSc(sc);
  assert.ok(Math.abs(r.vehicles[2].brakeStart - 3) < 1e-9, 'unequipped V3 reacts to the brake lights of V2');
  const far = chain('eebl', 30, 3);
  far.range = 50; // V3 is 60 m behind V1
  assert.ok(Math.abs(runSc(far).vehicles[2].brakeStart - 3) < 1e-9, 'V3 out of range: brake lights only');
}

// 7. a soft brake event (below hardBrake) does not trigger reactions
{
  const sc = chain('eebl', 30, 2);
  sc.vehicles[0].brakeDecel = 3;
  const r = runSc(sc);
  assert.equal(r.vehicles[1].brakeStart, undefined, 'no reaction to braking below the hard-brake threshold');
}

console.log('all reaction tests passed');
