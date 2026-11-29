// Resizable areas: drag a splitter to resize the area named in data-target. Sizes are remembered.

const KEY = 'v2x-lab-layout';

export function initLayout(onResize) {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { /* storage blocked */ }

  for (const s of document.querySelectorAll('.splitter')) {
    const target = document.getElementById(s.dataset.target);
    const dim = s.dataset.dim;    // 'width' | 'height'
    const from = s.dataset.from;  // 'start': size grows with the pointer; 'end': size shrinks
    const min = Number(s.dataset.min) || 120; // below this the area's content would break
    if (saved[target.id]) target.style[dim] = `${Math.max(min, saved[target.id])}px`;

    s.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      s.setPointerCapture(e.pointerId);
      s.classList.add('active');
      const move = (ev) => {
        const r = target.getBoundingClientRect();
        const horizontal = dim === 'width';
        const p = horizontal ? ev.clientX : ev.clientY;
        let size = from === 'end' ? (horizontal ? r.right : r.bottom) - p : p - (horizontal ? r.left : r.top);
        const limit = horizontal ? window.innerWidth : window.innerHeight;
        size = Math.round(Math.min(limit * 0.7, Math.max(min, size)));
        target.style[dim] = `${size}px`;
        saved[target.id] = size;
        onResize();
      };
      const up = () => {
        s.removeEventListener('pointermove', move);
        s.removeEventListener('pointerup', up);
        s.classList.remove('active');
        try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch (e) { /* storage blocked */ }
      };
      s.addEventListener('pointermove', move);
      s.addEventListener('pointerup', up);
    });
  }
}
