// Floating panel inside an area: drag by its header, resize from the bottom-right corner,
// stays inside its parent, position and size remembered. Reused by every floating panel.

const KEY = 'v2x-lab-floats';
const MIN_W = 220;
const MIN_H = 120;

function load() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; }
}
function save(all) {
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch (e) { /* storage blocked */ }
}

export function initFloatPanel(panel) {
  const parent = panel.offsetParent || panel.parentElement;
  const header = panel.querySelector('header');
  const grip = document.createElement('div');
  grip.className = 'float-grip';
  grip.title = 'Resize';
  panel.appendChild(grip);

  // clamp a rectangle (relative to the parent) inside the parent
  function place(left, top, width, height) {
    const pw = parent.clientWidth;
    const ph = parent.clientHeight;
    width = Math.min(Math.max(MIN_W, width), pw - 8);
    height = Math.min(Math.max(MIN_H, height), ph - 8);
    left = Math.min(Math.max(4, left), pw - width - 4);
    top = Math.min(Math.max(4, top), ph - height - 4);
    Object.assign(panel.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px`, right: 'auto', bottom: 'auto' });
  }

  const saved = load()[panel.id];
  if (saved) requestAnimationFrame(() => place(saved.left, saved.top, saved.width, saved.height));

  function remember() {
    const all = load();
    all[panel.id] = { left: panel.offsetLeft, top: panel.offsetTop, width: panel.offsetWidth, height: panel.offsetHeight };
    save(all);
  }

  // one drag routine for both moving and resizing
  function drag(e, resize) {
    if (e.button !== 0 || e.target.closest('button, select, input')) return;
    e.preventDefault();
    e.stopPropagation();
    const start = { x: e.clientX, y: e.clientY, l: panel.offsetLeft, t: panel.offsetTop, w: panel.offsetWidth, h: panel.offsetHeight };
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);
    panel.classList.add('dragging');
    const move = (ev) => {
      const dx = ev.clientX - start.x;
      const dy = ev.clientY - start.y;
      if (resize) place(start.l, start.t, start.w + dx, start.h + dy);
      else place(start.l + dx, start.t + dy, start.w, start.h);
    };
    const up = () => {
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', up);
      panel.classList.remove('dragging');
      remember();
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', up);
  }

  header.addEventListener('pointerdown', (e) => drag(e, false));
  grip.addEventListener('pointerdown', (e) => drag(e, true));
  // keep it inside when the area shrinks
  new ResizeObserver(() => {
    if (panel.style.left) place(panel.offsetLeft, panel.offsetTop, panel.offsetWidth, panel.offsetHeight);
  }).observe(parent);
}
