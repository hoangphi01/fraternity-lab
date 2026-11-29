// Writes version.json (read by js/updater.js): the version from js/version.js and every file the page loads.
// Run after raising TOOL_VERSION:  node tools/make-version.mjs   (test/version.test.mjs checks the result)
import fs from 'node:fs';
const root = new URL('../', import.meta.url);
const { TOOL_VERSION } = await import(new URL('js/version.js', root).href);
const walk = (dir) => fs.readdirSync(new URL(dir, root), { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? walk(`${dir}${e.name}/`) : [`${dir}${e.name}`]));
const files = ['index.html', ...walk('js/'), ...walk('css/'), 'vendor/lucide/lucide.min.js'].sort();
fs.writeFileSync(new URL('version.json', root), JSON.stringify({ version: TOOL_VERSION, files }, null, 2) + '\n');
console.log(`version.json: ${TOOL_VERSION}, ${files.length} files`);
