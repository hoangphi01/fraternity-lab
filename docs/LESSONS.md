# Lessons learned

Newest first. Each entry: what happened, why, and the rule we keep from it.

## 2026-11-30: a card over the handles it should leave free
- **What:** the vehicle card sat just above the vehicle and covered the speed-profile points (draggable diamonds and their labels) on the band above the road.
- **Why:** the card was placed against the vehicle rectangle only; the bands drawn around the road (profile points above, vehicle labels below) were not part of it. Tested with scenarios without profiles.
- **Rule:** a floating card keeps clear of every band of the road (`rectOf` includes them); check it with a scenario that has speed profiles (a recording).

## 2026-11-30: an error that did not name the file
- **What:** a user picked a .csv next to a scenario .json and got "Not a position log: the first line must be …", without the file name or what to do.
- **Rule:** a file error names the file, says what was found (the first line) and what was expected, and how to open the other kind of file (a scenario is a .json).

## 2026-11-30: a description written from an impression
- **What:** the description of a scenario derived from a recording first said that "the followers did not react"; the recorded speeds show that one follower slowed from 29 to 16 m/s and then drove on.
- **Rule:** every sentence of a description or report about a run is checked against the recorded data (speeds and positions at the times named) before it is written.

## 2026-11-30: a derived value off the field's step
- **What:** a scenario derived from a recorded log had a road of 2081 m; saved and opened again it became 2080 m (the Length field has a 10 m step), so the file did not give back the same scenario.
- **Rule:** values computed by the tool are put on the step of their field (rounded up where shorter would cut the run); a test saves and loads every derived scenario and expects it unchanged.

## 2026-11-29: "the vehicle ahead" computed in two places
- **What:** with two lanes the core was right, but Results showed a min gap of −4.6 m: the metrics module paired vehicles by position only, so a car passing in the next lane looked like an overlap.
- **Why:** the rule "vehicle ahead" lived in the core and again in `metrics.js`; adding lanes changed only the first copy. The example test (`io.test`) caught it.
- **Rule:** when a model concept changes (here: neighbours per lane), grep every place that sorts or pairs vehicles by position; every new example has hand values checked by the test at two time steps.

## 2026-11-29: hover arrows over the text
- **What:** hovering a number field showed "‹ ength 12.0 r ›": the ‹ › arrows covered the first letter of the label and the unit.
- **Why:** the arrows (14 px) float over the field, but the field had only 8 px of padding, so they covered 6 px of text. The style audit checks layout at rest, not hover states.
- **Rule:** a floating hover part sits over padding at least as wide as itself; screenshots of hover states belong to the checks of any widget change.

## 2026-11-29: hand values that were rounded or miscalculated
- **What:** two jerk-test expectations failed while the code was right: a stopping distance typed as 39.24333 instead of 39.243333…, and a note claiming that a 1 m/s vehicle "reaches only 1.41 m/s²" (it reaches 10 × √0.2 = 4.47 m/s² before it stops, so it does trigger).
- **Rule:** write expected values as the formula (`11.64 + 18.2 ** 2 / 12`), not a rounded number; when a hand value and the tool disagree, recompute the hand value step by step and inspect the run (log, messages) before touching the code.

## 2026-11-29: braking that lasts several steps
- **What:** a braking ramp lasts longer than one time step, but braking motion was built in two places (the step where it starts, and every later step from the current speed and deceleration).
- **Rule:** one function (`brakeMotion`) gives the braking motion from the time since the brake start, used by both places; a test checks that the stop point is the same for dt 0.2, 0.05 and 0.01.

## 2026-11-29: a field that stayed locked
- **What:** in 0.13.0, switching CAM Mode to "Fixed rate" left the Fixed rate field disabled until something else rebuilt Properties.
- **Why:** Properties rebuilds only when its structure key changes, and the key listed the fields that enable others by hand (`profile`, `brakeEvent`); the new `enabledBy: 'camMode=fixed'` was not in it.
- **Rule:** the key is derived from the schema: every field named in an `enabledBy` or `disabledBy` of the current tab is part of it. A WebKit check switches a choice and expects the dependent field to change at once.

## 2026-11-29: expected values written from memory of the standard
- **What:** two CAM test expectations were wrong while the code was right: after a speed trigger at 0.1 s the test expected no CAM until 1 s, but clause 6.1.3 keeps T_GenCam = 0.1 s for N_GenCam = 3 more CAMs (0.2, 0.3, 0.4 s); and a test asked for the CAMs of t = 0 before any step had run (they are made by the first step).
- **Why:** the expectations followed a rough idea of the rule ("1 Hz when nothing changes") and of the loop, not the clause text and the step semantics.
- **Rule:** write each expected value from the clause text, quoted next to it in the test; when a test fails, reread the clause before changing code.

## 2026-11-29: a new random draw must not move the old ones
- **What:** CAM loss and jitter need random numbers; drawing them from the EEBL generator would have changed every DENM loss and delay, so old links and examples would give other results.
- **Rule:** each new random effect gets its own seeded generator (derived from the scenario seed); a test checks that the DENM traffic is identical when the CAM rate changes. The same holds inside one effect: the measurement errors of DENMs and of CAMs use two sequences, so changing the CAM rate does not change the error of any DENM.

## 2026-11-29: a test that expected the wrong value
- **What:** the vehicle-card test expected V3 to hold 1 DENM at 3 s; the tool showed 2, and the tool was right.
- **Why:** V2 also brakes hard at 2 s, so it sends its own EEBL DENM (actionId 2/1), which V3 receives too. The expectation was written from the story of the example ("V1 warns the others"), not from the model.
- **Rule:** when a test and the tool disagree, check the model's data (`sim.messages`, the message table) before changing either; write the reason of the expected value next to it.

## 2026-11-29: labels that wrapped in a narrow card
- **What:** in the first vehicle card, "Warned at" broke onto two lines and the values touched the right edge.
- **Why:** a fixed card width with values that may not wrap: the grid shrank the label column instead.
- **Rule:** cards size to their content (`width: max-content` with a min and max); labels and values are `nowrap`; check the card with the longest value in a screenshot.

## 2026-11-29: an event passed as an argument
- **What:** after `draw()` learned an optional export target (`draw({ ctx, w, h })`), the handler `select.onchange = draw` would have passed the change event as that target and drawn into nothing.
- **Why:** DOM handlers call the function with the event; a function used as a handler must not take an optional argument with another meaning.
- **Rule:** wrap handlers (`onchange = () => draw()`) whenever the function has parameters; grep for `= draw` after changing a signature.

## 2026-11-29: a figure sized like the panel
- **What:** the first exported speed figure was as small as the panel on screen (about 360 px), so the stamp line was cut at the right edge, and the axis had no unit (the unit was only in the panel header).
- **Why:** the export copied the on-screen size; the header is HTML and is not part of the canvas.
- **Rule:** figures have a fixed paper size and carry their title with the unit; the stamp shrinks to fit and is checked in the rendered file.

## 2026-11-29: a refresh that showed the old version
- **What:** after a push, a normal refresh could still show the previous version; only Cmd+Shift+R helped.
- **Why:** GitHub Pages sends `cache-control: max-age=600`, so the browser keeps every file for 10 minutes without asking; a reload can even mix old and new modules.
- **Rule:** the updater refetches every file listed in `version.json` with `cache: 'reload'` before reloading; `version.json` itself is fetched with `no-store`.

## 2026-11-29: a variable that lived only inside a try block
- **What:** the update bar never appeared; the page reported "Can't find variable: updated".
- **Why:** `const updated` was declared inside `try { }` and used after it, so the rest of the start-up code (including the updater) did not run.
- **Rule:** declare what later code needs before the block; run the WebKit checks with page errors after every change to `main.js`.

## 2026-11-29: indentation made of spaces
- **What:** in the self-check dialog, wrapped lines started at the left edge while their first line was indented, so the text looked ragged; numbers like `8.52651e-14` and "got 1, tolerance 0" were hard to read.
- **Why:** the dialog showed plain text with `white-space: pre-wrap`, indented by spaces; spaces only indent the first line.
- **Rule:** structure in HTML (a mark column and an indented block), not in spaces; format numbers for people.

## 2026-11-29: a test that never ended
- **What:** a new seek test hung until it was stopped after 2 minutes.
- **Why:** the test stepped `while (sim.time < 6)`, but the run finished at about 5.35 s; after that `step()` does nothing and time stops, so the loop never ended.
- **Rule:** every loop over steps also checks `sim.finished` (and a step limit); run new tests with a time limit (`perl -e 'alarm 60; exec @ARGV' node …`).

## 2026-11-29: a drag that never ended
- **What:** moving the mouse over the splitter (or the header of the floating chart) resized or moved it without any button pressed.
- **Why:** each widget removed its pointermove listener only on pointerup. When the release was not seen (released outside the window, tab switch, pointer capture lost), the listener stayed, and every later move over the element dragged it.
- **Rule:** all drags use `js/ui/drag.js`: it ends on pointerup, pointercancel, lostpointercapture, and on any move with no button pressed. Tested by dropping the capture in the middle of a drag.

## 2026-11-29: labels pushed out of the chart
- **What:** with two speed lines ending at the same value, the end labels were spread upwards above the plot and cut by the panel header.
- **Rule:** after spreading labels, move the whole stack back inside the plot.

## 2026-11-29: real logs are not synthetic logs
- **What:** the import passed every synthetic test, then gave a meaningless model on a real simulator log: speeds jumped by ±2–5 m/s, a short slowdown was taken as an emergency brake, and vehicles started from standstill at different times.
- **Why:** sample intervals vary (0.084–0.118 s), so differences amplify the noise; a threshold on deceleration alone also catches short dips; Unix timestamps near 1.8e9 lose precision in a double.
- **Rule:** try new importers on a real file early (locally, never committed); fit speeds over a window; define an event by its whole shape (here: hard deceleration that ends near a stop); keep timestamps relative; add each real-data failure as a synthetic test.

## 2026-11-29: a filter that let new kinds of parameters through
- **What:** after toggles and choices were added to `PARAMS`, the sweep still listed every parameter that was "not a list", so it offered "V2X equipped" and "Reaction" as numbers to sweep.
- **Rule:** select by what a feature needs (`!p.type`: numbers), not by excluding the kinds known at the time.

## 2026-11-29: a model choice that cancelled the warning it was meant to repeat
- **What:** the first DENM model sent a cancellation when the braking vehicle had stopped. A vehicle that came into range later was never warned, because the repetitions stopped with the cancellation.
- **Why:** "stopped" looked like "event over", but a vehicle standing after emergency braking is still a hazard; repetition exists so that vehicles entering the area later are informed (TS 103 831 v2.3.1, 6.1.2.3). The real end condition of EEBL is in TS 101 539-1, which we do not have.
- **Rule:** do not invent the end of an event that the standard defines elsewhere; leave it out, say so, and keep a test for the case the feature exists for (here: late entry warned by a repetition).

## 2026-11-29: brake lights seen from any distance, but only once
- **What:** the first sensor model let the driver directly behind see the brake lights at the moment braking started, at any distance, and never later; a driver approaching a stopped vehicle never reacted.
- **Rule:** perception is a condition over time (gap ≤ sensor range while the lights are on), checked continuously, not an event at one instant.

## 2026-11-29: a sweep with step 0.25 swept 0.3, 0.5, 0.8
- **What:** sweeping latency from 0 to 2 s in steps of 0.25 s gave values rounded to one decimal.
- **Why:** `decimalsOf` took the position of the first significant digit (0.25 → 1) instead of the decimals written in the step (2).
- **Rule:** count the decimals of the step as written; test helpers with steps like 0.25 and 0.125, not only powers of ten.

## 2026-11-29: a summary that hid the answer
- **What:** the latency sweep printed "collision at 4.35 s" for every value, because the first collision (V2 → V1) does not depend on latency; the number of collisions, which does, was not shown.
- **Rule:** a sweep reports the metric that answers the question (here the number of collisions) next to the first event.

## 2026-11-29: the expected value was wrong, not the model
- **What:** a comparison test expected EEBL to increase the minimum gap with wide spacing; the run gave the same 5.1 m in both modes.
- **Why:** the smallest gap is between V1 and V2, and V2 is directly behind V1, so it reacts at the same time with or without EEBL. EEBL helps the vehicles further back.
- **Rule:** before writing an expected value for a metric over all pairs, decide which pair sets it.

## 2026-11-29: a speed profile that depended on the time step
- **What:** the "Speed profile" example collided at 14.634 s with dt = 0.05 s and at 14.614 s with dt = 0.01 s. Found when the examples got exact expected values checked at two time steps.
- **Why:** motion along a profile is dx/dt = v(x); one speed sample per step is only first-order accurate.
- **Rule:** integrate state-dependent motion with a higher-order method (RK4 here: the same result to 0.1 ms from dt 0.2 to 0.002 s), and check examples at more than one time step.

## 2026-11-29: a demo that needs the internet
- **What:** the icons came from a CDN, so a demo on a weak network could show a broken page.
- **Rule:** serve every file from the repository (`vendor/`, with its license); test once with all external requests blocked.

## 2026-11-29: a fast vehicle passed through the one ahead
- **What:** with a time step of 0.5 s or more, a follower at 70 m/s jumped past a stopped vehicle within one step; the run reported no collision and a minimum gap of 5.1 m. With dt = 1 s a chain example listed the wrong pairs (V4→V1). Found by an independent review that ran the code, not by our tests.
- **Why:** collisions were checked only at the end of a step, after sorting vehicles by their new positions; collision times were the end of the step; reaching the target speed inside a step used the average speed, which is wrong.
- **Rule:** take neighbours from the order at the start of the step, search the first contact on the continuous motion, apply the earliest contact first and repeat (time order), and test that results do not depend on dt (convergence tests with hand-calculated answers).

## 2026-11-29: layouts that break when a panel gets narrow
- **What:** in a narrow Properties panel the number fields wrapped ("20.0" and "m/s" on two lines) and the label disappeared; the status bar text was cut at 1024 px.
- **Why:** the hidden arrows of a number field still took space (`visibility: hidden`); grid columns `1fr` did not shrink below their content; nothing set `nowrap` or an ellipsis; splitters allowed any width down to 120 px.
- **Rule:** follow the "No broken layout" rules in STYLE_RULE; run `tools/style-audit.mjs` after CSS or widget changes. The audit checks the DOM only, so also look at a screenshot of the tightest layout for text drawn on canvases.

## 2026-11-29: a speed profile that fed on itself
- **What:** with a speed profile, a vehicle reached 25 m/s at 126 m although the profile gave about 20.7 m/s there.
- **Why:** the interpolation started from `v.speed`, which is the *current* speed while running; every step moved the starting point, so the speed ran away. The first tests checked only the maximum speed and the stop position, so they passed.
- **Rule:** keep initial values (`speed0`, `x0`) apart from state that changes. Test the value along the way (speed at a given position), not only the end result.

## 2026-11-29: `classList.toggle(name, undefined)` flips the class
- **What:** "Start position" and "Initial speed" were shown disabled.
- **Why:** `a && b` gave `undefined` for parameters without `disabledBy`; `classList.toggle('disabled', undefined)` treats it as "no second argument" and toggles the class on. The first fix coerced the value but the next line still used the raw one.
- **Rule:** pass real booleans to DOM APIs that take a "force" flag; after a fix, re-run the check that found the bug.

## 2026-11-29: sorting a list while it is being edited
- **What (avoided):** sorting the speed profile on every edit would move rows under the user's cursor and make row indices point to other points.
- **Rule:** keep the user's order in the setup; the core sorts its own copy.

## 2026-11-29: framing before layout
- **What:** loading a scenario from a link framed the view while the canvas still had width 0, so the road was drawn at the wrong scale.
- **Rule:** layout-dependent work waits for the first resize (`frameAll` does nothing while the size is 0).

## 2026-11-29: overlapping labels and hidden markers
- **What:** two crashed vehicles at the same place had their labels drawn on top of each other; end labels on the speed chart overlapped; a red collision marker on the timeline was hidden under a grey "finished" marker at the same time.
- **Rule:** labels that can coincide are laid out in rows or spread; markers are drawn in order of importance (collisions last, on top).

## 2026-11-29: wrong numbers in our own tests
- **What:** a camera test expected 2 px/m for a 1048 px canvas, but (1048 − 96) / 500 = 1.904; a sweep test changed `speed` while its comment and expectations were about `targetSpeed`.
- **Rule:** write the arithmetic of an expected value in a comment next to it; make the code under test match the intent written in the test, and when a test fails, first check whether the test itself is right.

## 2026-11-29: test scripts can fail for their own reasons
- **What:** an end-to-end script clicked "the button in the last row", which matched five buttons (the number fields have arrow buttons).
- **Rule:** select elements in tests by a stable, unique attribute (`title`, `id`, role and name).

## 2026-11-29: timestamps for people in several time zones
- **What:** the first log used UTC (`…Z`), which is unclear when reading it next to local events; the export file name was UTC too.
- **Rule:** show the browser's local time with the UTC offset (`2026-11-29 13:29:25.938 +01:00`), in the log and in file names.

## 2026-11-29: commits that cannot be split later
- **What:** three features were changed in the same files before committing, so they could not be split into separate commits without an interactive tool.
- **Rule:** commit each feature when it is done and tested, with a Conventional Commits message.

## 2026-11-29: commit conventions adopted late
- **What:** the first two commits do not follow Conventional Commits; rewriting them would need a force push.
- **Rule:** agree on conventions before the first commit; never rewrite published history.

## 2026-11-29: translating open-source code changes its license
- **What:** porting Vanetza / Vanetza-NAP (LGPLv3) code line by line to JavaScript would make the ported files LGPLv3.
- **Rule:** implement from the ETSI text; use open-source stacks only to compare outputs.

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
- **Rule:** after UI changes, take screenshots in a real engine (for example Playwright with WebKit) in light and dark theme, and look at them.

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
