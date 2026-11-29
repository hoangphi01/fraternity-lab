// Export a chart as a figure (SVG or PNG): the chart draws itself into an SVG context or an off-screen canvas,
// with the stamp of the result written below it. Colours follow the current theme (use Light for papers).
// Figures have a fixed size suited to papers, independent of the size of the panel on screen.
import { createSvgContext } from './svgctx.js';
import { downloadBlob } from './download.js';

const STAMP_H = 20; // px below the chart for the stamp line
const TITLE_H = 18; // px above the chart for the optional title (it names the quantity and its unit)

export function exportFigure({ draw, w, h, title, stamp, name, format }) {
  const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const bg = css('--panel');
  const top = title ? TITLE_H : 0;
  const H = top + h + STAMP_H;
  const writeStamp = (g) => {
    g.globalAlpha = 1;
    let size = 10;
    g.font = `${size}px system-ui, sans-serif`;
    while (size > 6 && g.measureText(stamp).width > w - 16) g.font = `${--size}px system-ui, sans-serif`; // never cut
    g.textAlign = 'left';
    g.fillStyle = css('--muted');
    g.fillText(stamp, 8, H - 6);
  };
  const drawChart = (g) => {
    if (title) {
      g.font = 'bold 11px system-ui, sans-serif';
      g.textAlign = 'left';
      g.fillStyle = css('--text');
      g.fillText(title, 8, 13);
    }
    g.save();
    g.translate(0, top);
    draw({ ctx: g, w, h });
    g.restore();
  };
  if (format === 'svg') {
    const g = createSvgContext(w, H);
    drawChart(g);
    writeStamp(g);
    downloadBlob(`${name}.svg`, new Blob([g.toSVG({ background: bg })], { type: 'image/svg+xml' }));
    return;
  }
  const scale = 2;
  const c = document.createElement('canvas');
  c.width = Math.round(w * scale);
  c.height = Math.round(H * scale);
  const g = c.getContext('2d');
  g.scale(scale, scale);
  g.fillStyle = bg;
  g.fillRect(0, 0, w, H);
  // the charts clear their area first: keep the background instead of transparency
  g.clearRect = (x, y, cw, ch) => { const f = g.fillStyle; g.fillStyle = bg; g.fillRect(x, y, cw, ch); g.fillStyle = f; };
  drawChart(g);
  writeStamp(g);
  c.toBlob((blob) => downloadBlob(`${name}.png`, blob), 'image/png');
}
