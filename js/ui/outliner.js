// Outliner: tree of scene objects. Clicking a row selects it.

export function createOutliner(root, { getScenario, getSelected, onSelect, onContextMenu }) {
  let builtKey = null;

  function row(depth, icon, text, id, selected) {
    const r = document.createElement('div');
    r.className = 'ol-row' + (selected ? ' selected' : '');
    r.style.paddingLeft = `${8 + depth * 14}px`;
    r.innerHTML = `<i data-lucide="${icon}"></i><span></span>`;
    r.querySelector('span').textContent = text;
    r.onclick = () => onSelect(id);
    r.oncontextmenu = (e) => {
      e.preventDefault();
      onSelect(id);
      onContextMenu({ clientX: e.clientX, clientY: e.clientY, id: typeof id === 'number' ? id : null, x: null });
    };
    return r;
  }

  function sync() {
    const sc = getScenario();
    const sel = getSelected();
    const key = [sel, sc.roadLength, sc.vehicles.map((v) => v.id).join(',')].join('|');
    if (key === builtKey) return;
    builtKey = key;
    root.innerHTML = '';
    root.appendChild(row(0, 'settings-2', 'Scenario', 'scenario', sel === 'scenario'));
    root.appendChild(row(1, 'route', `Road · ${sc.roadLength} m`, 'scenario', false));
    root.appendChild(row(1, 'folder', `Vehicles (${sc.vehicles.length})`, 'scenario', false));
    for (const v of [...sc.vehicles].sort((a, b) => a.id - b.id)) {
      root.appendChild(row(2, 'car', `V${v.id}`, v.id, sel === v.id));
    }
    lucide.createIcons();
  }

  return { sync };
}
