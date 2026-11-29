// Modal dialog, reused for every message: title with icon, text, buttons.
// openDialog({ icon, title, text, buttons: [{ label, primary, action }] }) -> close()

export function openDialog({ icon = 'info', title, text, buttons = [{ label: 'OK', primary: true }] }) {
  const back = document.createElement('div');
  back.className = 'dialog-back';
  back.innerHTML = `
    <div class="dialog" role="dialog" aria-modal="true">
      <header><i data-lucide="${icon}"></i><span class="dialog-title"></span></header>
      <p class="dialog-text"></p>
      <footer></footer>
    </div>`;
  back.querySelector('.dialog-title').textContent = title;
  back.querySelector('.dialog-text').textContent = text;
  const close = () => {
    back.remove();
    document.removeEventListener('keydown', onKey, true);
  };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
  };
  const footer = back.querySelector('footer');
  for (const b of buttons) {
    const el = document.createElement('button');
    el.textContent = b.label;
    if (b.primary) el.className = 'primary';
    el.onclick = () => { close(); if (b.action) b.action(); };
    footer.appendChild(el);
  }
  document.body.appendChild(back);
  document.addEventListener('keydown', onKey, true);
  lucide.createIcons();
  footer.querySelector('.primary, button')?.focus();
  return close;
}
