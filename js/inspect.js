// What the vehicle card shows when a vehicle is clicked in the viewport (no DOM).
// Read-only: values are changed in Properties.
import { camPairs, camSenders } from './camlog.js';

const CAUSE = { event: 'brake event', lights: 'brake lights', EEBL: 'EEBL warning' };
const sec = (t) => (t === undefined || t === null ? '—' : `${t.toFixed(2)} s`);

export function vehicleFacts(sim, id) {
  const v = sim.vehicles.find((o) => o.id === id);
  if (!v) return null;
  const state = !sim.started ? 'Setup'
    : v.crashed ? 'Crashed'
    : v.speed <= 0 ? 'Stopped'
    : v.braking ? `Braking · ${CAUSE[v.brakeCause] ?? ''}`
    : 'Driving';
  return {
    title: `V${v.id}`,
    state,
    tone: v.crashed ? 'danger' : 'normal',
    rows: [
      ['Position', `${v.x.toFixed(1)} m`],
      ['Speed', `${v.speed.toFixed(1)} m/s`],
      ['Size', `${v.length.toFixed(1)} × ${v.width.toFixed(1)} m`],
      ['Warned at', sec(v.warnedAt)],
      ['Brakes at', v.brakeStart === undefined ? '—' : `${sec(v.brakeStart)} · ${CAUSE[v.brakeCause] ?? ''}`],
      ['Crashed at', sec(v.crashedAt)],
      ['V2X', v.equipped ? `equipped · ${v.denmTable?.size ?? 0} DENM received${v.ignored ? ` · ${v.ignored} not relevant` : ''}${v.missed ? ` · ${v.missed} missed` : ''}${v.falseAlarm ? ' · false alarm' : ''}` : 'not equipped'],
      ['CAM', camLine(sim, v)],
    ],
  };
}

// CAM in one line: measured sending rate and how many vehicles it currently hears (see the CAM tab).
function camLine(sim, v) {
  if (!v.equipped || !sim.started) return '—';
  if (sim.scenario.cam === false) return 'off';
  const sent = camSenders(sim).find((s) => s.id === v.id);
  const hears = camPairs(sim, { id: v.id }).filter((p) => p.to === v.id && p.status === 'receiving').length;
  const sends = v.sendsCam === false ? 'sends none' : sent?.rate ? `sends ${sent.rate.toFixed(1)} Hz` : 'sends —';
  return `${sends} · hears ${hears}`;
}
