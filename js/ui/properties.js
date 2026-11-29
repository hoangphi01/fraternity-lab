// Properties editor: vertical tabs, collapsible panels, fields generated from PARAMS (js/sim.js).
import { createNumField } from './numfield.js';

const TABS = [
  { id: 'scenario', icon: 'settings-2', title: 'Scenario' },
  { id: 'vehicle', icon: 'car', title: 'Vehicle' },
  { id: 'channel', icon: 'radio', title: 'Channel' },
];

export function createProperties(root, { params, getTarget, getScenario, isLocked, onChange }) {
  let tab = 'scenario';
  let builtKey = null;
  const collapsed = new Set();

  root.innerHTML = '<nav class="prop-tabs"></nav><div class="prop-body"></div>';
  const tabsEl = root.querySelector('.prop-tabs');
  const body = root.querySelector('.prop-body');

  for (const t of TABS) {
    const b = document.createElement('button');
    b.className = 'icon-btn';
    b.dataset.tab = t.id;
    b.title = t.title;
    b.innerHTML = `<i data-lucide="${t.icon}"></i>`;
    b.onclick = () => setTab(t.id);
    tabsEl.appendChild(b);
  }

  function setTab(id) {
    tab = id;
    sync();
  }

  function build() {
    body.innerHTML = '';
    const title = document.createElement('div');
    title.className = 'prop-title';
    const vehicle = getTarget('vehicle');
    title.textContent = tab === 'vehicle' ? (vehicle ? `Vehicle V${vehicle.id}` : 'Vehicle') : TABS.find((t) => t.id === tab).title;
    body.appendChild(title);

    const list = params.filter((p) => p.tab === tab);
    if (tab === 'vehicle' && !vehicle) {
      body.insertAdjacentHTML('beforeend', '<p class="hint">Select a vehicle in the viewport or the outliner.</p>');
      return;
    }

    const panels = [...new Set(list.map((p) => p.panel))];
    for (const name of panels) {
      const key = `${tab}/${name}`;
      const panel = document.createElement('section');
      panel.className = 'prop-panel' + (collapsed.has(key) ? ' collapsed' : '');
      panel.innerHTML = `<header class="prop-panel-head"><i data-lucide="chevron-down"></i><span></span></header><div class="prop-panel-body"></div>`;
      panel.querySelector('span').textContent = name;
      panel.querySelector('header').onclick = () => {
        panel.classList.toggle('collapsed');
        if (collapsed.has(key)) collapsed.delete(key); else collapsed.add(key);
      };
      const pb = panel.querySelector('.prop-panel-body');
      for (const p of list.filter((x) => x.panel === name)) {
        const obj = getTarget(p.target);
        const max = typeof p.max === 'string' ? getScenario()[p.max] : p.max;
        const field = createNumField({
          label: p.label, unit: p.unit, min: p.min, max, step: p.step, value: obj[p.key],
          onChange: (v) => onChange(p, v),
        });
        field.setDisabled(isLocked());
        pb.appendChild(field.el);
        if (p.note) {
          const n = document.createElement('p');
          n.className = 'hint';
          n.textContent = p.note;
          pb.appendChild(n);
        }
      }
      body.appendChild(panel);
    }
    if (isLocked()) body.insertAdjacentHTML('beforeend', '<p class="hint">Locked while running. Reset to edit.</p>');
  }

  // Rebuild only when the structure changes (not every animation frame, and not while a field is dragged).
  function sync() {
    const v = getTarget('vehicle');
    const key = [tab, v ? v.id : '-', isLocked(), tab === 'vehicle' ? getScenario().roadLength : ''].join('|');
    for (const b of tabsEl.children) b.classList.toggle('active', b.dataset.tab === tab);
    if (key === builtKey) return;
    builtKey = key;
    build();
    lucide.createIcons();
  }

  // Values changed from outside (e.g. a vehicle dragged in the viewport): rebuild once.
  function invalidate() {
    builtKey = null;
    sync();
  }

  return { sync, setTab, invalidate, get tab() { return tab; } };
}
