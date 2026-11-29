// Modal dialog, reused for every message: title with icon, text, buttons.
// openDialog({ icon, title, text | content, buttons: [{ label, primary, action }] }) -> close()
// `content` (a DOM node) is for structured messages: lists with real indentation instead of spaces.

export function openDialog({ icon = 'info', title, text, content, buttons = [{ label: 'OK', primary: true }] }) {
  const back = document.createElement('div');
  back.className = 'dialog-back';
  back.innerHTML = `
    <div class="dialog" role="dialog" aria-modal="true">
      <header><i data-lucide="${icon}"></i><span class="dialog-title"></span></header>
      <p class="dialog-text"></p>
      <footer></footer>
    </div>`;
  back.querySelector('.dialog-title').textContent = title;
  const body = back.querySelector('.dialog-text');
  if (content) {
    const box = document.createElement('div');
    box.className = 'dialog-text dialog-body';
    box.appendChild(content);
    body.replaceWith(box);
  } else {
    body.textContent = text;
  }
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
