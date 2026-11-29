// Pointer drag used by every draggable widget (splitters, floating panels, number fields).
// The drag ends on pointerup, pointercancel, lost pointer capture, or as soon as a move arrives with no
// button pressed: a release that the page never saw (outside the window, tab switch) cannot leave a
// drag running that would follow the mouse later.
export function startDrag(el, downEvent, { move, end }) {
  el.setPointerCapture?.(downEvent.pointerId);
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    el.removeEventListener('pointermove', onMove);
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.removeEventListener(t, finish);
    if (end) end();
  };
  const onMove = (ev) => {
    if (ev.buttons === 0) { finish(); return; }
    move(ev);
  };
  el.addEventListener('pointermove', onMove);
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(t, finish);
  return finish;
}
