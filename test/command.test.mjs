// Tests of the command-window parser (no eval: a small tokenizer and parser).
import assert from 'node:assert/strict';
const { parseCommands } = await import(new URL('../js/command.js', import.meta.url).href);

assert.deepEqual(parseCommands('run(10)'), [{ name: 'run', args: [10], kw: {} }]);
assert.deepEqual(parseCommands('help'), [{ name: 'help', args: [], kw: {} }]);
assert.deepEqual(parseCommands("set(2, 'targetSpeed', 30.5)"), [{ name: 'set', args: [2, 'targetSpeed', 30.5], kw: {} }]);
assert.deepEqual(parseCommands('add(x=100, v=-2.5e1)'), [{ name: 'add', args: [], kw: { x: 100, v: -25 } }]);
assert.deepEqual(parseCommands('set(roadLength, 800)'), [{ name: 'set', args: ['roadLength', 800], kw: {} }], 'bare words are strings');
assert.deepEqual(parseCommands('reset(); run(5) ;step'), [
  { name: 'reset', args: [], kw: {} }, { name: 'run', args: [5], kw: {} }, { name: 'step', args: [], kw: {} }]);
assert.deepEqual(parseCommands('example("Safe following")'), [{ name: 'example', args: ['Safe following'], kw: {} }]);
assert.deepEqual(parseCommands('  % a comment\nrun(1) % trailing'), [{ name: 'run', args: [1], kw: {} }], 'MATLAB-style % comments');
assert.deepEqual(parseCommands(''), []);

assert.throws(() => parseCommands('run(10'), /expected "\)"/);
assert.throws(() => parseCommands('run(1,,2)'), /value/);
assert.throws(() => parseCommands("set(1, 'x)"), /unterminated string/);
assert.throws(() => parseCommands('alert(1)+1'), /unexpected/);
assert.throws(() => parseCommands('1(2)'), /command name/);

console.log('all command tests passed');

// --- commands, with a minimal app ---
const base = new URL('../js/', import.meta.url).href;
const { createCommands } = await import(base + 'commands.js');
const { Simulation, defaultScenario } = await import(base + 'sim.js');
const { SILENT_LOG } = await import(base + 'log.js');
const app = {
  scenario: defaultScenario(), maxVehicles: 50, sweeps: [],
  changed() { this.sim.load(this.scenario); }, refresh() {}, clearConsole() {}, csv() {},
  reset() { this.sim.load(this.scenario); },
  load(s) { this.scenario = structuredClone(s); this.sim.load(this.scenario); },
  showSweep(param, rows) { this.sweeps.push({ param, rows }); },
};
app.sim = new Simulation(app.scenario, SILENT_LOG);
const exec = createCommands(app);
const run = (line) => parseCommands(line).map(exec).join('\n');

assert.equal(run('add(x=30, v=15, target=25)'), 'added V3 at 30 m, 15 m/s');
assert.equal(app.scenario.vehicles[2].targetSpeed, 25);
assert.equal(run('set(3, accel, 99)'), 'V3.accel = 10', 'clamped to the parameter range');
assert.equal(run("set('range', 120)"), 'range = 120');
assert.throws(() => run('set(3, color, 1)'), /vehicle keys/);
assert.throws(() => run('del(9)'), /no vehicle V9/);
assert.equal(run('point(1, 200, 0)'), 'V1: 0 m/s at 200 m');
assert.match(run('list'), /V1 .*profile: 0 m\/s at 200 m/);
assert.match(run('run(20)'), /^t = .* s/);
assert.throws(() => run('add(10, 10)'), /reset first/, 'editing is locked while running');
assert.match(run('results'), /collisions: \d+/);
assert.equal(run('reset'), 'back to setup');
assert.equal(run('clearpoints(1)'), 'V1: speed profile removed');
const out = run('sweep(2, targetSpeed, 20, 30, 5)');
assert.equal(out.split('\n').length, 3);
assert.equal(app.sweeps.at(-1).rows.length, 3);
assert.match(run('example(2)'), /Safe following/);
assert.throws(() => run('nope'), /unknown command/);

console.log('all command execution tests passed');
