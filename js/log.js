// Event log with wall-clock and simulation timestamps, exported as plain text.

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
    return `${e.wall.toISOString()}  t=${e.simTime.toFixed(3)}s  [${e.source}] ${e.message}`;
  }

  toText() {
    return this.entries.map(EventLog.format).join('\n') + '\n';
  }
}
