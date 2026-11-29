// Draws the simulation state on a canvas. Reads state, never changes it.

const MARGIN = 40; // px left and right of the road

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    width = rect.width;
    height = rect.height;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function scale(sim) {
    return (width - 2 * MARGIN) / sim.scenario.roadLength; // px per m
  }

  function color(name) {
    return getComputedStyle(canvas).getPropertyValue(name).trim();
  }

  function draw(sim, selectedId) {
    const s = scale(sim);
    const roadY = height / 2;
    const laneH = Math.max(24, 3.5 * s); // one lane, 3.5 m wide (at least 24 px)

    ctx.clearRect(0, 0, width, height);

    // road
    ctx.fillStyle = color('--road');
    ctx.fillRect(MARGIN, roadY - laneH / 2, width - 2 * MARGIN, laneH);

    // distance ticks every 50 m
    ctx.fillStyle = color('--muted');
    ctx.font = '11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (let m = 0; m <= sim.scenario.roadLength; m += 50) {
      const x = MARGIN + m * s;
      ctx.fillRect(x, roadY + laneH / 2 + 22, 1, 6);
      ctx.fillText(`${m} m`, x, roadY + laneH / 2 + 42);
    }

    // communication range of the selected vehicle
    const sel = sim.vehicles.find((v) => v.id === selectedId);
    if (sel) {
      ctx.fillStyle = color('--range');
      const x0 = MARGIN + Math.max(0, sel.x - sim.scenario.range) * s;
      const x1 = MARGIN + Math.min(sim.scenario.roadLength, sel.x + sim.scenario.range) * s;
      ctx.fillRect(x0, roadY - laneH / 2 - 14, x1 - x0, laneH + 28);
    }

    // links between vehicles in range (arcs above the road)
    const byId = new Map(sim.vehicles.map((v) => [v.id, v]));
    ctx.strokeStyle = color('--link');
    ctx.lineWidth = 1.5;
    for (const l of sim.links) {
      const [a, b] = l.split('-').map(Number);
      const xa = MARGIN + byId.get(a).x * s;
      const xb = MARGIN + byId.get(b).x * s;
      ctx.beginPath();
      ctx.moveTo(xa, roadY - laneH / 2 - 16);
      ctx.quadraticCurveTo((xa + xb) / 2, roadY - laneH / 2 - 16 - Math.min(80, Math.abs(xb - xa) / 3), xb, roadY - laneH / 2 - 16);
      ctx.stroke();
    }

    // vehicles (x = front bumper position)
    for (const v of sim.vehicles) {
      const w = Math.max(10, v.length * s);
      const h = Math.min(laneH - 6, Math.max(8, v.width * s));
      const x = MARGIN + v.x * s - w;
      const y = roadY - h / 2;
      ctx.fillStyle = v.id === selectedId ? color('--accent') : color('--vehicle');
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 3);
      ctx.fill();
      ctx.fillStyle = color('--text');
      ctx.fillText(`V${v.id}`, x + w / 2, y + h + 14);
    }
  }

  // Vehicle id under a click, or null.
  function hit(sim, px, py) {
    const s = scale(sim);
    const roadY = height / 2;
    for (const v of sim.vehicles) {
      const w = Math.max(10, v.length * s);
      const x = MARGIN + v.x * s - w;
      if (px >= x - 4 && px <= x + w + 4 && Math.abs(py - roadY) <= 24) return v.id;
    }
    return null;
  }

  return { resize, draw, hit };
}
