import { Simulation, defaultScenario, VEHICLE_DEFAULTS } from './sim.js';
import { EventLog } from './log.js';
import { createRenderer } from './render.js';

const MAX_VEHICLES = 50;
const $ = (id) => document.getElementById(id);

const log = new EventLog();
let scenario = defaultScenario(); // the editable setup; the simulation runs on a copy
const sim = new Simulation(scenario, log);
const renderer = createRenderer($('canvas'));

let playing = false;
let selectedId = null;
let lastFrame = 0;
let carry = 0; // simulated seconds not yet stepped

// ---------- helpers ----------

function setIcon(button, name) {
  button.innerHTML = `<i data-lucide="${name}"></i>`;
  lucide.createIcons();
}

function editable() {
  return !sim.started;
}

function clampInput(input) {
  const v = Number(input.value);
  const min = Number(input.min);
  const max = input.max === '' ? Infinity : Number(input.max);
  return Math.min(max, Math.max(min, Number.isFinite(v) ? v : min));
}

function draw() {
  renderer.draw(sim, selectedId);
}

// ---------- UI state ----------

function refresh() {
  const locked = !editable();
  for (const id of ['in-road', 'in-range', 'in-dt', 'in-x', 'in-v']) $(id).disabled = locked;
  $('btn-add').disabled = locked || scenario.vehicles.length >= MAX_VEHICLES;
  $('btn-remove').disabled = locked || selectedId === null || scenario.vehicles.length <= 1;
  $('btn-play').disabled = sim.finished;
  $('btn-step').disabled = sim.finished || playing;

  $('in-road').value = scenario.roadLength;
  $('in-range').value = scenario.range;
  $('in-dt').value = scenario.timeStep;

  const v = scenario.vehicles.find((x) => x.id === selectedId);
  $('vehicle-form').hidden = !v;
  $('sel-hint').hidden = !!v;
  $('sel-name').textContent = v ? `V${v.id}` : '—';
  if (v) {
    $('in-x').max = scenario.roadLength;
    $('in-x').value = v.x;
    $('in-v').value = v.speed;
  }

  const mode = sim.finished ? 'Finished' : playing ? 'Running' : sim.started ? 'Paused' : 'Setup';
  $('status').textContent = `${mode} · t = ${sim.time.toFixed(2)} s · ${sim.vehicles.length} vehicles · ${sim.links.size} links`;
  draw();
}

// Apply an edit of the setup and restart from it (only allowed before the run starts).
function applySetup() {
  sim.load(scenario);
  refresh();
}

// ---------- simulation loop ----------

function frame(now) {
  if (!playing) return;
  const elapsed = Math.min(0.25, (now - lastFrame) / 1000); // s, capped after a hidden tab
  lastFrame = now;
  carry += elapsed * Number($('sel-speed').value);
  while (carry >= sim.scenario.timeStep && !sim.finished) {
    sim.step();
    carry -= sim.scenario.timeStep;
  }
  if (sim.finished) playing = false;
  if (!playing) setIcon($('btn-play'), 'play');
  refresh();
  if (playing) requestAnimationFrame(frame);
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

// ---------- toolbar ----------

$('btn-play').onclick = () => (playing ? pause() : play());

$('btn-step').onclick = () => {
  sim.step();
  refresh();
};

$('btn-reset').onclick = () => {
  if (playing) pause();
  log.add(sim.time, 'SIM', 'reset to setup');
  applySetup();
};

$('btn-add').onclick = () => {
  const id = Math.max(0, ...scenario.vehicles.map((v) => v.id)) + 1;
  const rear = Math.min(...scenario.vehicles.map((v) => v.x));
  const x = Math.max(VEHICLE_DEFAULTS.length, rear - 40); // 40 m behind the last vehicle
  scenario.vehicles.push({ id, x, speed: VEHICLE_DEFAULTS.speed });
  selectedId = id;
  applySetup();
};

$('btn-remove').onclick = () => {
  scenario.vehicles = scenario.vehicles.filter((v) => v.id !== selectedId);
  selectedId = null;
  applySetup();
};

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

// ---------- settings ----------

$('in-road').onchange = (e) => { scenario.roadLength = clampInput(e.target); applySetup(); };
$('in-range').onchange = (e) => { scenario.range = clampInput(e.target); applySetup(); };
$('in-dt').onchange = (e) => { scenario.timeStep = clampInput(e.target); applySetup(); };
$('in-x').onchange = (e) => {
  scenario.vehicles.find((v) => v.id === selectedId).x = clampInput(e.target);
  applySetup();
};
$('in-v').onchange = (e) => {
  scenario.vehicles.find((v) => v.id === selectedId).speed = clampInput(e.target);
  applySetup();
};

// ---------- canvas ----------

$('canvas').onclick = (e) => {
  const r = e.target.getBoundingClientRect();
  selectedId = renderer.hit(sim, e.clientX - r.left, e.clientY - r.top);
  refresh();
};

new ResizeObserver(() => {
  renderer.resize();
  draw();
}).observe($('canvas'));

// ---------- log view ----------

log.onChange((entry) => {
  const pre = $('log');
  if (entry === null) {
    pre.textContent = '';
    return;
  }
  pre.textContent += EventLog.format(entry) + '\n';
  pre.scrollTop = pre.scrollHeight;
});

// ---------- theme: auto -> light -> dark ----------

const THEMES = { auto: 'sun-moon', light: 'sun', dark: 'moon' };

function currentTheme() {
  return document.documentElement.dataset.theme || 'auto';
}

function showTheme() {
  const t = currentTheme();
  $('btn-theme').title = `Theme: ${t} (T)`;
  setIcon($('btn-theme'), THEMES[t]);
  draw(); // canvas colours are read from CSS variables at draw time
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

// redraw when the system theme changes while in auto mode
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', draw);

// ---------- keyboard ----------

document.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  if (e.code === 'Space') { e.preventDefault(); $('btn-play').click(); }
  if (e.code === 'ArrowRight' && !$('btn-step').disabled) $('btn-step').click();
  if (e.key === 'r' || e.key === 'R') $('btn-reset').click();
  if (e.key === 't' || e.key === 'T') $('btn-theme').click();
});

lucide.createIcons();
showTheme();
refresh();
