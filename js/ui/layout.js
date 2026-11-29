// Resizable areas: drag a splitter to resize the area named in data-target. Sizes are remembered.

import { startDrag } from './drag.js';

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
    s.title = 'Drag to resize · double-click to reset';

    // double-click: back to the default size (the one in the style sheet)
    s.addEventListener('dblclick', () => {
      target.style[dim] = '';
      delete saved[target.id];
      try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch (err) { /* storage blocked */ }
      onResize();
    });

    s.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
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
      startDrag(s, e, {
        move,
        end: () => {
          s.classList.remove('active');
          try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch (err) { /* storage blocked */ }
        },
      });
    });
  }
}
