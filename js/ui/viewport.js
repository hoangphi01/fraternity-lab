// Viewport interaction: zoom (wheel / pinch), pan (drag empty space, middle button, or Shift+drag),
// select (click), move vehicles along the road (drag, setup only), frame all (Home).
import { fitView, frameSpan, zoomAt, pan, toWorld } from '../camera.js';

export function createViewport(canvas, { renderer, getSim, isLocked, getSelected, onSelect, onVehicleClick, onMoveVehicle, onMovePoint, onMoveEnd, onRoadLength, onContextMenu, redraw }) {
  let view = null;
  let hoverId = null;
  let drag = null; // { kind: 'pan' | 'vehicle' | 'maybe-select', ... }

  const local = (e) => {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };

  function frameAll() {
    const [w, h] = renderer.size();
    if (!w) { view = null; return; } // not laid out yet: framed on the first resize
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
    // the end of the road (setup only): drag to change the road length
    if (!isLocked() && renderer.hitRoadEnd(getSim(), view, sx, sy)) {
      drag = { kind: 'road', moved: false };
      canvas.style.cursor = 'ew-resize';
      return;
    }
    // a speed profile point of the selected vehicle (setup only)
    const pt = isLocked() ? -1 : renderer.hitPoint(getSim(), view, getSelected(), sx, sy);
    if (pt >= 0) {
      drag = { kind: 'point', id: getSelected(), index: pt, moved: false };
      canvas.style.cursor = 'ew-resize';
      return;
    }
    const id = renderer.hit(getSim(), view, sx, sy);
    if (id !== null) {
      onSelect(id);
      if (!isLocked()) {
        const [w, h] = renderer.size();
        const v = getSim().vehicles.find((x) => x.id === id);
        drag = { kind: 'vehicle', id, offset: toWorld(view, w, h, sx, sy)[0] - v.x, moved: false };
        canvas.style.cursor = 'grabbing';
      } else {
        drag = { kind: 'click', id }; // running: vehicles cannot be moved, a press is a click
      }
      return;
    }
    drag = { kind: 'maybe-select', sx, sy, lx: sx, ly: sy };
  });

  canvas.addEventListener('pointermove', (e) => {
    const [sx, sy] = local(e);
    if (drag && e.buttons === 0) { end(); return; } // the release was never seen: do not keep dragging
    if (!drag) {
      if (!isLocked() && (renderer.hitPoint(getSim(), view, getSelected(), sx, sy) >= 0 || renderer.hitRoadEnd(getSim(), view, sx, sy))) { canvas.style.cursor = 'ew-resize'; return; }
      const id = renderer.hit(getSim(), view, sx, sy);
      if (id !== hoverId || canvas.style.cursor === 'ew-resize') {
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
    if (drag.kind === 'road') {
      const [w, h] = renderer.size();
      drag.moved = true;
      onRoadLength(toWorld(view, w, h, sx, sy)[0]);
    }
    if (drag.kind === 'point') {
      const [w, h] = renderer.size();
      drag.moved = true;
      onMovePoint(drag.id, drag.index, Math.round(toWorld(view, w, h, sx, sy)[0]));
    }
    if (drag.kind === 'vehicle') {
      const [w, h] = renderer.size();
      const x = Math.round(toWorld(view, w, h, sx, sy)[0] - drag.offset); // 1 m steps, like the Start position field
      drag.moved = true;
      onMoveVehicle(drag.id, x, renderer.laneAt(getSim(), view, sy)); // up or down: another lane
      canvas.style.cursor = 'grabbing';
    }
  });

  const end = () => {
    if (!drag) return;
    if (drag.kind === 'maybe-select') onSelect(null);
    if (drag.kind === 'click' || (drag.kind === 'vehicle' && !drag.moved)) onVehicleClick(drag.id);
    if ((drag.kind === 'vehicle' || drag.kind === 'point') && drag.moved) onMoveEnd(drag.id);
    if (drag.kind === 'road' && drag.moved) onMoveEnd(null);
    drag = null;
    canvas.style.cursor = 'default';
    redraw();
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('lostpointercapture', end);
  canvas.addEventListener('pointerleave', () => {
    if (!drag && hoverId !== null) { hoverId = null; redraw(); }
  });

  // right click: what is under the cursor, and where on the road
  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const [sx, sy] = local(e);
    const [w, h] = renderer.size();
    onContextMenu({ clientX: e.clientX, clientY: e.clientY, id: renderer.hit(getSim(), view, sx, sy), x: toWorld(view, w, h, sx, sy)[0] });
  });

  new ResizeObserver(resized).observe(canvas);

  // 30 m around the vehicle on each side
  function frameVehicle(v) {
    const [w, h] = renderer.size();
    view = frameSpan(v.x - v.length - 30, v.x + 30, w, h);
    redraw();
  }

  return {
    frameAll,
    frameVehicle,
    // the vehicle on screen, in pixels of the canvas parent, or null when off screen
    rectOf(id) {
      const r = view && renderer.rectOf(getSim(), view, id);
      if (!r) return null;
      const dx = canvas.offsetLeft;
      const dy = canvas.offsetTop;
      return { x0: r.x0 + dx, x1: r.x1 + dx, y0: r.y0 + dy, y1: r.y1 + dy };
    },
    draw(opts) {
      if (view) renderer.draw(getSim(), view, { ...opts, selectedId: getSelected(), hoverId });
    },
  };
}
