// version.json (read by the updater) must match TOOL_VERSION and list every file the page loads,
// so that an update refreshes all of them (GitHub Pages caches each file for 10 minutes).
import assert from 'node:assert/strict';
import fs from 'node:fs';
const root = new URL('../', import.meta.url);
const { TOOL_VERSION } = await import(new URL('js/version.js', root).href);
const { isNewer } = await import(new URL('js/updater.js', root).href);
const v = JSON.parse(fs.readFileSync(new URL('version.json', root), 'utf8'));
assert.equal(v.version, TOOL_VERSION, 'version.json and js/version.js must agree');

const walk = (dir) => fs.readdirSync(new URL(dir, root), { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? walk(`${dir}${e.name}/`) : [`${dir}${e.name}`]));
const pageFiles = ['index.html', ...walk('js/'), ...walk('css/'), 'vendor/lucide/lucide.min.js'].sort();
assert.deepEqual([...v.files].sort(), pageFiles, 'version.json lists exactly the files of the page');

assert.ok(isNewer('0.9.2', '0.9.1') && isNewer('0.10.0', '0.9.9') && isNewer('1.0.0', '0.99.0'));
assert.ok(!isNewer('0.9.1', '0.9.1') && !isNewer('0.9.0', '0.9.1') && !isNewer('garbage', '0.9.1'));

console.log('all version tests passed');
