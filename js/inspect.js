// What the vehicle card shows when a vehicle is clicked in the viewport (no DOM).
// Read-only: values are changed in Properties.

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
      ['Warned at', sec(v.warnedAt)],
      ['Brakes at', v.brakeStart === undefined ? '—' : `${sec(v.brakeStart)} · ${CAUSE[v.brakeCause] ?? ''}`],
      ['Crashed at', sec(v.crashedAt)],
      ['V2X', v.equipped ? `equipped · ${v.denmTable?.size ?? 0} DENM received` : 'not equipped'],
    ],
  };
}
