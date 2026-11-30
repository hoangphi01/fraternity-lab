// Scenario files (.json) and share links (#s=...). Everything read from outside is validated:
// unknown keys are dropped, numbers are clamped and rounded to the ranges in PARAMS.
import { PARAMS, VEHICLE_DEFAULTS, DRIVER_DEFAULTS, SCENARIO_DEFAULTS, MAX_PROFILE_POINTS, defaultScenario } from './sim.js';
import { normalize } from './numbers.js';
import { TOOL_VERSION } from './version.js';

export const MAX_VEHICLES = 50;
const FORMAT = 'v2x-lab-scenario';
const VERSION = 1;

const num = (v, fallback) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const range = (p, scenario) => ({ min: p.min, max: typeof p.max === 'string' ? scenario[p.max] : p.max, step: p.step });

const MAX_DESCRIPTION = 2000; // characters

export function serializeScenario(scenario) {
  return JSON.stringify({ format: FORMAT, version: VERSION, tool: TOOL_VERSION, scenario }, null, 2) + '\n';
}

export function parseScenario(text) {
  let obj;
  try { obj = JSON.parse(text); } catch (e) { throw new Error('The file is not valid JSON.'); }
  return validate(obj && obj.format === FORMAT ? obj.scenario : obj);
}

function validate(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('This is not a scenario.');
  const d = defaultScenario();
  const out = {};
  for (const p of PARAMS.filter((q) => q.target === 'scenario')) {
    if (p.type === 'choice') out[p.key] = p.options.some(([k]) => k === raw[p.key]) ? raw[p.key] : SCENARIO_DEFAULTS[p.key];
    else if (p.type === 'toggle') out[p.key] = typeof raw[p.key] === 'boolean' ? raw[p.key] : SCENARIO_DEFAULTS[p.key];
    else out[p.key] = normalize(num(raw[p.key], d[p.key]), range(p, out));
  }

  const list = Array.isArray(raw.vehicles) ? raw.vehicles : [];
  if (list.length === 0) throw new Error('A scenario needs at least one vehicle.');
  if (list.length > MAX_VEHICLES) throw new Error(`A scenario can have at most ${MAX_VEHICLES} vehicles.`);

  const used = new Set();
  out.vehicles = list.map((rv) => {
    const r = rv && typeof rv === 'object' ? rv : {};
    let id = Number.isInteger(r.id) && r.id > 0 && !used.has(r.id) ? r.id : Math.max(0, ...used) + 1;
    used.add(id);
    const speed = num(r.speed, VEHICLE_DEFAULTS.speed);
    const v = { id, x: 0, speed, targetSpeed: num(r.targetSpeed, speed), accel: num(r.accel, VEHICLE_DEFAULTS.accel) };
    v.x = num(r.x, 0);
    for (const p of PARAMS.filter((q) => q.target === 'vehicle' && q.type !== 'points')) {
      if (p.type === 'toggle') v[p.key] = typeof r[p.key] === 'boolean' ? r[p.key] : DRIVER_DEFAULTS[p.key];
      else if (p.type === 'choice') v[p.key] = p.options.some(([k]) => k === r[p.key]) ? r[p.key] : DRIVER_DEFAULTS[p.key];
      else v[p.key] = normalize(v[p.key] ?? num(r[p.key], DRIVER_DEFAULTS[p.key] ?? VEHICLE_DEFAULTS[p.key]), range(p, out));
    }
    const profile = validProfile(r.profile, out);
    if (profile.length) v.profile = profile;
    return v;
  });
  // optional plain-text description (shown when the scenario is opened)
  if (typeof raw.description === 'string' && raw.description.trim()) out.description = raw.description.slice(0, MAX_DESCRIPTION);
  return out;
}

// Speed profile points: valid numbers only, clamped and rounded, sorted by position, at most 10.
function validProfile(raw, scenario) {
  if (!Array.isArray(raw)) return [];
  const spec = PARAMS.find((q) => q.key === 'profile');
  const [fs, fv] = spec.fields;
  return raw
    .filter((p) => p && typeof p === 'object' && typeof p.s === 'number' && typeof p.v === 'number' && Number.isFinite(p.s) && Number.isFinite(p.v))
    .slice(0, MAX_PROFILE_POINTS)
    .map((p) => ({ s: normalize(p.s, range(fs, scenario)), v: normalize(p.v, range(fv, scenario)) }))
    .sort((a, b) => a.s - b.s);
}

// --- share links: the scenario as URL-safe base64 in the hash (never sent to a server) ---

function toBase64Url(text) {
  let bin = '';
  for (const b of new TextEncoder().encode(text)) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(s) {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4);
  return new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
}

export function encodeHash(scenario) {
  return '#s=' + toBase64Url(JSON.stringify({ format: FORMAT, version: VERSION, tool: TOOL_VERSION, scenario }));
}

// { scenario, tool } (tool: version that made the link, null for old links); null when the link has
// no scenario; throws when it has a broken one.
export function decodeHash(hash) {
  if (!hash || !hash.startsWith('#s=')) return null;
  try {
    const text = fromBase64Url(hash.slice(3));
    const obj = JSON.parse(text);
    return { scenario: parseScenario(text), tool: obj && obj.format === FORMAT && typeof obj.tool === 'string' ? obj.tool : null };
  } catch (e) {
    throw new Error('The link does not contain a valid scenario.');
  }
}
