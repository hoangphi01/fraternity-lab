// Station tab: inside the ITS station of one CAM sender. The blocks and their clauses follow EN 302 637-2 v1.4.1
// (5.1 to 5.3, 6.1.3); the timing between them is the ITS station model of the scenario (model parameters).
// Above: the blocks with their latest event; below: the last seconds as rows (sample, check and generation,
// hand-over, reception), each CAM drawn from its position sample to its receptions.
import { stationTrace } from '../station.js';
import { el } from './table.js';

const WINDOW = 3;   // s of the time strip
const HOT = 0.2;    // s: a block is highlighted this long after its last event
const PAD_L = 80;   // px for the row labels
const PAD_R = 12;
const ROWS = ['Position', 'Check, CAM', 'Hand-over', 'Reception'];
const WHY_SHORT = { first: 'F', heading: 'H', position: 'P', speed: 'S', time: 'T', fixed: 'R' };

const ms = (s) => (s === null ? '—' : `${Math.round(s * 1000)} ms`);
const sec = (t) => `${t.toFixed(2)} s`;

export function createStationView(root, { getSim, getSelected }) {
  root.innerHTML = '<div class="cam-bar"><label>Sender <select class="st-filter"></select></label>'
    + '<span class="hint st-model"></span><span class="spacer"></span><span class="hint st-stats"></span></div>'
    + '<div class="st-blocks"></div><canvas class="st-strip"></canvas>';
  const $ = (s) => root.querySelector(s);
  const filter = $('.st-filter');
  const canvas = $('.st-strip');
  const ctx = canvas.getContext('2d');
  let lastSelected = null;
  filter.onchange = () => sync();

  const blocks = [
    { key: 'poti', title: 'POTI', clause: 'position and time · 5.1, 5.3.2' },
    { key: 'ca', title: 'CA basic service', clause: 'transmission management, encode CAM · 5.2, 6.1.3' },
    { key: 'nt', title: 'Networking & transport', clause: 'GeoNetworking/BTP, single hop · 5.3.3, 5.3.4.1' },
    { key: 'radio', title: 'Radio channel', clause: 'model: range D, latency, loss' },
    { key: 'rx', title: 'Receiving ITS-Ss', clause: 'N&T → decode CAM → LDM / applications · 4.4, 5.2' },
  ];
  const boxes = {};
  $('.st-blocks').replaceChildren(...blocks.flatMap((b, i) => {
    const box = el('div', 'st-block');
    const head = el('div', 'st-head');
    head.append(el('span', 'st-title', b.title), el('span', 'st-clause', b.clause));
    head.title = `${b.title}: ${b.clause}`;
    box.append(head, el('div', 'st-value'), el('div', 'st-value'));
    boxes[b.key] = box;
    return i < blocks.length - 1 ? [box, el('div', 'st-arrow', '→')] : [box];
  }));
  const setBox = (key, lines, hot, danger = false) => {
    const values = boxes[key].querySelectorAll('.st-value');
    values.forEach((v, i) => { v.textContent = lines[i] ?? ''; });
    boxes[key].classList.toggle('hot', hot);
    boxes[key].classList.toggle('danger', danger);
  };

  const css = (n) => getComputedStyle(canvas).getPropertyValue(n).trim();
  let w = 0;
  let h = 0;
  function resize() {
    const dpr = window.devicePixelRatio || 1;
    const r = canvas.getBoundingClientRect();
    if (r.width === w && r.height === h) return;
    w = r.width;
    h = r.height;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function senders(sim) {
    return sim.vehicles.filter((v) => v.camGen).map((v) => v.id);
  }

  function sync() {
    if (root.hidden) return;
    const sim = getSim();
    const sc = sim.scenario;
    // sender list; follow the vehicle selected in the viewport
    const ids = senders(sim);
    if (filter.options.length !== ids.length || ids.some((id, i) => filter.options[i].value !== String(id))) {
      const keep = filter.value;
      filter.replaceChildren(...ids.map((id) => { const o = el('option', null, `V${id}`); o.value = String(id); return o; }));
      filter.value = ids.map(String).includes(keep) ? keep : (ids.length ? String(ids[0]) : '');
    }
    const selected = getSelected();
    if (selected !== lastSelected) {
      lastSelected = selected;
      if (ids.includes(selected)) filter.value = String(selected);
    }
    const rate = sc.potiRate ?? 0;
    const handover = sc.handover ?? 0;
    const wait = sc.camLifetime ?? 0;
    $('.st-model').textContent = (rate || handover || wait)
      ? `Model: position ${rate ? `${rate} Hz` : 'exact'} · hand-over ${handover ? `every ${handover} s` : 'at once'} · max. wait ${wait ? `${wait} s` : 'none'}`
      : 'Model: ideal sender (position exact, hand-over at once); set it in Properties > Channel > ITS station';
    const id = filter.value === '' ? null : Number(filter.value);
    resize();
    if (id === null) {
      $('.st-stats').textContent = 'no vehicle sends CAMs';
      for (const b of blocks) setBox(b.key, [], false);
      draw(null, sim);
      return;
    }
    const all = stationTrace(sim, id, 0, sim.time);
    const st = all.stats;
    $('.st-stats').textContent = `${st.generated} generated · ${st.sent} handed over · ${st.dropped} dropped`
      + ` · age at hand-over ${ms(st.meanAgeAtSend)} mean, ${ms(st.maxAgeAtSend)} max`
      + ` · at reception ${ms(st.maxAgeAtArrival)} max`;
    const now = sim.time;
    const win = stationTrace(sim, id, Math.max(0, now - WINDOW), now);
    const gens = all.generated;
    const lastGen = gens.at(-1) ?? null;
    const lastOut = gens.filter((g) => g.sent !== null).at(-1) ?? null;
    const lastSent = gens.filter((g) => g.sent === true).at(-1) ?? null;
    const lastSample = rate > 0 ? Math.floor(now * rate + 1e-9) / rate : null;
    const arrivals = (lastSent?.rx ?? []).filter((c) => !c.lost && c.arrives <= now + 1e-9);
    const v = sim.vehicles.find((u) => u.id === id);

    setBox('poti', rate > 0
      ? [`a sample every ${(1 / rate).toFixed(3)} s`, `newest: ${sec(lastSample)}`]
      : ['exact state at each check', ''], rate > 0 && now - lastSample < HOT);
    setBox('ca', [`check every ${v.camGen.period} s`,
      lastGen ? `last CAM ${sec(lastGen.gen)} (${lastGen.why}), sample ${sec(lastGen.ref)}` : 'no CAM yet'],
    lastGen !== null && now - lastGen.gen < HOT);
    const waiting = gens.filter((g) => g.sent === null).length;
    setBox('nt', [handover ? `hand-over every ${handover} s${wait ? `, max. wait ${wait} s` : ''}` : 'hand-over at once',
      waiting ? `${waiting} waiting` : lastOut ? `${lastOut.sent ? 'handed over' : 'dropped'} ${sec(lastOut.t)}, age ${ms(lastOut.t - lastOut.ref)}` : ''],
    waiting > 0 || (lastOut !== null && now - lastOut.t < HOT), lastOut?.sent === false && now - lastOut.t < HOT);
    setBox('radio', [`range ${sc.range} m · latency ${sc.latency} s`, sc.loss ? `loss ${sc.loss}` : 'no loss'],
      lastSent !== null && now - lastSent.t < HOT);
    setBox('rx', [lastSent ? `${arrivals.length} of ${lastSent.rx.length} got the last CAM` : '',
      arrivals.length ? `age at reception ${ms(Math.max(...arrivals.map((c) => c.arrives - lastSent.ref)))}` : ''],
    arrivals.some((c) => now - c.arrives < HOT));
    draw(win, sim);
  }

  function draw(tr, sim) {
    if (!w || !h) return;
    ctx.clearRect(0, 0, w, h);
    const text = css('--text');
    const muted = css('--muted');
    const cam = css('--cam');
    const danger = css('--danger');
    const border = css('--border');
    const t1 = Math.max(sim.time, WINDOW);
    const t0 = t1 - WINDOW;
    const X = (t) => PAD_L + ((t - t0) / WINDOW) * (w - PAD_L - PAD_R);
    const top = 4;
    const axis = 14;
    const rowH = (h - top - axis) / ROWS.length;
    const Y = (r) => top + rowH * (r + 0.5);
    ctx.font = '10px system-ui';
    ctx.textBaseline = 'middle';
    // rows and labels
    ROWS.forEach((name, r) => {
      ctx.fillStyle = muted;
      ctx.fillText(name, 8, Y(r));
      ctx.strokeStyle = border;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(PAD_L, Y(r)); ctx.lineTo(w - PAD_R, Y(r)); ctx.stroke();
    });
    // time axis: a tick every 0.5 s
    ctx.font = '10px system-ui';
    ctx.textBaseline = 'alphabetic';
    for (let t = Math.ceil(t0 * 2) / 2; t <= t1 + 1e-9; t += 0.5) {
      ctx.fillStyle = muted;
      ctx.fillRect(X(t), h - axis, 1, 4);
      const label = `${t.toFixed(1)} s`;
      const right = X(t) + 2 + ctx.measureText(label).width > w; // the last label: left of its tick
      ctx.fillText(label, right ? X(t) - 2 - ctx.measureText(label).width : X(t) + 2, h - 3);
    }
    if (!tr) return;
    const inside = (t) => t >= t0 - 1e-9 && t <= t1 + 1e-9;
    // samples and checks: short ticks
    ctx.fillStyle = muted;
    for (const t of tr.samples) if (inside(t)) ctx.fillRect(X(t) - 0.5, Y(0) - 5, 1, 10);
    for (const t of tr.checks) if (inside(t)) ctx.fillRect(X(t) - 0.5, Y(1) - 2, 1, 4);
    // each CAM: sample -> generation -> hand-over -> receptions
    ctx.font = '10px system-ui';
    ctx.textBaseline = 'middle';
    for (const g of tr.generated) {
      const out = g.sent === null ? Math.min(sim.time, g.t) : g.t;
      ctx.strokeStyle = g.sent === false ? danger : cam;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(X(g.ref), Y(0));
      ctx.lineTo(X(g.gen), Y(1));
      ctx.lineTo(X(out), Y(2));
      ctx.stroke();
      // generation: dot with the trigger letter
      ctx.fillStyle = cam;
      ctx.beginPath(); ctx.arc(X(g.gen), Y(1), 3.5, 0, 2 * Math.PI); ctx.fill();
      ctx.fillStyle = text;
      ctx.fillText(WHY_SHORT[g.why] ?? '?', X(g.gen) + 5, Y(1) - 6);
      if (g.sent === false) { // dropped: a cross at the hand-over time
        ctx.strokeStyle = danger;
        ctx.lineWidth = 1.5;
        const x = X(g.t);
        ctx.beginPath(); ctx.moveTo(x - 4, Y(2) - 4); ctx.lineTo(x + 4, Y(2) + 4); ctx.moveTo(x - 4, Y(2) + 4); ctx.lineTo(x + 4, Y(2) - 4); ctx.stroke();
        continue;
      }
      if (g.sent === null) { // waiting: an open circle where it is now
        ctx.strokeStyle = cam;
        ctx.beginPath(); ctx.arc(X(out), Y(2), 3.5, 0, 2 * Math.PI); ctx.stroke();
        continue;
      }
      ctx.fillStyle = cam;
      ctx.fillRect(X(g.t) - 1, Y(2) - 5, 2, 10);
      for (const c of g.rx) {
        if (c.lost) {
          ctx.strokeStyle = danger;
          ctx.lineWidth = 1;
          const x = X(g.t);
          ctx.beginPath(); ctx.moveTo(x - 3, Y(3) - 3); ctx.lineTo(x + 3, Y(3) + 3); ctx.moveTo(x - 3, Y(3) + 3); ctx.lineTo(x + 3, Y(3) - 3); ctx.stroke();
          continue;
        }
        if (c.arrives > sim.time + 1e-9) continue;
        ctx.strokeStyle = cam;
        ctx.globalAlpha = 0.5;
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(X(g.t), Y(2)); ctx.lineTo(X(c.arrives), Y(3)); ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.fillStyle = cam;
        ctx.beginPath(); ctx.arc(X(c.arrives), Y(3), 2.5, 0, 2 * Math.PI); ctx.fill();
      }
    }
    // now
    ctx.fillStyle = css('--accent');
    ctx.fillRect(X(sim.time) - 0.5, top, 1, h - top - axis);
  }

  new ResizeObserver(() => sync()).observe(canvas);
  return { sync };
}
