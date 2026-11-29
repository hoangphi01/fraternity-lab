// CAM monitor (bottom tab): per sender and per receiver-sender pair, is the CAM getting through, how often,
// and the message lines like a capture. Built only when shown and when the time or the filter changed.
import { camLines, camPairs, camSenders } from '../camlog.js';
import { el, table } from './table.js';

const LINES = 300; // lines kept on screen (the export has all of them)
const EVERY = 250; // ms, at most 4 rebuilds per second while running (the last state is always shown)

export function createCamView(root, { getSim, getWall0, onExport }) {
  root.innerHTML = '<div class="cam-bar"><label>Vehicle <select class="cam-filter"></select></label>'
    + '<span class="hint cam-mode"></span><span class="spacer"></span>'
    + '<button class="icon-btn cam-export" title="Export the CAM lines as .txt"><i data-lucide="download"></i></button></div>'
    + '<div class="cam-body"><div class="cam-tables scroll"></div><pre class="cam-log scroll"></pre></div>';
  const $ = (s) => root.querySelector(s);
  const filter = $('.cam-filter');
  const filterId = () => (filter.value === '' ? null : Number(filter.value));
  let builtKey = null;
  let builtAt = 0;
  let later = null;
  filter.onchange = () => sync();
  $('.cam-export').onclick = () => onExport(filterId());

  const clockOf = (t) => {
    const wall0 = getWall0();
    if (t === null) return '—';
    if (wall0 === null) return `${t.toFixed(2)} s`;
    const d = new Date(wall0 + Math.round(t * 1000));
    const p = (n, w = 2) => String(n).padStart(w, '0');
    return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`; // as in the lines
  };

  function sync() {
    if (root.hidden) return;
    const sim = getSim();
    const sc = sim.scenario;
    // vehicle filter: keep the choice while the vehicle exists
    const ids = sim.vehicles.map((v) => v.id);
    if (filter.options.length !== ids.length + 1 || ids.some((id, i) => filter.options[i + 1].value !== String(id))) {
      const keep = filter.value;
      filter.replaceChildren(el('option', null, 'All'), ...ids.map((id) => el('option', null, `V${id}`)));
      filter.options[0].value = '';
      ids.forEach((id, i) => { filter.options[i + 1].value = String(id); });
      filter.value = ids.map(String).includes(keep) ? keep : '';
    }
    $('.cam-mode').textContent = sc.camMode === 'fixed' ? `Fixed rate ${sc.camRate} Hz (model of an implementation)`
      : `EN 302 637-2, 6.1.3 · T_CheckCamGen ${sc.camCheck} s`;
    const key = `${sim.time}|${filter.value}|${sim.cam.tx.n}|${sim.cam.rx.n}|${getWall0()}`;
    if (key === builtKey) return;
    const wait = builtAt + EVERY - performance.now();
    if (wait > 0) { if (!later) later = setTimeout(() => { later = null; sync(); }, wait); return; }
    builtKey = key;
    builtAt = performance.now();

    const id = filterId();
    const tables = $('.cam-tables');
    const senders = camSenders(sim).filter((s) => id === null || s.id === id);
    const pairs = camPairs(sim, { id });
    tables.replaceChildren(
      el('h3', null, 'Sent'),
      senders.length ? table(['Vehicle', 'CAMs', 'Rate (Hz)', 'Last at', 'Last trigger'],
        senders.map((s) => [`V${s.id}`, String(s.sent), s.rate === null ? '—' : s.rate.toFixed(1), clockOf(s.last), s.why]))
        : el('p', 'hint', sim.started ? 'No CAM sent (vehicles without V2X do not send).' : 'Run the simulation to see CAMs.'),
      el('h3', null, 'Received (receiver ← sender)'),
      pairs.length ? table(['Receiver', 'From', 'Received', 'Lost', 'Rate (Hz)', 'Last at', 'Status'],
        pairs.map((p) => [`V${p.to}`, `V${p.from}`, String(p.received), String(p.lost), p.rate === null ? '—' : p.rate.toFixed(1), clockOf(p.last), p.status]))
        : el('p', 'hint', 'Nothing received yet.'),
    );
    const log = $('.cam-log');
    const atEnd = log.scrollTop + log.clientHeight >= log.scrollHeight - 4;
    log.textContent = camLines(sim, { id, wall0: getWall0(), limit: LINES }).join('\n');
    if (atEnd) log.scrollTop = log.scrollHeight;
  }

  return { sync };
}
