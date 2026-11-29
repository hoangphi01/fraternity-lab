# Lessons learned

Newest first. Each entry: what happened, why, and the rule we keep from it.

## 2026-11-29: ES modules need HTTP
- **What:** opening `index.html` directly from disk does not load `js/main.js`.
- **Why:** browsers block ES module imports from `file://` URLs.
- **Rule:** always serve the folder (`python3 -m http.server`). GitHub Pages serves over HTTPS, so it works there.

## 2026-11-29: keep the core free of the DOM
- **What:** the simulation core is tested with plain Node.js, without a browser.
- **Why:** `js/sim.js` uses no `document`, `window` or canvas.
- **Rule:** simulation logic never touches the DOM; drawing never changes the simulation.

## 2026-11-29: labels on the canvas collide
- **What:** vehicle labels and distance labels overlapped below the road.
- **Rule:** reserve a separate vertical band for each kind of label; check the canvas at small widths.

## 2026-11-29: pin and check external versions
- **What:** icons are loaded from a CDN.
- **Rule:** pin the exact version and check that every icon name exists in that version before using it.

## 2026-11-29: the standard and an implementation can differ
- **What:** ETSI EN 302 637-2 generates CAMs dynamically (100 ms to 1 s, triggered by changes of heading, position or speed), but a real implementation may simply send at a fixed rate. CAMs are sent with GeoNetworking single-hop broadcast, so they are never forwarded; forwarding applies to GeoBroadcast (for example DENM).
- **Rule:** when visualizing, say whether a behaviour is "as in the standard" or "as in implementation X", and cite which.
