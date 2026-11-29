// A drawing context with the subset of CanvasRenderingContext2D that the charts use, writing SVG.
// The chart code draws into it unchanged, so exported figures are vector graphics of the same drawing.
// rgba() colours become a colour plus an opacity attribute (read correctly by Inkscape, LaTeX tools, …).

const num = (n) => String(Number(n.toFixed(2)));
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function colour(value, attr) {
  const m = /^rgba\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*\)$/.exec(String(value).trim());
  if (m) return `${attr}="rgb(${m[1]},${m[2]},${m[3]})" ${attr}-opacity="${num(Number(m[4]))}"`;
  return `${attr}="${esc(value)}"`;
}

function parseFont(font) {
  const m = /(?:(bold|\d{3})\s+)?([\d.]+)px\s+(.+)/.exec(font);
  return m ? { weight: m[1] === 'bold' || Number(m[1]) >= 600 ? 'bold' : '', size: Number(m[2]), family: m[3] } : { weight: '', size: 10, family: 'sans-serif' };
}

export function createSvgContext(width, height) {
  const out = [];
  let d = '';
  let m = [1, 0, 0, 1, 0, 0]; // a b c d e f
  let dash = [];
  const stack = [];
  const apply = (x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const pt = (x, y) => { const [a, b] = apply(x, y); return `${num(a)} ${num(b)}`; };

  const ctx = {
    fillStyle: '#000000',
    strokeStyle: '#000000',
    lineWidth: 1,
    globalAlpha: 1,
    font: '10px sans-serif',
    textAlign: 'start',

    save() { stack.push({ m: [...m], dash: [...dash], s: { fillStyle: ctx.fillStyle, strokeStyle: ctx.strokeStyle, lineWidth: ctx.lineWidth, globalAlpha: ctx.globalAlpha, font: ctx.font, textAlign: ctx.textAlign } }); },
    restore() { const s = stack.pop(); if (s) { m = s.m; dash = s.dash; Object.assign(ctx, s.s); } },
    setTransform() { m = [1, 0, 0, 1, 0, 0]; }, // device-pixel scaling is not needed in SVG
    translate(tx, ty) { m[4] += m[0] * tx + m[2] * ty; m[5] += m[1] * tx + m[3] * ty; },
    rotate(t) {
      const [a, b, c, dd] = m;
      const cos = Math.cos(t);
      const sin = Math.sin(t);
      m = [a * cos + c * sin, b * cos + dd * sin, -a * sin + c * cos, -b * sin + dd * cos, m[4], m[5]];
    },
    setLineDash(seg) { dash = [...seg]; },
    clearRect() {},

    beginPath() { d = ''; },
    closePath() { d += 'Z'; },
    moveTo(x, y) { d += `M${pt(x, y)}`; },
    lineTo(x, y) { d += `${d ? 'L' : 'M'}${pt(x, y)}`; },
    quadraticCurveTo(cx, cy, x, y) { d += `Q${pt(cx, cy)} ${pt(x, y)}`; },
    arc(x, y, r, a0, a1) {
      const p = (a) => pt(x + r * Math.cos(a), y + r * Math.sin(a));
      d += `${d ? 'L' : 'M'}${p(a0)}`;
      if (Math.abs(a1 - a0) >= Math.PI * 2 - 1e-9) {
        d += `A${num(r)} ${num(r)} 0 1 1 ${p(a0 + Math.PI)}A${num(r)} ${num(r)} 0 1 1 ${p(a0)}`;
      } else {
        const delta = ((a1 - a0) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
        d += `A${num(r)} ${num(r)} 0 ${delta > Math.PI ? 1 : 0} 1 ${p(a1)}`;
      }
    },
    roundRect(x, y, w, h, r = 0) {
      const rr = Math.max(0, Math.min(Number(r) || 0, w / 2, h / 2));
      const A = (ex, ey) => `A${num(rr)} ${num(rr)} 0 0 1 ${pt(ex, ey)}`;
      d += `M${pt(x + rr, y)}L${pt(x + w - rr, y)}${A(x + w, y + rr)}L${pt(x + w, y + h - rr)}${A(x + w - rr, y + h)}`
        + `L${pt(x + rr, y + h)}${A(x, y + h - rr)}L${pt(x, y + rr)}${A(x + rr, y)}Z`;
    },

    stroke() {
      if (!d) return;
      const dashAttr = dash.length ? ` stroke-dasharray="${dash.map(num).join(' ')}"` : '';
      const op = ctx.globalAlpha < 1 ? ` opacity="${num(ctx.globalAlpha)}"` : '';
      out.push(`<path d="${d}" fill="none" ${colour(ctx.strokeStyle, 'stroke')} stroke-width="${num(ctx.lineWidth)}"${dashAttr}${op}/>`);
    },
    fill() {
      if (!d) return;
      const op = ctx.globalAlpha < 1 ? ` opacity="${num(ctx.globalAlpha)}"` : '';
      out.push(`<path d="${d}" ${colour(ctx.fillStyle, 'fill')}${op}/>`);
    },
    fillRect(x, y, w, h) {
      const saved = d;
      d = `M${pt(x, y)}L${pt(x + w, y)}L${pt(x + w, y + h)}L${pt(x, y + h)}Z`;
      ctx.fill();
      d = saved;
    },
    strokeRect(x, y, w, h) {
      const saved = d;
      d = `M${pt(x, y)}L${pt(x + w, y)}L${pt(x + w, y + h)}L${pt(x, y + h)}Z`;
      ctx.stroke();
      d = saved;
    },

    measureText(text) { return { width: String(text).length * parseFont(ctx.font).size * 0.56 }; },
    fillText(text, x, y) {
      const f = parseFont(ctx.font);
      const [px, py] = apply(x, y);
      const anchor = { center: 'middle', right: 'end', end: 'end' }[ctx.textAlign] || 'start';
      const angle = (Math.atan2(m[1], m[0]) * 180) / Math.PI;
      const rot = Math.abs(angle) > 1e-9 ? ` transform="rotate(${num(angle)} ${num(px)} ${num(py)})"` : '';
      const op = ctx.globalAlpha < 1 ? ` opacity="${num(ctx.globalAlpha)}"` : '';
      out.push(`<text x="${num(px)}" y="${num(py)}" text-anchor="${anchor}" font-size="${num(f.size)}"${f.weight ? ` font-weight="${f.weight}"` : ''} font-family="${esc(f.family)}" ${colour(ctx.fillStyle, 'fill')}${op}${rot}>${esc(text)}</text>`);
    },

    toSVG({ background } = {}) {
      const bg = background ? `<rect width="${num(width)}" height="${num(height)}" ${colour(background, 'fill')}/>` : '';
      return `<svg xmlns="http://www.w3.org/2000/svg" width="${num(width)}" height="${num(height)}" viewBox="0 0 ${num(width)} ${num(height)}">${bg}${out.join('')}</svg>\n`;
    },
  };
  return ctx;
}
