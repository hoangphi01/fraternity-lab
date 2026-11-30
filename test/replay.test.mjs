// Tests of importing recorded positions (simulator CSV: host_timestamp,ros_domain_id,x,y,z) with synthetic data:
// the expected values are known by construction. No recorded data is stored in the repository.
import assert from 'node:assert/strict';
const base = new URL('../js/', import.meta.url).href;
const { parsePositionsCSV, buildRecording, scenarioFromRecording } = await import(base + 'replay.js');
const { compareRecording } = await import(base + 'replay.js');

// two vehicles driving in -x at 20 m/s on y = 2; vehicle 1 leads by 30 m and brakes at 6 m/s² from t = 5 s
function synth() {
  const rows = ['host_timestamp,ros_domain_id,x,y,z'];
  const T0 = 1700000000.5; // any Unix time
  for (let k = 0; k <= 150; k++) {
    const t = k * 0.1;
    const s1 = t < 5 ? 20 * t : 100 + Math.max(0, 20 * Math.min(t - 5, 20 / 6) - 3 * Math.min(t - 5, 20 / 6) ** 2);
    const s2 = 20 * t;
    rows.push(`${(T0 + t).toFixed(3)},1,${(1000 - (30 + s1)).toFixed(4)},2.0000,0.0000`);
    rows.push(`${(T0 + t).toFixed(3)},2,${(1000 - s2).toFixed(4)},2.0000,0.0000`);
  }
  return rows.join('\n') + '\n';
}

const parsed = parsePositionsCSV(synth());
assert.deepEqual(Object.keys(parsed.tracks).sort(), ['1', '2']);
assert.equal(parsed.tracks[1].length, 151);
assert.throws(() => parsePositionsCSV('a,b\n1,2\n'), /host_timestamp,ros_domain_id,x,y,z/);

const rec = buildRecording(parsed, { vehicleLength: 4.9 });
// lane axis along the driving direction (-x), vehicle 1 ahead by 30 m
assert.ok(Math.abs(rec.axis[0] + 1) < 1e-9 && Math.abs(rec.axis[1]) < 1e-9, `axis ${rec.axis}`);
const H = rec.sim.history;
assert.ok(Math.abs(H.x[1][0] - H.x[2][0] - 30) < 1e-6);
assert.ok(Math.abs(H.v[2][50] - 20) < 1e-6, 'speed by differences');
assert.ok(Math.abs(rec.maxDecel[1] - 6) < 0.25, `max decel ${rec.maxDecel[1]}`);
assert.ok(rec.maxLateral < 1e-9, 'all points on the lane axis');
// the gap is 25.1 m until t = 5 s, then closes as 3 τ² while vehicle 1 brakes: contact at 5 + sqrt(25.1 / 3) = 7.89 s
// (before vehicle 1 stops at 8.33 s); vehicle 2 does not brake in the recording, so the gap closes completely
assert.ok(rec.metrics.minGap.value <= 0, 'the recorded gap closes completely');

// scenario derived from the recording: positions, speeds, brake event detected at about 5 s with about 6 m/s²
const { scenario: sc, offset } = scenarioFromRecording(rec, { hardBrake: 4 });
assert.equal(offset, 0, 'every vehicle moves from the start');
const v1 = sc.vehicles.find((v) => v.id === 1);
const v2 = sc.vehicles.find((v) => v.id === 2);
assert.ok(Math.abs(v1.x - v2.x - 30) < 1e-6);
assert.ok(Math.abs(v1.speed - 20) < 1e-6 && Math.abs(v2.speed - 20) < 1e-6);
assert.equal(v1.brakeEvent, true);
assert.ok(Math.abs(v1.brakeAt - 5) <= 0.2, `brake at ${v1.brakeAt}`);
assert.ok(Math.abs(v1.brakeDecel - 6) <= 0.5, `decel ${v1.brakeDecel}`);
assert.equal(v2.brakeEvent, false);
assert.equal(sc.mode, 'none', 'drivers do not react: like the recording, where vehicle 2 did not brake');

// recorded vs model: both have the follower reach the leader
const cmp = compareRecording(rec, sc, offset);
assert.equal(cmp.recorded.collision, true);
assert.equal(cmp.model.collisions, 1);
assert.ok(Math.abs(cmp.recorded.firstContactAt - (5 + Math.sqrt(25.1 / 3))) < 0.02, `recorded contact ${cmp.recorded.firstContactAt}`);
assert.ok(Math.abs(cmp.recorded.firstContactAt - cmp.model.firstCollisionAt) < 0.15, `contact ${cmp.recorded.firstContactAt} vs ${cmp.model.firstCollisionAt}`);

// a short dip in speed (20 -> 15 -> 20 m/s at 5 m/s²) is not an emergency brake: it does not bring the vehicle to a stop
{
  const rows = ['host_timestamp,ros_domain_id,x,y,z'];
  let x = 0;
  for (let k = 0; k <= 200; k++) {
    const t = k * 0.1;
    const v = t < 5 ? 20 : t < 6 ? 20 - 5 * (t - 5) : t < 7 ? 15 + 5 * (t - 6) : 20;
    rows.push(`${(1700000000 + t).toFixed(3)},4,${x.toFixed(4)},0,0`);
    x += v * 0.1;
  }
  const { scenario } = scenarioFromRecording(buildRecording(parsePositionsCSV(rows.join('\n'))), { hardBrake: 4 });
  assert.equal(scenario.vehicles[0].brakeEvent, false, 'a dip in speed is kept in the speed profile, not taken as a brake event');
  assert.ok(scenario.vehicles[0].profile?.length > 0);
}

// the derived scenario survives a save and load unchanged (values on the steps of their fields)
{
  const io = await import(base + 'scenario-io.js');
  assert.equal(sc.roadLength % 10, 0);
  assert.deepEqual(io.parseScenario(io.serializeScenario(sc)), sc);
}
// errors say what the file is: an export of this tool, or another CSV
assert.throws(() => parsePositionsCSV('# V2X Lab 0.19.1 · scenario 1a2b3c4d · dt 0.05 s\nt,x1,v1\n0,10,20\n'), /export of V2X Lab .*not a position log/);
assert.throws(() => parsePositionsCSV('Message Type,Field\nCAM,speed\n'), /first line is "Message Type,Field".*must be "host_timestamp,ros_domain_id,x,y,z"/);
console.log('all replay tests passed');
