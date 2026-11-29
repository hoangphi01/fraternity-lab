// Context menu (right click). Items: { label, icon, shortcut, action, disabled } or { separator: true }
// or { title }. Closes on click outside, Escape, scroll, resize or after an action.
// Keyboard: ↑ ↓ to move, Enter to run.

let current = null;

export function closeMenu() {
  if (!current) return;
  current.remove();
  current = null;
  document.removeEventListener('pointerdown', outside, true);
  document.removeEventListener('keydown', keys, true);
  window.removeEventListener('blur', closeMenu);
  window.removeEventListener('resize', closeMenu);
}

function outside(e) {
  if (current && !current.contains(e.target)) closeMenu();
}

function keys(e) {
  if (!current) return;
  const items = [...current.querySelectorAll('.cm-item:not(.disabled)')];
  const i = items.indexOf(document.activeElement);
  if (e.key === 'Escape') closeMenu();
  else if (e.key === 'ArrowDown') items[(i + 1) % items.length]?.focus();
  else if (e.key === 'ArrowUp') items[(i - 1 + items.length) % items.length]?.focus();
  else return;
  e.preventDefault();
  e.stopPropagation();
}

export function openMenu(x, y, items) {
  closeMenu();
  const menu = document.createElement('div');
  menu.className = 'context-menu';
  menu.setAttribute('role', 'menu');
  for (const it of items) {
    if (it.separator) {
      menu.insertAdjacentHTML('beforeend', '<div class="cm-sep"></div>');
      continue;
    }
    if (it.title) {
      const t = document.createElement('div');
      t.className = 'cm-title';
      t.textContent = it.title;
      menu.appendChild(t);
      continue;
    }
    const b = document.createElement('button');
    b.className = 'cm-item' + (it.disabled ? ' disabled' : '');
    b.setAttribute('role', 'menuitem');
    b.disabled = !!it.disabled;
    b.innerHTML = `<i data-lucide="${it.icon || 'dot'}"></i><span class="cm-label"></span><span class="cm-key"></span>`;
    b.querySelector('.cm-label').textContent = it.label;
    b.querySelector('.cm-key').textContent = it.shortcut || '';
    if (!it.icon) b.querySelector('i').style.visibility = 'hidden';
    b.onclick = () => {
      closeMenu();
      it.action();
    };
    menu.appendChild(b);
  }
  document.body.appendChild(menu);
  lucide.createIcons();

  // keep the menu inside the window
  const r = menu.getBoundingClientRect();
  menu.style.left = `${Math.min(x, window.innerWidth - r.width - 4)}px`;
  menu.style.top = `${Math.min(y, window.innerHeight - r.height - 4)}px`;
  current = menu;
  menu.querySelector('.cm-item:not(.disabled)')?.focus();

  document.addEventListener('pointerdown', outside, true);
  document.addEventListener('keydown', keys, true);
  window.addEventListener('blur', closeMenu);
  window.addEventListener('resize', closeMenu);
}
