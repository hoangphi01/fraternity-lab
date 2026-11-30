// Properties editor: vertical tabs, collapsible panels, fields generated from PARAMS (js/sim.js).
import { createNumField } from './numfield.js';
import { createToggle, createChoice } from './fields.js';

const TABS = [
  { id: 'scenario', icon: 'settings-2', title: 'Scenario' },
  { id: 'vehicle', icon: 'car', title: 'Vehicle' },
  { id: 'channel', icon: 'radio', title: 'Channel' },
  { id: 'live', icon: 'activity', title: 'V2X live' },
];
const PER_VEHICLE = new Set(['vehicle', 'live']); // tabs about the selected vehicle

export function createProperties(root, { params, getTarget, getScenario, isLocked, onChange, getLive }) {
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
    const name = TABS.find((t) => t.id === tab).title;
    title.textContent = tab === 'vehicle' ? (vehicle ? `Vehicle V${vehicle.id}` : 'Vehicle') : PER_VEHICLE.has(tab) && vehicle ? `${name} · V${vehicle.id}` : name;
    body.appendChild(title);
    const about = getScenario().description;
    if (tab === 'scenario' && about) {
      const d = document.createElement('p');
      d.className = 'hint prop-about';
      d.textContent = about;
      body.appendChild(d);
    }

    const list = params.filter((p) => p.tab === tab);
    if (PER_VEHICLE.has(tab) && !vehicle) {
      body.insertAdjacentHTML('beforeend', '<p class="hint">Select a vehicle in the viewport or the outliner.</p>');
      return;
    }
    if (tab === 'live') {
      liveBox = document.createElement('div');
      liveBox.className = 'live-box';
      liveText = null;
      body.appendChild(liveBox);
      updateLive();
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
        if (p.type === 'points') {
          buildPoints(pb, p, obj);
          continue;
        }
        const max = typeof p.max === 'string' ? getScenario()[p.max] : p.max;
        const field = p.type === 'toggle'
          ? createToggle({ label: p.label, value: obj[p.key], onChange: (v) => onChange(p, v) })
          : p.type === 'choice'
            ? createChoice({ label: p.label, options: p.options, value: obj[p.key], onChange: (v) => onChange(p, v) })
            : createNumField({ label: p.label, unit: p.unit, min: p.min, max, step: p.step, value: obj[p.key], onChange: (v) => onChange(p, v) });
        field.setDisabled(isLocked() || (p.disabledBy && obj[p.disabledBy]?.length > 0) || (p.enabledBy && !(p.enabledBy.includes('=') ? String(obj[p.enabledBy.split('=')[0]]) === p.enabledBy.split('=')[1] : obj[p.enabledBy])));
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

  // List of points (e.g. a speed profile): one row per point with a field per column, delete, add.
  function buildPoints(parent, p, obj) {
    const items = obj[p.key] || [];
    const bound = (f) => ({ ...f, max: typeof f.max === 'string' ? getScenario()[f.max] : f.max });
    const emit = (next) => onChange(p, next);
    items.forEach((item, i) => {
      const row = document.createElement('div');
      row.className = 'points-row';
      for (const f of p.fields) {
        const b = bound(f);
        const field = createNumField({
          label: f.label, unit: f.unit, min: b.min, max: b.max, step: f.step, value: item[f.key],
          onChange: (v) => emit(items.map((it, k) => (k === i ? { ...it, [f.key]: v } : it))),
        });
        field.setDisabled(isLocked());
        row.appendChild(field.el);
      }
      const del = document.createElement('button');
      del.className = 'icon-btn';
      del.title = 'Remove point';
      del.disabled = isLocked();
      del.innerHTML = '<i data-lucide="x"></i>';
      del.onclick = () => emit(items.filter((_, k) => k !== i));
      row.appendChild(del);
      parent.appendChild(row);
    });
    const add = document.createElement('button');
    add.className = 'add-point';
    add.innerHTML = '<i data-lucide="plus"></i> Add point';
    add.disabled = isLocked() || items.length >= p.maxItems;
    add.onclick = () => emit([...items, p.newItem(obj, getScenario())]);
    parent.appendChild(add);
    if (p.note) {
      const n = document.createElement('p');
      n.className = 'hint';
      n.textContent = p.note;
      parent.appendChild(n);
    }
  }

  // Live lines of the selected vehicle (tab V2X live): refreshed on every sync, rebuilt only when they change.
  let liveBox = null;
  let liveText = null;
  function updateLive() {
    const v = getTarget('vehicle');
    if (!liveBox || !v || !getLive) return;
    const lines = getLive(v);
    const text = lines.map((l) => `${l.tone}:${l.text}`).join('\n');
    if (text === liveText) return;
    liveText = text;
    liveBox.replaceChildren(...lines.map((l) => {
      const d = document.createElement('div');
      d.className = `live-line ${l.tone}`;
      d.textContent = l.text;
      return d;
    }));
  }

  // Rebuild only when the structure changes (not every animation frame, and not while a field is dragged).
  function sync() {
    const v = getTarget('vehicle');
    // the values that enable or disable other fields of this tab are part of the structure
    const deps = params.filter((p) => p.tab === tab && (p.enabledBy || p.disabledBy)).map((p) => {
      const o = getTarget(p.target);
      const val = o?.[(p.enabledBy || p.disabledBy).split('=')[0]];
      return Array.isArray(val) ? val.length : String(val);
    });
    const key = [tab, v ? v.id : '-', isLocked(), tab === 'vehicle' ? getScenario().roadLength : '', ...deps].join('|');
    for (const b of tabsEl.children) b.classList.toggle('active', b.dataset.tab === tab);
    if (key !== builtKey) {
      builtKey = key;
      build();
      lucide.createIcons();
    }
    if (tab === 'live') updateLive();
  }

  // Values changed from outside (e.g. a vehicle dragged in the viewport): rebuild once.
  function invalidate() {
    builtKey = null;
    sync();
  }

  return { sync, setTab, invalidate, get tab() { return tab; } };
}
