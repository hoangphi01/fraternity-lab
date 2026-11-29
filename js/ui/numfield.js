// Number field: label left, value right. Drag sideways to change, click to type, ‹ › to step.
// The value is always clamped to [min, max] and rounded to `step`; decimals use a dot.

const DRAG_PX_PER_STEP = 4;

export function decimalsOf(step) {
  return Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
}

export function normalize(value, { min, max, step }) {
  const v = Math.min(max, Math.max(min, value));
  const d = decimalsOf(step);
  return Number((Math.round(v / step) * step).toFixed(d));
}

export function createNumField({ label, unit, min, max, step, value, onChange }) {
  const opts = { min, max, step };
  const d = decimalsOf(step);
  let current = normalize(value, opts);
  let disabled = false;

  const el = document.createElement('div');
  el.className = 'numfield';
  el.innerHTML = `
    <button class="nf-arrow" data-dir="-1" tabindex="-1" aria-label="Decrease">‹</button>
    <span class="nf-label"></span>
    <span class="nf-value"></span>
    <button class="nf-arrow" data-dir="1" tabindex="-1" aria-label="Increase">›</button>`;
  el.querySelector('.nf-label').textContent = label;
  const valueEl = el.querySelector('.nf-value');
  el.tabIndex = 0;

  function show() {
    valueEl.textContent = `${current.toFixed(d)} ${unit}`;
  }

  function commit(v) {
    const n = normalize(v, opts);
    if (n === current) return show();
    current = n;
    show();
    onChange(current);
  }

  for (const b of el.querySelectorAll('.nf-arrow')) {
    b.onclick = (e) => {
      e.stopPropagation();
      if (!disabled) commit(current + Number(b.dataset.dir) * step);
    };
  }

  // drag to change, click without moving to type
  el.addEventListener('pointerdown', (e) => {
    if (disabled || e.button !== 0 || e.target.closest('.nf-arrow') || el.classList.contains('editing')) return;
    const startX = e.clientX;
    const startValue = current;
    let dragged = false;
    el.setPointerCapture(e.pointerId);
    const move = (ev) => {
      const dx = ev.clientX - startX;
      if (!dragged && Math.abs(dx) < 3) return;
      dragged = true;
      el.classList.add('dragging');
      commit(startValue + Math.round(dx / DRAG_PX_PER_STEP) * step);
    };
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.classList.remove('dragging');
      if (!dragged) edit();
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
  });

  el.addEventListener('keydown', (e) => {
    if (disabled || el.classList.contains('editing')) return;
    if (e.key === 'Enter') edit();
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); e.stopPropagation(); commit(current - step); }
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); commit(current + step); }
  });

  function edit() {
    el.classList.add('editing');
    const input = document.createElement('input');
    input.className = 'nf-input';
    input.value = current.toFixed(d);
    el.appendChild(input);
    input.focus();
    input.select();
    let done = false;
    const finish = (save) => {
      if (done) return;
      done = true;
      const v = Number(input.value.replace(',', '.'));
      input.remove();
      el.classList.remove('editing');
      if (save && Number.isFinite(v)) commit(v);
      el.focus();
    };
    input.onkeydown = (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') finish(true);
      if (e.key === 'Escape') finish(false);
    };
    input.onblur = () => finish(true);
  }

  show();
  return {
    el,
    setDisabled(b) {
      disabled = b;
      el.classList.toggle('disabled', b);
      el.tabIndex = b ? -1 : 0;
    },
  };
}
