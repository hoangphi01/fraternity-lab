// The in-app self-check must pass, and no source citation may be left unfinished.
import assert from 'node:assert/strict';
import fs from 'node:fs';
const base = new URL('../js/', import.meta.url);
const { runSelfCheck } = await import(new URL('selfcheck.js', base).href);

const results = runSelfCheck();
for (const r of results) assert.ok(r.ok, `${r.name}: expected ${r.expected}, got ${r.actual} (${r.formula})`);
assert.equal(results.length, 10);

// every standard value must cite its source: no "TODO verify source" left in the code
const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(new URL(e.name + '/', dir)) : e.name.endsWith('.js') ? [new URL(e.name, dir)] : []));
for (const f of files(base)) assert.ok(!fs.readFileSync(f, 'utf8').includes('TODO verify source'), `${f.pathname} has an unverified source`);

const t0 = performance.now();
runSelfCheck();
console.log(`all self-check tests passed (${results.length} cases, ${(performance.now() - t0).toFixed(0)} ms)`);
