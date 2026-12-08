// Wiring: selection, run loop, toolbar, keyboard, theme. No simulation rules here.
import { Simulation, defaultScenario, VEHICLE_DEFAULTS, PARAMS, newVehicle } from './sim.js';
import { EventLog, fileStamp } from './log.js';
import { createRenderer } from './render.js';
import { createViewport } from './ui/viewport.js';
import { createVehicleCard } from './ui/vehiclecard.js';
import { vehicleFacts } from './inspect.js';
import { createProperties } from './ui/properties.js';
import { createOutliner } from './ui/outliner.js';
import { createTimeline } from './ui/timeline.js';
import { initLayout } from './ui/layout.js';
import { createSpeedChart } from './ui/speedchart.js';
import { openMenu } from './ui/contextmenu.js';
import { openDialog } from './ui/dialog.js';
import { initFloatPanel } from './ui/floatpanel.js';
import { downloadText } from './ui/download.js';
import { parseScenario, serializeScenario, encodeHash, decodeHash } from './scenario-io.js';
import { EXAMPLES } from './examples.js';
import { TOOL_VERSION, sameMinor } from './version.js';
import { normalize } from './numbers.js';
import { stampLine, withStamp } from './stamp.js';
import { runSelfCheck } from './selfcheck.js';
import { toCSV } from './metrics.js';
import { createResults } from './ui/results.js';
import { parsePositionsCSV, buildRecording, scenarioFromRecording, compareRecording } from './replay.js';
import { scenarioId } from './stamp.js';
import { createConsole } from './ui/console.js';
import { createSweepView } from './ui/sweepview.js';
import { createCamView } from './ui/camview.js';
import { createStationView } from './ui/stationview.js';
import { camLines, liveStatus } from './camlog.js';
import { seekTo } from './seek.js';
import { exportFigure } from './ui/export.js';
import { startUpdater, justUpdated } from './updater.js';
import { createCommands } from './commands.js';


const MAX_VEHICLES = 50;
const $ = (id) => document.getElementById(id);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

const log = new EventLog();
const scenario = defaultScenario(); // the editable setup; the simulation runs on a copy
const sim = new Simulation(scenario, log);

let selectedId = null;
let cardOpen = false; // the vehicle card of the selected vehicle (opened by a click on it in the viewport)
const vehicleCard = createVehicleCard($('viewport-area'), { onClose: () => { cardOpen = false; refresh(); } });
let playing = false;
let lastFrame = 0;
let carry = 0; // simulated seconds not yet stepped
const overlays = { grid: true, links: true, range: true, labels: true, messages: true, cam: true, chart: true };

const locked = () => sim.started;
const selectedVehicle = () => scenario.vehicles.find((v) => v.id === selectedId) || null;

// ---------- editors ----------

const viewport = createViewport($('viewport'), {
  renderer: createRenderer($('viewport')),
  getSim: () => sim,
  isLocked: locked,
  getSelected: () => selectedId,
  onSelect: select,
  onVehicleClick(id) { cardOpen = true; select(id); },
  onMoveVehicle(id, x, lane) {
    const v = scenario.vehicles.find((o) => o.id === id);
    v.x = Math.min(scenario.roadLength, Math.max(0, x));
    if (lane !== undefined) v.lane = lane;
    sim.load(scenario);
    refresh();
  },
  onMovePoint(id, index, s) {
    const v = scenario.vehicles.find((o) => o.id === id);
    v.profile[index].s = Math.min(scenario.roadLength, Math.max(0, s));
    sim.load(scenario);
    refresh();
  },
  onRoadLength(x) {
    const p = PARAMS.find((q) => q.key === 'roadLength');
    const longest = Math.max(...scenario.vehicles.map((v) => Math.max(v.x, ...(v.profile ?? []).map((q) => q.s))));
    scenario.roadLength = normalize(Math.max(x, longest + p.step), p);
    sim.load(scenario);
    refresh();
  },
  onMoveEnd(id) {
    if (id === null) { log.add(0, 'SIM', `road length ${scenario.roadLength} m`); properties.invalidate(); return; }
    const v = scenario.vehicles.find((o) => o.id === id);
    log.add(0, `V${id}`, v.profile?.length ? `start ${v.x} m, speed points at ${v.profile.map((p) => `${p.s} m`).join(', ')}` : `moved to ${v.x} m${(scenario.lanes ?? 1) > 1 ? `, lane ${v.lane}` : ''}`);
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
  getLive: (v) => liveStatus(sim, v.id),
  onChange(p, value) {
    const obj = p.target === 'scenario' ? scenario : selectedVehicle();
    if (Array.isArray(value) && value.length === 0) delete obj[p.key];
    else obj[p.key] = value;
    if (p.key === 'roadLength') for (const v of scenario.vehicles) v.x = Math.min(v.x, value);
    if (p.key === 'lanes') for (const v of scenario.vehicles) v.lane = Math.min(v.lane ?? 1, value);
    applySetup();
  },
});

const outliner = createOutliner($('outliner'), {
  getScenario: () => scenario,
  getSelected: () => (selectedId === null && properties.tab === 'scenario' ? 'scenario' : selectedId),
  onSelect: select,
  onContextMenu: (c) => showContextMenu(c),
});

const timeline = createTimeline($('timeline'), { getSim: () => sim, onSeek: (t) => seek(t) });

// seek: forward keeps stepping, backward replays from the start (deterministic core)
function seek(t) {
  if (playing) pause();
  const r = seekTo(sim, scenario, t, log);
  if (r.markers) {
    timeline.clear();
    for (const e of r.markers) timeline.addMarker(e);
  }
  refresh();
}
const results = createResults($('results'), {
  getSim: () => sim, getScenario: () => scenario, isPlaying: () => playing, getStamp: () => stampLine(sim.scenario),
  getRecording: () => (recording && recording.id === scenarioId(scenario) ? { ...recording, compare: () => compareRecording(recording.rec, scenario, recording.offset) } : null),
});
const speedChart = createSpeedChart($('speed-chart'), { getSim: () => sim, getSelected: () => selectedId });
new ResizeObserver(() => { speedChart.resize(); speedChart.draw(); }).observe($('speed-chart'));
new ResizeObserver(() => { timeline.resize(); timeline.draw(); }).observe($('timeline'));
initLayout(() => {});

// ---------- state ----------

function select(id) {
  if (id === null || id === 'scenario') cardOpen = false;
  if (id === 'scenario') {
    selectedId = null;
    properties.setTab('scenario');
  } else {
    selectedId = id;
    if (id !== null && properties.tab !== 'live') properties.setTab('vehicle'); // V2X live stays on the new vehicle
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
  $('status').textContent = `${mode} · ${plural(sim.vehicles.length, 'vehicle')} · ${plural(sim.links.size, 'link')} · V2X Lab ${TOOL_VERSION}`;
  outliner.sync();
  properties.sync();
  viewport.draw({ overlays });
  if (cardOpen && selectedId !== null) vehicleCard.show(vehicleFacts(sim, selectedId), viewport.rectOf(selectedId));
  else vehicleCard.hide();
  timeline.draw();
  $('speed-box').hidden = !overlays.chart;
  $('speed-mode').textContent = sim.started ? 'recorded' : 'planned';
  if (overlays.chart) speedChart.draw();
  if (!$('results').hidden) results.render();
  if (!$('sweep').hidden) sweepView.sync();
  if (!$('cam').hidden) camView.sync();
  if (!$('station').hidden) stationView.sync();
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
  const copy = from ? { reactionTime: from.reactionTime, brakeDecel: from.brakeDecel, equipped: from.equipped } : {};
  scenario.vehicles.push(newVehicle({ id, x, speed: src.speed, targetSpeed: src.targetSpeed, accel: src.accel, ...copy }));
  log.add(0, `V${id}`, from ? `duplicated from V${from.id} at ${x} m` : `added at ${x} m`);
  selectedId = id;
  properties.setTab('vehicle');
  applySetup();
}

function duplicateVehicle(id) {
  const v = scenario.vehicles.find((o) => o.id === id);
  addVehicle(v.x - (v.length ?? VEHICLE_DEFAULTS.length) - 10, v); // 10 m gap behind the original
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
    const sel = selectedVehicle();
    const at = x === null ? null : Math.round(Math.min(scenario.roadLength, Math.max(0, x)));
    const pointItems = sel && at !== null && at > sel.x ? [{
      label: `Add speed point for V${sel.id} here (${at} m)`, icon: 'gauge',
      disabled: locked() || (sel.profile?.length ?? 0) >= 10,
      action: () => {
        sel.profile = [...(sel.profile || []), { s: at, v: sel.profile?.at(-1)?.v ?? sel.speed }];
        log.add(0, `V${sel.id}`, `speed point added at ${at} m`);
        applySetup();
      },
    }] : [];
    items = [
      { title: 'Scenario' },
      ...pointItems,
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

// each tab shows the view whose id is its data-view
for (const t of document.querySelectorAll('.tab')) {
  t.onclick = () => {
    for (const o of document.querySelectorAll('.tab')) {
      o.classList.toggle('active', o === t);
      $(o.dataset.view).hidden = o !== t;
    }
    // the station view needs room for its blocks and time strip: grow the bottom area if it is smaller (not saved)
    if (t.dataset.view === 'station' && $('bottom').offsetHeight < 300) $('bottom').style.height = '300px';
    refresh();
    if (t.dataset.view === 'console') con.focus();
  };
}

$('btn-record').classList.add('on');
$('btn-record').onclick = () => {
  log.recording = !log.recording;
  $('btn-record').classList.toggle('on', log.recording);
  setIcon($('btn-record'), log.recording ? 'circle-dot' : 'circle');
};

$('btn-export').onclick = () => downloadText(`v2x-lab-log-${fileStamp()}.txt`, withStamp(log.toText(), scenario));

$('btn-clear').onclick = () => log.clear();
$('btn-csv').onclick = () => downloadText(`v2x-lab-run-${fileStamp()}.csv`, withStamp(toCSV(sim), sim.scenario), 'text/csv');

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
  if (sim.started && !/^seek to/.test(entry.message)) timeline.addMarker(entry); // markers belong to the run, not to setup edits or seeks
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

// ---------- scenarios: examples, open, save, share ----------

// Replace the setup with another scenario (already validated) and frame it.
function loadScenario(next, source) {
  if (playing) pause();
  delete scenario.description; // not kept from the previous scenario
  Object.assign(scenario, structuredClone(next));
  selectedId = null;
  properties.setTab('scenario');
  log.add(0, 'SIM', `scenario loaded: ${source}`);
  if (scenario.description) log.add(0, 'SIM', scenario.description.replace(/\s*\n\s*/g, ' '));
  applySetup();
  properties.invalidate();
  viewport.frameAll();
}

function showError(title, e) {
  openDialog({ icon: 'triangle-alert', title, text: e.message });
}

$('btn-examples').onclick = (e) => {
  const r = e.currentTarget.getBoundingClientRect();
  openMenu(r.left, r.bottom + 4, [
    { title: 'Example scenarios' },
    ...EXAMPLES.map((ex) => ({ label: ex.name, icon: 'book-open', action: () => {
      loadScenario(ex.scenario, `example "${ex.name}"`);
      log.add(0, 'SIM', ex.description);
    } })),
  ]);
};

$('btn-open').onclick = () => $('file-open').click();
$('file-open').onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    if (/\.csv$/i.test(file.name)) importRecording(await file.text(), file.name);
    else loadScenario(parseScenario(await file.text()), `file ${file.name}`);
  } catch (err) {
    const csv = /\.csv$/i.test(file.name);
    openDialog({
      icon: 'triangle-alert',
      title: `Cannot open ${file.name}`,
      text: csv
        ? `${err.message}\n\nA .csv file is read as a recorded position log of the simulator. To open a saved scenario, choose its .json file.`
        : `${err.message}\n\nA .json file is read as a scenario saved by V2X Lab; a recorded position log is a .csv file.`,
    });
  }
};

// A recorded position log of the simulator: metrics of the recording, and a model scenario derived from it.
// The file is read in this browser only.
let recording = null; // { rec, offset, id, name }
function importRecording(text, name) {
  const rec = buildRecording(parsePositionsCSV(text));
  const { scenario: derived, offset } = scenarioFromRecording(rec, { hardBrake: scenario.hardBrake });
  const sc = parseScenario(JSON.stringify(derived)); // same validation as any file
  loadScenario(sc, `recording ${name}`);
  recording = { rec, offset, id: scenarioId(scenario), name };
  const brakes = sc.vehicles.filter((v) => v.brakeEvent).map((v) => `V${v.id} at ${v.brakeAt} s (${v.brakeDecel} m/s²)`);
  openDialog({
    icon: 'file-input',
    title: `Recording imported: ${rec.ids.length} vehicles`,
    text: [
      `${name}: ${rec.sim.time.toFixed(1)} s, sampled every ${rec.dt} s; lane axis (${rec.axis.map((a) => a.toFixed(3)).join(', ')}), points within ${rec.maxLateral.toFixed(2)} m of it.`,
      `The model scenario starts at ${offset.toFixed(1)} s of the recording, when every vehicle drives at least 5 m/s; speeds follow speed profiles (10 points) of the recording.`,
      `Emergency brakes found: ${brakes.length ? brakes.join(', ') : 'none'}.`,
      'Compare the recording with the model in Results. The file stays on this computer; nothing is uploaded.',
    ].join('\n\n'),
  });
}

$('btn-save').onclick = () => downloadText(`v2x-lab-scenario-${fileStamp()}.json`, serializeScenario(scenario), 'application/json');

$('btn-share').onclick = async () => {
  const url = location.href.split('#')[0] + encodeHash(scenario);
  let copied = false;
  try { await navigator.clipboard.writeText(url); copied = true; } catch (e) { /* clipboard blocked */ }
  openDialog({
    icon: 'link',
    title: copied ? 'Link copied' : 'Copy this link',
    text: (copied ? 'Anyone who opens this link sees the same scenario. The scenario is stored in the link itself; nothing is uploaded.\n\n' : '') + url,
  });
};

// ---------- command window and sweep ----------

// SVG or PNG of a chart, with the stamp of the current result
function figureMenu(button, { draw, w, h, title, name }) {
  const r = button.getBoundingClientRect();
  const go = (format) => exportFigure({ draw, w, h, title, stamp: stampLine(sim.scenario), name: `v2x-lab-${name}-${fileStamp()}`, format });
  openMenu(r.left, r.bottom + 4, [
    { title: 'Export figure (colours of the current theme)' },
    { label: 'SVG (vector, for papers)', icon: 'image-down', action: () => go('svg') },
    { label: 'PNG (2×)', icon: 'image', action: () => go('png') },
  ]);
}

// wall clock (ms) of t = 0 of the current run: the time of its "start" line in the log, or null
const runWall0 = () => {
  if (!sim.started) return null;
  const start = log.entries.findLast((e) => e.source === 'SIM' && /^start/.test(e.message));
  return start ? start.wall.getTime() - Math.round(start.simTime * 1000) : null;
};
const camView = createCamView($('cam'), {
  getSim: () => sim,
  getWall0: runWall0,
  onExport: (id) => downloadText(`v2x-lab-cam-${fileStamp()}.txt`, withStamp(`${camLines(sim, { id, wall0: runWall0() }).join('\n')}\n`, sim.scenario)),
});

const stationView = createStationView($('station'), { getSim: () => sim, getSelected: () => selectedId });

const sweepView = createSweepView($('sweep'), {
  getScenario: () => scenario,
  onExportImage: (button, fig) => figureMenu(button, fig),
  onExportCSV: (text) => downloadText(`v2x-lab-sweep-${fileStamp()}.csv`, withStamp(text, scenario), 'text/csv'),
});

// what the commands may do with the app
const app = {
  get scenario() { return scenario; },
  get sim() { return sim; },
  maxVehicles: MAX_VEHICLES,
  changed(id) {
    if (id === null) selectedId = null;
    else if (id !== undefined) { selectedId = id; properties.setTab('vehicle'); }
    applySetup();
    properties.invalidate();
  },
  refresh: () => refresh(),
  reset: () => $('btn-reset').click(),
  load: (sc, source) => loadScenario(sc, source),
  csv: () => $('btn-csv').click(),
  clearConsole: () => con.clear(),
  showSweep: (param, rows) => sweepView.show(param, rows),
};
const execCommand = createCommands(app);
const con = createConsole($('console'), {
  exec(cmd) {
    if (playing) pause(); // a command never runs next to the animation
    log.add(sim.time, 'CMD', `${cmd.name}(${[...cmd.args.map((a) => JSON.stringify(a)), ...Object.entries(cmd.kw).map(([k, v]) => `${k}=${JSON.stringify(v)}`)].join(', ')})`);
    return execCommand(cmd);
  },
});

// the app has its own context menus; keep the browser menu only where text can be copied or typed
document.addEventListener('contextmenu', (e) => {
  if (!e.target.closest('#log, input')) e.preventDefault();
});

// ---------- keyboard ----------

document.addEventListener('keydown', (e) => {
  if (e.target.closest('input, select')) return; // typing; number fields handle their own arrow keys
  if (e.key === 'Escape' && cardOpen) { cardOpen = false; refresh(); return; }
  if (e.code === 'Space') { e.preventDefault(); $('btn-play').click(); }
  else if (e.code === 'ArrowRight' && !$('btn-step').disabled) $('btn-step').click();
  else if (e.code === 'ArrowLeft' && sim.time > 0) seek(sim.time - sim.scenario.timeStep);
  else if (e.key === 'r' || e.key === 'R') $('btn-reset').click();
  else if (e.key === 't' || e.key === 'T') $('btn-theme').click();
  else if (e.key === 'a' || e.key === 'A') { if (!$('btn-add').disabled) $('btn-add').click(); }
  else if (e.key === 'Delete' || e.key === 'Backspace') { if (!$('btn-remove').disabled) $('btn-remove').click(); }
  else if (e.key === 'Home') $('btn-frame').click();
  else if ((e.key === 'd' || e.key === 'D') && e.shiftKey) { if (selectedId !== null && canAdd()) duplicateVehicle(selectedId); }
  else if (e.key === 'f' || e.key === 'F') frameSelected();
});

// ---------- start ----------

initFloatPanel($('speed-box'));
$('btn-speed-export').onclick = (e) => {
  e.stopPropagation();
  figureMenu(e.currentTarget, { draw: (t) => speedChart.draw(t), w: 800, h: 400, title: 'Speed (m/s)', name: 'speed' });
};

const updated = justUpdated(); // set when this load comes from the updater
try {
  const fromLink = decodeHash(location.hash);
  if (fromLink) {
    loadScenario(fromLink.scenario, updated ? `kept after the update to ${updated}` : `link (made with ${fromLink.tool ? `V2X Lab ${fromLink.tool}` : 'an older version'})`);
    if (!updated && !sameMinor(fromLink.tool, TOOL_VERSION)) {
      openDialog({
        icon: 'triangle-alert',
        title: 'Link from another version',
        text: `This link was made with ${fromLink.tool ? `V2X Lab ${fromLink.tool}` : 'an older version of V2X Lab'}; this is ${TOOL_VERSION}. The scenario is loaded, but results can differ if the model changed. Compare with the stamp of the original result.`,
      });
    }
  }
} catch (e) {
  showError('Cannot load the scenario from the link', e);
}

// self-check: the model against hand-calculated answers, shown in the status bar
{
  const checks = runSelfCheck();
  const passed = checks.filter((c) => c.ok).length;
  const badge = $('selfcheck');
  badge.classList.toggle('fail', passed < checks.length);
  badge.innerHTML = `<i data-lucide="${passed === checks.length ? 'circle-check' : 'circle-x'}"></i> Self-check ${passed}/${checks.length}`;
  // one block per case: mark, name, then the formula and the result indented as a block
  const fmt = (v) => (!Number.isFinite(v) ? String(v) : v !== 0 && Math.abs(v) < 1e-3 ? v.toExponential(1) : String(Number(v.toPrecision(6))));
  badge.onclick = () => {
    const list = document.createElement('ul');
    list.className = 'check-list';
    for (const c of checks) {
      const li = document.createElement('li');
      li.className = c.ok ? 'ok' : 'fail';
      li.innerHTML = '<span class="mark"></span><div><div class="name"></div><div class="detail"></div><div class="detail result"></div></div>';
      li.querySelector('.mark').textContent = c.ok ? '✓' : '✗';
      li.querySelector('.name').textContent = c.name;
      li.querySelector('.detail').textContent = c.formula;
      li.querySelector('.result').textContent = c.tolerance === 0 && c.expected === 1
        ? (c.ok ? 'as expected' : 'not as expected')
        : `got ${fmt(c.actual)}${c.unit ? ` ${c.unit}` : ''} (tolerance ${fmt(c.tolerance)})`;
      list.appendChild(li);
    }
    openDialog({ icon: passed === checks.length ? 'circle-check' : 'triangle-alert', title: `Self-check ${passed}/${checks.length}`, content: list });
  };
  if (passed < checks.length) log.add(0, 'SIM', `self-check failed: ${checks.filter((c) => !c.ok).map((c) => c.name).join(', ')}`);
}

if (updated) log.add(0, 'SIM', `updated to V2X Lab ${updated}`);

// new versions: a bar in the top bar; automatic when the tab is hidden and nothing is running
startUpdater({
  getLink: () => location.href.split('#')[0] + encodeHash(scenario),
  canAutoUpdate: () => !sim.started,
  onAvailable: (version, apply) => {
    const bar = $('update-bar');
    bar.textContent = `V2X Lab ${version} is available · Update`;
    bar.hidden = false;
    bar.onclick = apply;
  },
});

// desktop tool: tell phone and tablet users once
if (window.matchMedia('(max-width: 900px), (hover: none) and (pointer: coarse)').matches) {
  openDialog({
    icon: 'monitor',
    title: 'Desktop only',
    text: 'V2X Lab works on a computer with a mouse or trackpad and a wide screen. Please open it on a desktop or laptop.',
    buttons: [{ label: 'Continue anyway', primary: true }],
  });
}

lucide.createIcons();
showTheme();
