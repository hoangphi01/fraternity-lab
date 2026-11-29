# Lessons learned

Newest first. Each entry: what happened, why, and the rule we keep from it.

## 2026-11-29: a default that hides a feature
- **What:** a vehicle without an explicit target speed took the global default (20 m/s) and started to accelerate, which broke the old constant-speed tests.
- **Rule:** a new per-object parameter defaults to the value that keeps the old behaviour (here: target speed = initial speed).

## 2026-11-29: to scale is not always readable
- **What:** with the whole 500 m road in view, a 3.5 m lane and 4.9 m cars were only a few pixels.
- **Rule:** keep positions along the road to scale, give the lane and vehicles a minimum on-screen size, and say so in the overlay ("widths not to scale").

## 2026-11-29: `input type=number` follows the locale
- **What:** the time step showed `0,05` on a system with a comma decimal separator.
- **Rule:** our own number field formats with a dot and accepts both `.` and `,` when typing.

## 2026-11-29: do not rebuild the DOM every frame
- **What:** rebuilding the Properties panel on every animation frame would break dragging a field and waste work.
- **Rule:** editors rebuild only when their structure changes; canvases redraw every frame.

## 2026-11-29: keyboard shortcuts and focus
- **What:** after editing a number field, Space did not start the run, because all keys were ignored while a field had focus.
- **Rule:** ignore global shortcuts only while the user is typing (`input`, `select`); widgets stop the keys they use themselves.

## 2026-11-29: look at the page, not only at the tests
- **What:** unit tests passed, but the first layout was hard to read.
- **Rule:** after UI changes, take screenshots in a real engine (for example Playwright with WebKit) in light, dark and phone width, and look at them.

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
