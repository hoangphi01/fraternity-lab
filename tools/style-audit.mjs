// Style audit: finds single-line controls that wrap, elements that stick out of their area, text cut
// without an ellipsis, and a cut status bar, at several window and panel sizes.
//
// Usage (needs Node.js and Playwright with WebKit, not part of the site):
//   python3 -m http.server 8000 &
//   npm i playwright && npx playwright install webkit
//   node tools/style-audit.mjs http://127.0.0.1:8000/
// Prints NO ISSUES, or one line per problem with where it happened.
import { webkit } from 'playwright';
const URL_ = process.argv[2] || 'http://127.0.0.1:8000/';
const b = await webkit.launch();
const issues = new Map();
const add = (k, where) => { if (!issues.has(k)) issues.set(k, new Set()); issues.get(k).add(where); };

const CHECK = () => {
  const out = [];
  const name = (e) => e.id ? `#${e.id}` : `${e.tagName.toLowerCase()}.${[...e.classList].join('.')}` + (e.textContent.trim() ? ` "${e.textContent.trim().slice(0, 24)}"` : '');
  const visible = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  // 1. single-line controls must stay one line
  for (const e of document.querySelectorAll('button, select, .numfield, .togglefield, .choicefield, .nf-value, .nf-label, .ol-row, .area-title, .tab, .cm-item, .stat-label, .stat-value, .readout, #status, .prop-panel-head, .brand')) {
    if (!visible(e)) continue;
    const lh = parseFloat(getComputedStyle(e).lineHeight) || 16;
    const r = e.getBoundingClientRect();
    const textH = e.scrollHeight;
    if (r.height > 34 || textH > Math.max(r.height, lh) + 2) out.push(['wraps or too tall', name(e), Math.round(r.width) + 'x' + Math.round(r.height)]);
  }
  // 2. nothing sticks out of its area / panel
  for (const area of document.querySelectorAll('.area, .float-box, .prop-panel, .points-row, .sweep-form, .context-menu, .dialog')) {
    if (!visible(area)) continue;
    const ar = area.getBoundingClientRect();
    const scrollX = getComputedStyle(area).overflowX;
    for (const e of area.querySelectorAll('*')) {
      if (!visible(e) || e.closest('.scroll, .con-out, .prop-body, #outliner') && e.closest('.scroll, .con-out, .prop-body, #outliner') !== area && area.contains(e.closest('.scroll, .con-out, .prop-body, #outliner'))) continue;
      const r = e.getBoundingClientRect();
      if (r.right > ar.right + 1 || r.left < ar.left - 1) out.push(['sticks out of ' + name(area).split(' ')[0], name(e), `${Math.round(r.left)}..${Math.round(r.right)} vs ${Math.round(ar.left)}..${Math.round(ar.right)}`]);
    }
  }
  // 3. text cut without ellipsis inside fixed one-line boxes
  // the status text must always be fully visible
  { const st = document.getElementById('status'); const bar = document.getElementById('statusbar').getBoundingClientRect(); const r = st.getBoundingClientRect();
    if (r.right > bar.right + 1 || st.scrollWidth > st.clientWidth + 1) out.push(['status cut', '#status', `${Math.round(r.right)} > ${Math.round(bar.right)}`]); }
  for (const e of document.querySelectorAll('.nf-label, .nf-value, .ol-row span, .area-title, .stat-sub, #statusbar .hints')) {
    if (!visible(e)) continue;
    if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow !== 'ellipsis') out.push(['cut without ellipsis', name(e), `${e.scrollWidth}>${e.clientWidth}`]);
  }
  return out;
};

for (const [vw, vh] of [[1024, 700], [1280, 800], [1440, 900], [1920, 1080]]) {
  for (const right of [260, 300, 420]) {
    for (const theme of ['dark']) {
      const p = await (await b.newContext({ viewport: { width: vw, height: vh }, colorScheme: theme })).newPage();
      await p.goto(URL_); await p.waitForTimeout(300);
      await p.evaluate((w) => { document.getElementById('right').style.width = w + 'px'; }, right);
      await p.click('#btn-examples'); await p.locator('.cm-item', { hasText: 'EEBL: emergency brake' }).click();
      await p.locator('.ol-row', { hasText: 'Scenario' }).first().click(); await p.waitForTimeout(100);
      for (const r of await p.evaluate(CHECK)) add(r.slice(0, 2).join(' | '), `${vw}x${vh} right=${right} scenario tab`);
      await p.click('#btn-examples'); await p.locator('.cm-item', { hasText: 'Speed profile' }).click();
      await p.locator('.ol-row', { hasText: 'V1' }).click(); await p.waitForTimeout(150);
      const where = `${vw}x${vh} right=${right}`;
      // smallest floating panel and bottom area
      await p.evaluate(() => { const f = document.getElementById('speed-box'); Object.assign(f.style, { width: '220px', height: '120px' }); document.getElementById('bottom').style.height = '140px'; });
      await p.waitForTimeout(100);
      for (const r of await p.evaluate(CHECK)) add(r.slice(0, 2).join(' | '), where);
      // other tabs and widgets
      for (const view of ['results', 'console', 'sweep', 'station']) { // station last: it grows the bottom area
        if (view === 'results') { await p.keyboard.press('ArrowRight'); }
        await p.click(`.tab[data-view="${view}"]`); await p.waitForTimeout(120);
        for (const r of await p.evaluate(CHECK)) add(r.slice(0, 2).join(' | '), where + ' ' + view);
      }
      await p.locator('.ol-row', { hasText: 'V1' }).click({ button: 'right' });
      for (const r of await p.evaluate(CHECK)) add(r.slice(0, 2).join(' | '), where + ' menu');
      await p.keyboard.press('Escape');
      await p.click('#btn-share'); await p.waitForTimeout(100);
      for (const r of await p.evaluate(CHECK)) add(r.slice(0, 2).join(' | '), where + ' dialog');
      await p.context().close();
    }
  }
}
await b.close();
console.log(issues.size ? [...issues].map(([k, w]) => `${k}   [${[...w].slice(0, 3).join('; ')}${w.size > 3 ? ` +${w.size - 3}` : ''}]`).join('\n') : 'NO ISSUES');
