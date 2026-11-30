// Draws the simulation state in the viewport. Reads state, never changes it.
import { toScreen, toWorld, gridStep } from './camera.js';
import { LANE_WIDTH } from './sim.js';

// Minimum on-screen sizes: when zoomed out, the lane and vehicles are drawn wider than to scale
// so they stay visible (schematic view); positions along the road stay to scale.
const MIN_LANE_PX = 28;
const MIN_VEHICLE_LEN_PX = 16;
const MIN_VEHICLE_WID_PX = 10;

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let w = 0;
  let h = 0;

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    const r = canvas.getBoundingClientRect();
    w = r.width;
    h = r.height;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  const css = (name) => getComputedStyle(canvas).getPropertyValue(name).trim();
  const S = (view, x, y) => toScreen(view, w, h, x, y);

  function drawGrid(view, c) {
    const minor = gridStep(view.ppm);
    const major = minor * 5;
    const [x0, y1] = toWorld(view, w, h, 0, 0);
    const [x1, y0] = toWorld(view, w, h, w, h);
    for (const [step, color] of [[minor, c.gridMinor], [major, c.gridMajor]]) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = Math.ceil(x0 / step) * step; x <= x1; x += step) {
        const sx = Math.round(S(view, x, 0)[0]) + 0.5;
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx, h);
      }
      for (let y = Math.ceil(y0 / step) * step; y <= y1; y += step) {
        const sy = Math.round(S(view, 0, y)[1]) + 0.5;
        ctx.moveTo(0, sy);
        ctx.lineTo(w, sy);
      }
      ctx.stroke();
    }
    // distance labels on major lines, along the bottom edge
    ctx.fillStyle = c.muted;
    ctx.font = '10px system-ui, sans-serif';
    ctx.textAlign = 'left';
    for (let x = Math.ceil(x0 / major) * major; x <= x1; x += major) {
      ctx.fillText(`${x} m`, S(view, x, 0)[0] + 3, h - 6);
    }
  }

  // Lanes on screen: each lane at least MIN_LANE_PX high; lane 1 at the top. `lanes` is set from the
  // scenario by every public function before it draws or hit-tests.
  let lanes = 1;
  const use = (sim) => { lanes = sim.scenario.lanes ?? 1; };
  const lanePx = (view) => Math.max(LANE_WIDTH * view.ppm, MIN_LANE_PX);
  const roadHalf = (view) => (lanes * lanePx(view)) / 2;
  // screen offset of the centre of a lane from the road centre
  const laneOffset = (view, lane) => (Math.min(lane ?? 1, lanes) - (lanes + 1) / 2) * lanePx(view);

  function drawRoad(view, sim, c) {
    const L = sim.scenario.roadLength;
    const [ax, cy] = S(view, 0, 0);
    const [bx] = S(view, L, 0);
    const ay = cy - roadHalf(view);
    const by = cy + roadHalf(view);
    ctx.fillStyle = c.road;
    ctx.fillRect(ax, ay, bx - ax, Math.max(2, by - ay));
    ctx.strokeStyle = c.roadLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(ax, Math.round(ay) + 0.5);
    ctx.lineTo(bx, Math.round(ay) + 0.5);
    ctx.moveTo(ax, Math.round(by) - 0.5);
    ctx.lineTo(bx, Math.round(by) - 0.5);
    ctx.stroke();
    // dashed lines between lanes
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    for (let k = 1; k < lanes; k++) {
      const y = Math.round(ay + k * lanePx(view)) + 0.5;
      ctx.moveTo(ax, y);
      ctx.lineTo(bx, y);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // DENM traffic around the current time: a wave when a vehicle transmits, a dot travelling to each receiver,
  // a ring when it arrives, a cross when it is lost. Positions at time t come from the recorded history.
  const WAVE = 0.4;    // s
  const MIN_FLY = 0.3; // s, so that a message with no latency is still visible
  const RING = 0.4;    // s
  const LOST = 0.6;    // s
  function drawMessages(sim, view, c) {
    const now = sim.time;
    const H = sim.history;
    const dt = sim.scenario.timeStep;
    const xAt = (id, t) => {
      const a = H.x[id];
      return a ? a[Math.min(a.length - 1, Math.max(0, Math.round(t / dt)))] : null;
    };
    const [, cy] = S(view, 0, 0);
    const top = cy - roadHalf(view) - 4;
    for (const m of sim.messages) {
      if (m.t > now + 1e-9) continue;
      const age = now - m.t;
      if (m.kind === 'tx') {
        if (age >= WAVE) continue;
        const xs = xAt(m.from, m.t);
        if (xs === null) continue;
        const [sx] = S(view, xs, 0);
        ctx.globalAlpha = 1 - age / WAVE;
        ctx.strokeStyle = c.link;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(sx, cy, Math.max(4, (age / WAVE) * sim.scenario.range * view.ppm), 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
        continue;
      }
      const fly = Math.max(m.arrives - m.t, MIN_FLY);
      const xs = xAt(m.from, m.t);
      const xr = xAt(m.to, Math.min(now, m.arrives));
      if (xs === null || xr === null) continue;
      const [ax] = S(view, xs, 0);
      const [bx] = S(view, xr, 0);
      const peak = top - Math.min(80, Math.abs(bx - ax) / 4 + 12);
      const point = (p) => [(1 - p) * (1 - p) * ax + 2 * (1 - p) * p * ((ax + bx) / 2) + p * p * bx, (1 - p) * (1 - p) * top + 2 * (1 - p) * p * peak + p * p * top];
      if (m.lost) {
        if (age >= LOST) continue;
        const [px, py] = point(0.5);
        ctx.globalAlpha = 1 - age / LOST;
        ctx.strokeStyle = c.danger;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(px - 5, py - 5); ctx.lineTo(px + 5, py + 5); ctx.moveTo(px + 5, py - 5); ctx.lineTo(px - 5, py + 5); ctx.stroke();
        ctx.globalAlpha = 1;
        continue;
      }
      if (age < fly) {
        const p = age / fly;
        ctx.strokeStyle = c.accent;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 3]);
        ctx.beginPath(); ctx.moveTo(ax, top); ctx.quadraticCurveTo((ax + bx) / 2, peak, bx, top); ctx.stroke();
        ctx.setLineDash([]);
        const [px, py] = point(p);
        ctx.fillStyle = c.accent;
        ctx.strokeStyle = c.bg;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(px, py, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      } else if (now - (m.t + fly) < RING) {
        const k = (now - (m.t + fly)) / RING;
        ctx.globalAlpha = 1 - k;
        ctx.strokeStyle = c.link;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(bx, cy, 8 + 10 * k, 0, Math.PI * 2); ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }
  }

  // CAM traffic around the current time, lighter than DENM (CAMs are frequent): a thin ring when a vehicle
  // sends, a short blink above a vehicle that receives one, a small cross when a copy is lost. For the
  // selected vehicle, a line to each vehicle that receives its CAM.
  const CAM_WAVE = 0.3;  // s
  const CAM_BLINK = 0.15; // s
  const CAM_LOST = 0.4;  // s
  function drawCams(sim, view, c, selectedId) {
    const { tx, rx } = sim.cam;
    const now = sim.time;
    const sc = sim.scenario;
    const H = sim.history;
    const xAt = (id, t) => {
      const a = H.x[id];
      return a ? a[Math.min(a.length - 1, Math.max(0, Math.round(t / sc.timeStep)))] : null;
    };
    const [, cy] = S(view, 0, 0);
    const top = cy - roadHalf(view) - 4;
    // first index whose value is >= v in a sorted column
    const lower = (col, n, v) => { let a = 0; let b = n; while (a < b) { const m = (a + b) >> 1; if (col[m] < v) a = m + 1; else b = m; } return a; };
    ctx.strokeStyle = c.cam;
    ctx.fillStyle = c.cam;
    ctx.lineWidth = 1;
    // sends
    for (let i = lower(tx.c.t, tx.n, now - CAM_WAVE); i < tx.n && tx.c.t[i] <= now + 1e-9; i++) {
      const age = now - tx.c.t[i];
      const xs = xAt(tx.c.from[i], tx.c.t[i]);
      if (xs === null) continue;
      ctx.globalAlpha = (tx.c.from[i] === selectedId ? 0.8 : 0.4) * (1 - age / CAM_WAVE);
      ctx.beginPath();
      ctx.arc(S(view, xs, 0)[0], cy, Math.max(3, (age / CAM_WAVE) * sc.range * view.ppm), 0, Math.PI * 2);
      ctx.stroke();
    }
    // copies: arrivals within the blink, losses within their cross time (copies are stored in sending order)
    const span = sc.latency + sc.jitter + Math.max(CAM_BLINK, CAM_LOST);
    for (let j = lower(rx.c.tx, rx.n, lower(tx.c.t, tx.n, now - span)); j < rx.n; j++) {
      const i = rx.c.tx[j];
      if (tx.c.t[i] > now + 1e-9) break;
      const lost = rx.c.lost[j] === 1;
      const age = now - (lost ? tx.c.t[i] : rx.c.arrives[j]);
      if (age < -1e-9 || age >= (lost ? CAM_LOST : CAM_BLINK)) continue;
      const to = rx.c.to[j];
      const xr = xAt(to, Math.min(now, rx.c.arrives[j]));
      if (xr === null) continue;
      const [bx] = S(view, xr, 0);
      const k = Math.max(0, age) / (lost ? CAM_LOST : CAM_BLINK);
      if (tx.c.from[i] === selectedId) {
        const [ax] = S(view, xAt(tx.c.from[i], tx.c.t[i]), 0);
        ctx.globalAlpha = 0.6 * (1 - k);
        ctx.strokeStyle = lost ? c.danger : c.cam;
        ctx.beginPath(); ctx.moveTo(ax, top); ctx.lineTo(bx, top); ctx.stroke();
      }
      ctx.globalAlpha = 1 - k;
      if (lost) {
        ctx.strokeStyle = c.danger;
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(bx - 3, top - 9); ctx.lineTo(bx + 3, top - 3); ctx.moveTo(bx + 3, top - 9); ctx.lineTo(bx - 3, top - 3); ctx.stroke();
        ctx.lineWidth = 1;
      } else {
        ctx.beginPath(); ctx.arc(bx, top - 6, 3, 0, Math.PI * 2); ctx.fill();
      }
      ctx.strokeStyle = c.cam;
    }
    ctx.globalAlpha = 1;
  }

  // Handle at the end of the road (drag to change the road length in setup).
  function roadEnd(view, sim) {
    const [x, cy] = S(view, sim.scenario.roadLength, 0);
    return { x, y0: cy - roadHalf(view) - 6, y1: cy + roadHalf(view) + 6 };
  }

  // Vehicle rectangle in screen space; very small vehicles get a minimum size.
  // The front bumper stays at its true position; the body extends backwards.
  function vehicleRect(view, v) {
    const [x1, c0] = S(view, v.x, 0);
    const cy = c0 + laneOffset(view, v.lane);
    const len = Math.max(v.length * view.ppm, MIN_VEHICLE_LEN_PX);
    const wid = Math.max(v.width * view.ppm, MIN_VEHICLE_WID_PX);
    return { x0: x1 - len, y0: cy - wid / 2, x1, y1: cy + wid / 2 };
  }

  function draw(sim, view, { selectedId, overlays, hoverId }) {
    use(sim);
    const c = {
      bg: css('--viewport'), gridMinor: css('--grid-minor'), gridMajor: css('--grid-major'),
      road: css('--road'), roadLine: css('--road-line'), vehicle: css('--vehicle'), nose: css('--vehicle-nose'),
      select: css('--select'), link: css('--link'), range: css('--range'), rangeEdge: css('--range-edge'),
      text: css('--text'), muted: css('--muted'), danger: css('--danger'), accent: css('--accent'), cam: css('--cam'),
    };
    ctx.fillStyle = c.bg;
    ctx.fillRect(0, 0, w, h);
    if (overlays.grid) drawGrid(view, c);
    drawRoad(view, sim, c);

    const sel = sim.vehicles.find((v) => v.id === selectedId);
    if (sel && overlays.range) {
      const D = sim.scenario.range;
      const [ax, cy] = S(view, sel.x - sel.length / 2 - D, 0);
      const [bx] = S(view, sel.x - sel.length / 2 + D, 0);
      const ay = cy - roadHalf(view) - 14;
      const by = cy + roadHalf(view) + 14;
      ctx.fillStyle = c.range;
      ctx.fillRect(ax, ay, bx - ax, by - ay);
      ctx.strokeStyle = c.rangeEdge;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(ax + 0.5, ay + 0.5, bx - ax - 1, by - ay - 1);
      ctx.setLineDash([]);
    }

    if (overlays.links) {
      const byId = new Map(sim.vehicles.map((v) => [v.id, v]));
      ctx.strokeStyle = c.link;
      ctx.lineWidth = 1;
      ctx.globalAlpha = 0.4; // background information: who is in range; messages are drawn stronger
      for (const l of sim.links) {
        const [a, b] = l.split('-').map((n) => byId.get(Number(n)));
        const ra = vehicleRect(view, a);
        const rb = vehicleRect(view, b);
        const xa = (ra.x0 + ra.x1) / 2;
        const xb = (rb.x0 + rb.x1) / 2;
        const y = Math.min(ra.y0, rb.y0) - 4;
        ctx.beginPath();
        ctx.moveTo(xa, y);
        ctx.quadraticCurveTo((xa + xb) / 2, y - Math.min(90, Math.abs(xb - xa) / 3 + 8), xb, y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    ctx.font = '11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (const v of sim.vehicles) {
      const r = vehicleRect(view, v);
      const isSel = v.id === selectedId;
      ctx.fillStyle = v.crashed ? c.danger : c.vehicle;
      ctx.beginPath();
      ctx.roundRect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0, Math.min(4, (r.y1 - r.y0) / 3));
      ctx.fill();
      // front of the vehicle (driving direction +x)
      const nose = Math.min((r.x1 - r.x0) * 0.25, 10);
      ctx.fillStyle = c.nose;
      ctx.fillRect(r.x1 - nose, r.y0 + 1, Math.max(1, nose - 1), r.y1 - r.y0 - 2);
      // brake light at the rear while braking; a warning mark above a warned vehicle
      if (v.braking && !v.crashed && v.speed > 0) {
        ctx.fillStyle = c.danger;
        ctx.fillRect(r.x0 - 1, r.y0, 3, r.y1 - r.y0);
      }
      if (v.eeblAt !== undefined && v.eeblAt <= sim.time + 1e-9 && !v.crashed) { // an EEBL warning has arrived
        const mx = (r.x0 + r.x1) / 2;
        ctx.fillStyle = c.select;
        ctx.beginPath(); ctx.moveTo(mx, r.y0 - 14); ctx.lineTo(mx + 6, r.y0 - 4); ctx.lineTo(mx - 6, r.y0 - 4); ctx.closePath(); ctx.fill();
        ctx.fillStyle = c.bg;
        ctx.font = 'bold 8px system-ui, sans-serif';
        ctx.fillText('!', mx, r.y0 - 5.5);
        ctx.font = '11px system-ui, sans-serif';
      }
      if (isSel || v.id === hoverId) {
        ctx.strokeStyle = isSel ? c.select : c.muted;
        ctx.lineWidth = isSel ? 2 : 1;
        ctx.beginPath();
        ctx.roundRect(r.x0 - 2, r.y0 - 2, r.x1 - r.x0 + 4, r.y1 - r.y0 + 4, 5);
        ctx.stroke();
      }
    }

    // labels below the vehicles; a label that would overlap the one on its left goes one row lower
    if (overlays.labels) {
      const items = sim.vehicles.map((v) => {
        const r = vehicleRect(view, v);
        const isSel = v.id === selectedId;
        const state = v.crashed ? 'crashed' : `${v.speed.toFixed(1)} m/s${v.braking ? ' · braking' : v.warnedAt !== undefined ? ' · warned' : ''}`;
        const text = isSel || v.crashed ? `V${v.id} · ${state}` : `V${v.id}`;
        const color = v.crashed ? c.danger : isSel ? c.select : c.text;
        const below = roadHalf(view) - laneOffset(view, v.lane) - lanePx(view) / 2; // lane bottom -> road bottom
        return { cx: (r.x0 + r.x1) / 2, y: r.y1 + 14 + below, text, color, w: ctx.measureText(text).width };
      }).sort((a, b) => a.cx - b.cx);
      const rowEnds = []; // right edge of the last label in each row
      for (const it of items) {
        let row = 0;
        while (rowEnds[row] !== undefined && rowEnds[row] > it.cx - it.w / 2 - 4) row++;
        rowEnds[row] = it.cx + it.w / 2;
        ctx.fillStyle = it.color;
        ctx.fillText(it.text, it.cx, it.y + row * 13);
      }
    }

    if (overlays.cam && sim.cam?.tx.n) drawCams(sim, view, c, selectedId);
    if (overlays.messages && sim.messages?.length) drawMessages(sim, view, c);

    // road end handle
    {
      const e = roadEnd(view, sim);
      ctx.fillStyle = c.muted;
      ctx.beginPath();
      ctx.roundRect(e.x - 2, e.y0, 4, e.y1 - e.y0, 2);
      ctx.fill();
    }

    // speed profile points of the selected vehicle: diamonds above the road with their speed
    if (sel?.profile?.length) {
      const [, cy] = S(view, 0, 0);
      const y = cy - roadHalf(view) - 22;
      ctx.textAlign = 'center';
      ctx.font = '10px system-ui, sans-serif';
      for (const p of sel.profile) {
        const [px] = S(view, p.s, 0);
        ctx.strokeStyle = c.select;
        ctx.setLineDash([2, 3]);
        ctx.beginPath(); ctx.moveTo(px, y + 6); ctx.lineTo(px, cy + roadHalf(view)); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = c.select;
        ctx.beginPath(); ctx.moveTo(px, y - 6); ctx.lineTo(px + 6, y); ctx.lineTo(px, y + 6); ctx.lineTo(px - 6, y); ctx.closePath(); ctx.fill();
        ctx.fillText(`${p.v} m/s`, px, y - 10);
      }
    }

    // overlay text, top-left
    ctx.textAlign = 'left';
    ctx.fillStyle = c.muted;
    ctx.font = '11px system-ui, sans-serif';
    const schematic = LANE_WIDTH * view.ppm < MIN_LANE_PX;
    ctx.fillText(`Top view · ${gridStep(view.ppm)} m grid${schematic ? ' · widths not to scale' : ''}`, 10, 18);
    if (sel) ctx.fillText(`V${sel.id}  x = ${sel.x.toFixed(1)} m`, 10, 34);
  }

  function hit(sim, view, sx, sy) {
    use(sim);
    for (const v of [...sim.vehicles].reverse()) {
      const r = vehicleRect(view, v);
      if (sx >= r.x0 - 4 && sx <= r.x1 + 4 && sy >= r.y0 - 6 && sy <= r.y1 + 6) return v.id;
    }
    return null;
  }

  // Index of the profile point of the selected vehicle under (sx, sy), or -1.
  function hitPoint(sim, view, selectedId, sx, sy) {
    use(sim);
    const sel = sim.vehicles.find((v) => v.id === selectedId);
    if (!sel?.profile?.length) return -1;
    const [, cy] = S(view, 0, 0);
    const y = cy - roadHalf(view) - 22;
    return sel.profile.findIndex((p) => Math.abs(S(view, p.s, 0)[0] - sx) <= 7 && Math.abs(sy - y) <= 9);
  }

  function hitRoadEnd(sim, view, sx, sy) {
    use(sim);
    const e = roadEnd(view, sim);
    return Math.abs(sx - e.x) <= 6 && sy >= e.y0 - 4 && sy <= e.y1 + 4;
  }

  // Where a card about a vehicle must not go (canvas pixels): the vehicle, widened up to the band of the
  // speed-profile points and their labels above the road, and down to the vehicle labels below it.
  // null when the vehicle is not visible.
  const PROFILE_BAND = 44; // px above the road: points at 22 px, their labels up to about 43 px
  const LABEL_BAND = 36;   // px below the road: two rows of vehicle labels
  function rectOf(sim, view, id) {
    use(sim);
    const v = sim.vehicles.find((o) => o.id === id);
    if (!v) return null;
    const r = vehicleRect(view, v);
    if (r.x1 < 0 || r.x0 > w || r.y1 < 0 || r.y0 > h) return null;
    const [, cy] = S(view, 0, 0);
    return { x0: r.x0, x1: r.x1, y0: Math.min(r.y0, cy - roadHalf(view) - PROFILE_BAND), y1: Math.max(r.y1, cy + roadHalf(view) + LABEL_BAND) };
  }

  // The lane under the screen height sy (nearest lane when outside the road).
  function laneAt(sim, view, sy) {
    use(sim);
    const [, cy] = S(view, 0, 0);
    return Math.min(lanes, Math.max(1, Math.floor((sy - (cy - roadHalf(view))) / lanePx(view)) + 1));
  }

  return { resize, draw, hit, hitPoint, hitRoadEnd, rectOf, laneAt, size: () => [w, h] };
}
