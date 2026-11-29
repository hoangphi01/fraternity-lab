// Tests of result stamps (tool version, scenario id, time step) and versioned share links.
import assert from 'node:assert/strict';
const base = new URL('../js/', import.meta.url).href;
const { TOOL_VERSION, sameMinor } = await import(base + 'version.js');
const { scenarioId, stampLine } = await import(base + 'stamp.js');
const io = await import(base + 'scenario-io.js');
const { defaultScenario } = await import(base + 'sim.js');

assert.match(TOOL_VERSION, /^\d+\.\d+\.\d+$/);
assert.ok(sameMinor('0.3.0', '0.3.7') && !sameMinor('0.3.0', '0.4.0') && !sameMinor('0.3.0', null));

// scenario id: 8 hex characters, stable, independent of key order, changes with any value
const sc = defaultScenario();
const id = scenarioId(sc);
assert.match(id, /^[0-9a-f]{8}$/);
assert.equal(scenarioId(structuredClone(sc)), id);
const flip = (o) => Object.fromEntries(Object.entries(o).reverse());
const reordered = flip({ ...sc, vehicles: sc.vehicles.map(flip) });
assert.equal(scenarioId(reordered), id, 'key order does not matter');
const changed = structuredClone(sc); changed.vehicles[0].x += 1;
assert.notEqual(scenarioId(changed), id);

// stamp line
const line = stampLine(sc, new Date('2026-11-29T12:00:00Z'));
assert.match(line, new RegExp(`^V2X Lab ${TOOL_VERSION.replace(/\./g, '\\.')} · scenario ${id} · dt 0\\.05 s · \\d{4}-\\d\\d-\\d\\d \\d\\d:\\d\\d:\\d\\d [+-]\\d\\d:\\d\\d$`));

assert.match(stampLine({ ...sc, loss: 0.2, seed: 9 }), / · seed 9 · /, 'the seed is in the stamp when random channel effects are used');

// links carry the tool version; old links (bare scenario) still open
const decoded = io.decodeHash(io.encodeHash(sc));
assert.deepEqual(decoded.scenario, sc);
assert.equal(decoded.tool, TOOL_VERSION);
const oldLink = '#s=' + Buffer.from(JSON.stringify(sc)).toString('base64url');
assert.deepEqual(io.decodeHash(oldLink), { scenario: sc, tool: null });
// files carry it too
assert.equal(JSON.parse(io.serializeScenario(sc)).tool, TOOL_VERSION);

console.log('all stamp tests passed');
