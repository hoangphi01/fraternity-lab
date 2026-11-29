// Wiring: selection, run loop, toolbar, keyboard, theme. No simulation rules here.
import { Simulation, defaultScenario, VEHICLE_DEFAULTS, PARAMS } from './sim.js';
import { EventLog } from './log.js';
import { createRenderer } from './render.js';
import { createViewport } from './ui/viewport.js';
import { createProperties } from './ui/properties.js';
import { createOutliner } from './ui/outliner.js';
import { createTimeline } from './ui/timeline.js';
import { initLayout } from './ui/layout.js';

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
const overlays = { grid: true, links: true, range: true, labels: true };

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
});

const timeline = createTimeline($('timeline'), { getSim: () => sim });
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

$('btn-add').onclick = () => {
  const id = Math.max(0, ...scenario.vehicles.map((v) => v.id)) + 1;
  const rear = Math.min(...scenario.vehicles.map((v) => v.x));
  const x = Math.max(VEHICLE_DEFAULTS.length, rear - 40); // 40 m behind the last vehicle
  scenario.vehicles.push({ id, x, speed: VEHICLE_DEFAULTS.speed });
  selectedId = id;
  properties.setTab('vehicle');
  applySetup();
};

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
  a.download = `v2x-lab-log-${new Date().toISOString().replace(/[:.]/g, '-')}.txt`;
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
});

lucide.createIcons();
showTheme();
