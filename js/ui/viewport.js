// Viewport interaction: zoom (wheel / pinch), pan (drag empty space, middle button, or Shift+drag),
// select (click), move vehicles along the road (drag, setup only), frame all (Home).
import { fitView, zoomAt, pan, toWorld } from '../camera.js';

export function createViewport(canvas, { renderer, getSim, isLocked, getSelected, onSelect, onMoveVehicle, onMoveEnd, redraw }) {
  let view = null;
  let hoverId = null;
  let drag = null; // { kind: 'pan' | 'vehicle' | 'maybe-select', ... }

  const local = (e) => {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };

  function frameAll() {
    const [w, h] = renderer.size();
    view = fitView(getSim().scenario.roadLength, w, h);
    redraw();
  }

  function resized() {
    renderer.resize();
    if (!view) frameAll(); else redraw();
  }

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const [w, h] = renderer.size();
    const [sx, sy] = local(e);
    // heuristic: a mouse wheel sends line deltas or large integer steps without deltaX
    const mouseWheel = e.deltaMode !== 0 || (e.deltaX === 0 && Number.isInteger(e.deltaY) && Math.abs(e.deltaY) >= 50);
    if (e.ctrlKey || mouseWheel) {
      // pinch on a trackpad (ctrlKey) or a mouse wheel notch: zoom at the cursor
      const k = e.ctrlKey ? 0.01 : 0.0015;
      const dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY; // lines -> px
      view = zoomAt(view, w, h, sx, sy, Math.exp(-dy * k));
    } else {
      // two-finger scroll on a trackpad: pan
      view = pan(view, -e.deltaX, -e.deltaY);
    }
    redraw();
  }, { passive: false });

  canvas.addEventListener('pointerdown', (e) => {
    const [sx, sy] = local(e);
    canvas.setPointerCapture(e.pointerId);
    if (e.button === 1 || (e.button === 0 && e.shiftKey)) {
      drag = { kind: 'pan', lx: sx, ly: sy };
      return;
    }
    if (e.button !== 0) return;
    const id = renderer.hit(getSim(), view, sx, sy);
    if (id !== null) {
      onSelect(id);
      if (!isLocked()) {
        const [w, h] = renderer.size();
        const v = getSim().vehicles.find((x) => x.id === id);
        drag = { kind: 'vehicle', id, offset: toWorld(view, w, h, sx, sy)[0] - v.x, moved: false };
        canvas.style.cursor = 'grabbing';
      }
      return;
    }
    drag = { kind: 'maybe-select', sx, sy, lx: sx, ly: sy };
  });

  canvas.addEventListener('pointermove', (e) => {
    const [sx, sy] = local(e);
    if (!drag) {
      const id = renderer.hit(getSim(), view, sx, sy);
      if (id !== hoverId) {
        hoverId = id;
        canvas.style.cursor = id !== null && !isLocked() ? 'grab' : id !== null ? 'pointer' : 'default';
        redraw();
      }
      return;
    }
    if (drag.kind === 'maybe-select' && Math.hypot(sx - drag.sx, sy - drag.sy) > 3) drag.kind = 'pan';
    if (drag.kind === 'pan') {
      view = pan(view, sx - drag.lx, sy - drag.ly);
      drag.lx = sx;
      drag.ly = sy;
      canvas.style.cursor = 'move';
      redraw();
    }
    if (drag.kind === 'vehicle') {
      const [w, h] = renderer.size();
      const x = Math.round(toWorld(view, w, h, sx, sy)[0] - drag.offset); // 1 m steps, like the Start position field
      drag.moved = true;
      onMoveVehicle(drag.id, x);
    }
  });

  const end = () => {
    if (!drag) return;
    if (drag.kind === 'maybe-select') onSelect(null);
    if (drag.kind === 'vehicle' && drag.moved) onMoveEnd(drag.id);
    drag = null;
    canvas.style.cursor = 'default';
    redraw();
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('pointerleave', () => {
    if (!drag && hoverId !== null) { hoverId = null; redraw(); }
  });

  new ResizeObserver(resized).observe(canvas);

  return {
    frameAll,
    draw(opts) {
      if (view) renderer.draw(getSim(), view, { ...opts, selectedId: getSelected(), hoverId });
    },
  };
}
