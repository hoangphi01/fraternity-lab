// Tests of the SVG drawing context used to export charts (the chart code draws into it like into a canvas).
import assert from 'node:assert/strict';
const base = new URL('../js/', import.meta.url).href;
const { createSvgContext } = await import(base + 'ui/svgctx.js');
const { drawAxes } = await import(base + 'ui/plot.js');

// minimal XML well-formedness check: balanced tags, no raw < or & in text
function wellFormed(xml) {
  const stack = [];
  const re = /<(\/?)([a-zA-Z]+)([^>]*?)(\/?)>|([^<]+)/g;
  let m;
  while ((m = re.exec(xml))) {
    if (m[5] !== undefined) { if (/&(?!(amp|lt|gt|quot|apos);)/.test(m[5])) return false; continue; }
    if (m[1]) { if (stack.pop() !== m[2]) return false; } else if (!m[4]) stack.push(m[2]);
  }
  return stack.length === 0;
}

const g = createSvgContext(300, 200);
g.fillStyle = 'rgba(37, 99, 235, 0.6)';
g.fillRect(10, 10, 50, 20);
g.strokeStyle = '#ff0000';
g.lineWidth = 2;
g.setLineDash([4, 3]);
g.beginPath(); g.moveTo(0, 0); g.lineTo(100, 50); g.quadraticCurveTo(150, 0, 200, 50); g.stroke();
g.setLineDash([]);
g.globalAlpha = 0.5;
g.beginPath(); g.arc(50, 50, 10, 0, Math.PI * 2); g.fill();
g.globalAlpha = 1;
g.font = 'bold 11px system-ui, sans-serif';
g.textAlign = 'center';
g.fillStyle = '#123456';
g.fillText('a < b & c', 40, 60);
g.save(); g.translate(20, 100); g.rotate(-Math.PI / 2); g.fillText('rotated', 0, 0); g.restore();
g.beginPath(); g.roundRect(5, 5, 40, 20, 4); g.fill();
const svg = g.toSVG({ background: '#ffffff' });

assert.ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200" viewBox="0 0 300 200">'));
assert.ok(wellFormed(svg), 'well-formed XML');
assert.match(svg, /fill="rgb\(37,99,235\)" fill-opacity="0.6"/, 'rgba split into a colour and an opacity');
assert.match(svg, /<path d="M0 0L100 50Q150 0 200 50" fill="none" stroke="#ff0000" stroke-width="2" stroke-dasharray="4 3"/);
assert.match(svg, /opacity="0.5"/);
assert.match(svg, /<text [^>]*text-anchor="middle"[^>]*font-weight="bold"[^>]*>a &lt; b &amp; c<\/text>/);
assert.match(svg, /transform="rotate\(-90 20 100\)"/, 'rotated text');
assert.match(svg, /<rect width="300" height="200" fill="#ffffff"\/>/, 'background');
assert.ok(!/NaN|undefined/.test(svg));

// the shared axes draw into it like into a canvas
const a = createSvgContext(400, 200);
drawAxes(a, { w: 400, h: 200, pad: { l: 30, r: 10, t: 10, b: 18 } }, { min: 0, max: 20, unit: 's' }, { min: 0, max: 30 }, { grid: '#ccc', muted: '#666' });
const s2 = a.toSVG();
assert.ok(wellFormed(s2));
assert.match(s2, />10 s</);
assert.match(s2, />30</);

console.log('all SVG tests passed');
