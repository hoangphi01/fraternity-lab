// Updates without a manual hard refresh. GitHub Pages lets browsers cache each file for 10 minutes, so a plain
// reload can mix old and new files. The updater reads version.json (never cached) every 5 minutes and when the
// tab comes back; when a newer version exists it shows a bar. Updating refetches every listed file past the
// cache, then reloads the page with the current scenario in the link, so the setup is kept.
// When the tab is hidden and the app is in setup (nothing running, no results to lose), it updates by itself.
import { TOOL_VERSION } from './version.js';

const CHECK_EVERY = 5 * 60 * 1000; // ms

export function isNewer(a, b) {
  const pa = String(a).split('.').map(Number);
  const pb = String(b).split('.').map(Number);
  if (pa.length !== 3 || pa.some((n) => !Number.isInteger(n))) return false;
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] > pb[i];
  return false;
}

// getLink(): URL of the page with the current scenario; canAutoUpdate(): true in setup; onAvailable(version, apply)
// The version this page was just updated to (once), or null.
export function justUpdated() {
  try {
    const v = sessionStorage.getItem('v2x-lab-updated');
    sessionStorage.removeItem('v2x-lab-updated');
    return v;
  } catch (e) {
    return null;
  }
}

export function startUpdater({ getLink, canAutoUpdate, onAvailable }) {
  let latest = null;
  let applying = false;
  let ready = false; // no check during the first seconds after a load (a quick reload would only cancel it)

  async function apply() {
    if (applying || !latest) return;
    applying = true;
    try {
      await Promise.all(latest.files.map((f) => fetch(f, { cache: 'reload' })));
    } catch (e) { /* offline: the reload below still gets what it can */ }
    try { sessionStorage.setItem('v2x-lab-updated', latest.version); } catch (e) { /* storage blocked */ }
    history.replaceState(null, '', getLink()); // a hash-only change would not reload the page
    location.reload();
  }

  async function check() {
    if (applying || !ready) return; // the page is about to reload, or was just loaded
    try {
      const res = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) return;
      const v = await res.json();
      if (!isNewer(v.version, TOOL_VERSION)) return;
      const first = !latest;
      latest = v;
      if (first) onAvailable(v.version, apply);
      if (document.hidden && canAutoUpdate()) apply();
    } catch (e) { /* offline or blocked: try again later */ }
  }

  setInterval(check, CHECK_EVERY);
  document.addEventListener('visibilitychange', check);
  window.addEventListener('focus', check);
  setTimeout(() => { ready = true; check(); }, 3000);
  return { check, apply };
}
