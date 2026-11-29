// Small fields reused by the Properties editor and forms: a toggle (on/off) and a choice (one of a list).
// Same contract as the number field: { el, setDisabled(bool) }.

export function createToggle({ label, value, onChange }) {
  const el = document.createElement('label');
  el.className = 'togglefield';
  el.innerHTML = '<span class="tf-label"></span><input type="checkbox" role="switch"><span class="tf-switch"></span>';
  el.querySelector('.tf-label').textContent = label;
  const input = el.querySelector('input');
  input.checked = Boolean(value);
  input.onchange = () => onChange(input.checked);
  return {
    el,
    setDisabled(b) {
      input.disabled = Boolean(b);
      el.classList.toggle('disabled', Boolean(b));
    },
  };
}

export function createChoice({ label, options, value, onChange }) {
  const el = document.createElement('label');
  el.className = 'choicefield';
  el.innerHTML = '<span class="cf-label"></span><select></select>';
  el.querySelector('.cf-label').textContent = label;
  const sel = el.querySelector('select');
  for (const [key, text] of options) sel.add(new Option(text, key));
  sel.value = value;
  sel.onchange = () => onChange(sel.value);
  return {
    el,
    setDisabled(b) {
      sel.disabled = Boolean(b);
      el.classList.toggle('disabled', Boolean(b));
    },
  };
}
