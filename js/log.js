// Event log with wall-clock (browser local time) and simulation timestamps, exported as plain text.

const pad = (n, w = 2) => String(n).padStart(w, '0');

// Local time of the browser with its UTC offset, e.g. "2026-11-29 13:29:25.938 +01:00".
export function localTimestamp(d) {
  const off = -d.getTimezoneOffset(); // minutes east of UTC
  const sign = off >= 0 ? '+' : '-';
  const a = Math.abs(off);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} `
    + `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)} `
    + `${sign}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
}

// Local time for file names, e.g. "2026-11-29_13-29-25".
export function fileStamp(d = new Date()) {
  return localTimestamp(d).slice(0, 19).replace(' ', '_').replace(/:/g, '-');
}

// A log that drops everything (headless runs: sweeps, planned traces).
export const SILENT_LOG = { add() {} };

export class EventLog {
  constructor() {
    this.entries = [];
    this.recording = true;
    this.listeners = [];
  }

  add(simTime, source, message) {
    if (!this.recording) return;
    const entry = { wall: new Date(), simTime, source, message };
    this.entries.push(entry);
    for (const fn of this.listeners) fn(entry);
  }

  clear() {
    this.entries = [];
    for (const fn of this.listeners) fn(null);
  }

  onChange(fn) {
    this.listeners.push(fn);
  }

  static format(e) {
    return `${localTimestamp(e.wall)}  t=${e.simTime.toFixed(3)}s  [${e.source}] ${e.message}`;
  }

  toText() {
    return this.entries.map(EventLog.format).join('\n') + '\n';
  }
}
