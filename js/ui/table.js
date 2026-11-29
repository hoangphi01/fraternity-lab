// Small DOM helpers for tables of numbers (class "data"): used by the Results and CAM views.

export function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function table(head, rows) {
  const t = el('table', 'data');
  const tr = el('tr');
  for (const h of head) tr.appendChild(el('th', null, h));
  t.appendChild(el('thead')).appendChild(tr);
  const body = t.appendChild(el('tbody'));
  for (const r of rows) {
    const row = body.appendChild(el('tr'));
    for (const c of r) row.appendChild(el('td', null, c));
  }
  return t;
}
