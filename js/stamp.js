// Stamp of a result: tool version, scenario id and time step, so that anyone can tell what was run.
import { TOOL_VERSION } from './version.js';
import { localTimestamp } from './log.js';

// JSON with sorted keys, so the same scenario always gives the same text.
function canonical(v) {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
  return JSON.stringify(v);
}

// Short id of a scenario (FNV-1a, 32 bit): an identity check, not a security hash.
export function scenarioId(scenario) {
  let h = 0x811c9dc5;
  for (const ch of canonical(scenario)) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

export function stampLine(scenario, date = new Date()) {
  const seed = scenario.loss > 0 || scenario.jitter > 0 ? ` · seed ${scenario.seed}` : ''; // random channel effects in use
  return `V2X Lab ${TOOL_VERSION} · scenario ${scenarioId(scenario)} · dt ${scenario.timeStep} s${seed} · ${localTimestamp(date).replace(/\.\d{3}/, '')}`;
}

// Prefix a text export with the stamp as comment lines.
export function withStamp(text, scenario) {
  return `# ${stampLine(scenario)}\n${text}`;
}
