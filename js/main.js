// Wiring: selection, run loop, toolbar, keyboard, theme. No simulation rules here.
import { Simulation, defaultScenario, VEHICLE_DEFAULTS, PARAMS } from './sim.js';
import { EventLog, localTimestamp } from './log.js';
import { createRenderer } from './render.js';
import { createViewport } from './ui/viewport.js';
import { createProperties } from './ui/properties.js';
import { createOutliner } from './ui/outliner.js';
import { createTimeline } from './ui/timeline.js';
import { initLayout } from './ui/layout.js';
import { createSpeedChart } from './ui/speedchart.js';
import { openMenu } from './ui/contextmenu.js';

const VERSION = '0.2.0';
const MAX_VEHICLES = 50;
const $ = (id) => document.getElementById(id);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

const log = new EventLog();
const scenario = defaultScenario(); // the editable setup; the simulation runs on a copy
const sim = new Simulation(scenario, log);

let selectedId = null;
let playing = false;
let lastFrame = 0;
let carry = 0; // simulated seconds not yet stepped
const overlays = { grid: true, links: true, range: true, labels: true, chart: true };

const locked = () => sim.started;
const selectedVehicle = () => scenario.vehicles.find((v) => v.id === selectedId) || null;

// ---------- editors ----------

const viewport = createViewport($('viewport'), {
  renderer: createRenderer($('viewport')),
  getSim: () => sim,
  isLocked: locked,
  getSelected: () => selectedId,
  onSelect: select,
  onMoveVehicle(id, x) {
    const v = scenario.vehicles.find((o) => o.id === id);
    v.x = Math.min(scenario.roadLength, Math.max(0, x));
    sim.load(scenario);
    refresh();
  },
  onMoveEnd(id) {
    log.add(0, `V${id}`, `moved to ${scenario.vehicles.find((o) => o.id === id).x} m`);
    properties.invalidate();
  },
  onContextMenu: (c) => showContextMenu(c),
  redraw: () => refresh(),
});

const properties = createProperties($('properties'), {
  params: PARAMS,
  getTarget: (t) => (t === 'scenario' ? scenario : selectedVehicle()),
  getScenario: () => scenario,
  isLocked: locked,
  onChange(p, value) {
    const obj = p.target === 'scenario' ? scenario : selectedVehicle();
    obj[p.key] = value;
    if (p.key === 'roadLength') for (const v of scenario.vehicles) v.x = Math.min(v.x, value);
    applySetup();
  },
});

const outliner = createOutliner($('outliner'), {
  getScenario: () => scenario,
  getSelected: () => (selectedId === null && properties.tab === 'scenario' ? 'scenario' : selectedId),
  onSelect: select,
  onContextMenu: (c) => showContextMenu(c),
});

const timeline = createTimeline($('timeline'), { getSim: () => sim });
const speedChart = createSpeedChart($('speed-chart'), { getSim: () => sim, getSelected: () => selectedId });
new ResizeObserver(() => { speedChart.resize(); speedChart.draw(); }).observe($('speed-chart'));
new ResizeObserver(() => { timeline.resize(); timeline.draw(); }).observe($('timeline'));
initLayout(() => {});

// ---------- state ----------

function select(id) {
  if (id === 'scenario') {
    selectedId = null;
    properties.setTab('scenario');
  } else {
    selectedId = id;
    if (id !== null) properties.setTab('vehicle');
  }
  refresh();
}

function applySetup() {
  sim.load(scenario);
  timeline.clear();
  refresh();
}

function refresh() {
  $('btn-add').disabled = locked() || scenario.vehicles.length >= MAX_VEHICLES;
  $('btn-remove').disabled = locked() || selectedId === null || scenario.vehicles.length <= 1;
  $('btn-play').disabled = sim.finished;
  $('btn-step').disabled = sim.finished || playing;
  $('time').textContent = `t = ${sim.time.toFixed(2)} s`;
  const mode = sim.finished ? 'Finished' : playing ? 'Running' : sim.started ? 'Paused' : 'Setup';
  $('status').textContent = `${mode} · ${plural(sim.vehicles.length, 'vehicle')} · ${plural(sim.links.size, 'link')} · V2X Lab ${VERSION}`;
  outliner.sync();
  properties.sync();
  viewport.draw({ overlays });
  timeline.draw();
  $('speed-box').hidden = !overlays.chart;
  $('speed-mode').textContent = sim.started ? 'recorded' : 'planned';
  if (overlays.chart) speedChart.draw();
}

function setIcon(button, name) {
  button.innerHTML = `<i data-lucide="${name}"></i>`;
  lucide.createIcons();
}

// ---------- run loop ----------

function frame(now) {
  if (!playing) return;
  const elapsed = Math.min(0.25, (now - lastFrame) / 1000); // s, capped after a hidden tab
  lastFrame = now;
  carry += elapsed * Number($('sel-speed').value);
  while (carry >= sim.scenario.timeStep && !sim.finished) {
    sim.step();
    carry -= sim.scenario.timeStep;
  }
  if (sim.finished) pause();
  else { refresh(); requestAnimationFrame(frame); }
}

function play() {
  if (sim.finished) return;
  playing = true;
  carry = 0;
  lastFrame = performance.now();
  setIcon($('btn-play'), 'pause');
  requestAnimationFrame(frame);
}

function pause() {
  playing = false;
  setIcon($('btn-play'), 'play');
  refresh();
}

$('btn-play').onclick = () => (playing ? pause() : play());
$('btn-step').onclick = () => { sim.step(); refresh(); };
$('btn-reset').onclick = () => {
  if (playing) pause();
  log.add(sim.time, 'SIM', 'reset to setup');
  applySetup();
};

// ---------- tools ----------

// Add a vehicle at x (m), or 40 m behind the last vehicle; `from` copies its motion parameters.
function addVehicle(x, from) {
  const id = Math.max(0, ...scenario.vehicles.map((v) => v.id)) + 1;
  if (x === undefined) x = Math.min(...scenario.vehicles.map((v) => v.x)) - 40;
  x = Math.round(Math.min(scenario.roadLength, Math.max(VEHICLE_DEFAULTS.length, x)));
  const src = from || VEHICLE_DEFAULTS;
  scenario.vehicles.push({ id, x, speed: src.speed, targetSpeed: src.targetSpeed, accel: src.accel });
  log.add(0, `V${id}`, from ? `duplicated from V${from.id} at ${x} m` : `added at ${x} m`);
  selectedId = id;
  properties.setTab('vehicle');
  applySetup();
}

function duplicateVehicle(id) {
  const v = scenario.vehicles.find((o) => o.id === id);
  addVehicle(v.x - VEHICLE_DEFAULTS.length - 10, v); // 10 m gap behind the original
}

function frameSelected() {
  const v = sim.vehicles.find((o) => o.id === selectedId);
  if (v) viewport.frameVehicle(v);
}

const canAdd = () => !locked() && scenario.vehicles.length < MAX_VEHICLES;

// Right click in the viewport or the outliner: a vehicle menu or a scenario menu.
function showContextMenu({ clientX, clientY, id, x }) {
  let items;
  if (id !== null) {
    select(id);
    const v = scenario.vehicles.find((o) => o.id === id);
    items = [
      { title: `Vehicle V${id}` },
      { label: 'Frame selected', icon: 'focus', shortcut: 'F', action: frameSelected },
      { label: 'Properties', icon: 'sliders-horizontal', action: () => properties.setTab('vehicle') },
      { separator: true },
      { label: 'Duplicate', icon: 'copy', shortcut: '⇧D', disabled: !canAdd(), action: () => duplicateVehicle(id) },
      { label: 'Brake to stop', icon: 'circle-stop', disabled: locked() || v.targetSpeed === 0,
        action: () => { v.targetSpeed = 0; log.add(0, `V${id}`, 'target speed set to 0 (brake to stop)'); properties.invalidate(); applySetup(); } },
      { separator: true },
      { label: 'Delete', icon: 'trash-2', shortcut: 'Del', disabled: locked() || scenario.vehicles.length <= 1,
        action: () => $('btn-remove').click() },
    ];
  } else {
    items = [
      { title: 'Scenario' },
      ...(x !== null ? [{ label: `Add vehicle here (${Math.round(Math.min(scenario.roadLength, Math.max(0, x)))} m)`, icon: 'map-pin-plus', disabled: !canAdd(), action: () => addVehicle(x) }] : []),
      { label: 'Add vehicle', icon: 'plus', shortcut: 'A', disabled: !canAdd(), action: () => addVehicle() },
      { separator: true },
      { label: 'Frame all', icon: 'scan', shortcut: 'Home', action: () => viewport.frameAll() },
      { label: 'Scenario properties', icon: 'settings-2', action: () => select('scenario') },
    ];
  }
  if (locked()) items.push({ separator: true }, { title: 'Reset (R) to edit the scenario' });
  openMenu(clientX, clientY, items);
}

$('btn-add').onclick = () => addVehicle();

$('btn-remove').onclick = () => {
  scenario.vehicles = scenario.vehicles.filter((v) => v.id !== selectedId);
  selectedId = null;
  applySetup();
};

$('btn-frame').onclick = () => viewport.frameAll();

for (const b of document.querySelectorAll('[data-overlay]')) {
  b.onclick = () => {
    overlays[b.dataset.overlay] = !overlays[b.dataset.overlay];
    b.classList.toggle('on', overlays[b.dataset.overlay]);
    refresh();
  };
}

// ---------- bottom area: timeline / log ----------

for (const t of document.querySelectorAll('.tab')) {
  t.onclick = () => {
    for (const o of document.querySelectorAll('.tab')) o.classList.toggle('active', o === t);
    $('timeline').hidden = t.dataset.view !== 'timeline';
    $('log').hidden = t.dataset.view !== 'log';
  };
}

$('btn-record').classList.add('on');
$('btn-record').onclick = () => {
  log.recording = !log.recording;
  $('btn-record').classList.toggle('on', log.recording);
  setIcon($('btn-record'), log.recording ? 'circle-dot' : 'circle');
};

$('btn-export').onclick = () => {
  const blob = new Blob([log.toText()], { type: 'text/plain' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  // local time in the file name too, e.g. v2x-lab-log-2026-11-29_13-29-25.txt
  a.download = `v2x-lab-log-${localTimestamp(new Date()).slice(0, 19).replace(' ', '_').replace(/:/g, '-')}.txt`;
  a.click();
  URL.revokeObjectURL(a.href);
};

$('btn-clear').onclick = () => log.clear();

log.onChange((entry) => {
  const pre = $('log');
  if (entry === null) {
    pre.textContent = '';
    timeline.clear();
    timeline.draw();
    return;
  }
  pre.textContent += EventLog.format(entry) + '\n';
  pre.scrollTop = pre.scrollHeight;
  if (sim.started) timeline.addMarker(entry); // markers belong to the run, not to setup edits
});

// ---------- theme: auto -> light -> dark ----------

const THEMES = { auto: 'sun-moon', light: 'sun', dark: 'moon' };
const currentTheme = () => document.documentElement.dataset.theme || 'auto';

function showTheme() {
  $('btn-theme').title = `Theme: ${currentTheme()} (T)`;
  setIcon($('btn-theme'), THEMES[currentTheme()]);
  refresh(); // canvas colours are read from CSS variables at draw time
}

$('btn-theme').onclick = () => {
  const order = Object.keys(THEMES);
  const next = order[(order.indexOf(currentTheme()) + 1) % order.length];
  if (next === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = next;
  try {
    if (next === 'auto') localStorage.removeItem('theme');
    else localStorage.setItem('theme', next);
  } catch (e) { /* storage blocked: the choice lasts for this page only */ }
  showTheme();
};

window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', refresh);

// the app has its own context menus; keep the browser menu only where text can be copied or typed
document.addEventListener('contextmenu', (e) => {
  if (!e.target.closest('#log, input')) e.preventDefault();
});

// ---------- keyboard ----------

document.addEventListener('keydown', (e) => {
  if (e.target.closest('input, select')) return; // typing; number fields handle their own arrow keys
  if (e.code === 'Space') { e.preventDefault(); $('btn-play').click(); }
  else if (e.code === 'ArrowRight' && !$('btn-step').disabled) $('btn-step').click();
  else if (e.key === 'r' || e.key === 'R') $('btn-reset').click();
  else if (e.key === 't' || e.key === 'T') $('btn-theme').click();
  else if (e.key === 'a' || e.key === 'A') { if (!$('btn-add').disabled) $('btn-add').click(); }
  else if (e.key === 'Delete' || e.key === 'Backspace') { if (!$('btn-remove').disabled) $('btn-remove').click(); }
  else if (e.key === 'Home') $('btn-frame').click();
  else if ((e.key === 'd' || e.key === 'D') && e.shiftKey) { if (selectedId !== null && canAdd()) duplicateVehicle(selectedId); }
  else if (e.key === 'f' || e.key === 'F') frameSelected();
});

lucide.createIcons();
showTheme();
