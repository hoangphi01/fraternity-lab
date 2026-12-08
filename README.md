# V2X Lab

An interactive, step-by-step visualizer for V2X (C-ITS) communication between vehicles, in the spirit of sorting-algorithm visualizers: set the parameters, press Play or Step, and watch what each vehicle does and why.

It runs entirely in the browser (static files, no server, no build step) and is meant for learning and explaining how ETSI C-ITS messages such as CAM and DENM behave.

> **Status:** early prototype. Vehicles drive on a straight road, can be placed by dragging, and a simple range model shows which vehicles can communicate. CAM and DENM are the next milestones (see [docs/PRD.md](docs/PRD.md)).

## Features

A small lab for experiments, in the spirit of a mini MATLAB / Driving Scenario Designer:

- **Scenarios:** examples to load in one click; open and save `.json` files (with an optional plain-text `description`, shown in the log and at the top of Properties → Scenario); **share a link** that contains the whole scenario (nothing is uploaded).
- **Editor:** resizable areas (tools, viewport, outliner, properties, timeline, status bar); light, dark or automatic theme.
- **Viewport:** top view of a straight road with a grid; zoom, pan, frame; drag vehicles, speed-profile points and the end of the road (road length; also Properties → Scenario → Road, or `set(roadLength, 800)`); right-click menus.
- **Measurement error (model):** Gaussian errors (σ along, σ across, σ speed) on what a vehicle reports: the DENM event position and the CAM position and speed. Across the road the error can put the event into another lane: a warning for the own lane is missed, or a vehicle in another lane brakes for nothing (false alarm). Results, Compare and the 1D sweep count missed warnings and false alarms. The values are model parameters, not values of a standard.
- **Lanes (1–4, model):** straight parallel lanes, 3.5 m wide; collisions and brake lights concern the vehicle ahead in the same lane; an EEBL warning whose event lies in another lane is received but not relevant (the driver does not react). Drag a vehicle up or down to change its lane.
- **Vehicles (up to 50):** length and width (default 4.9 × 1.9 m), initial speed, target speed and acceleration, or a **speed profile** (speed v at position s, like waypoints with speeds).
- **Models (labelled as models):** range D for communication links; collision when a vehicle reaches the rear of the one ahead (both stop).
- **Drivers and EEBL (models):** emergency brake events; each driver reacts after a reaction time and brakes to a stop. *Sensor only*: the driver sees the brake lights of the vehicle directly ahead. *Sensor + EEBL*: a hard-braking equipped vehicle also warns every equipped vehicle behind it within range D. Hard braking means a deceleration of at least the threshold "Hard braking from" (default 6 m/s², adjustable; the ETSI trigger condition is not used).
- **Vehicle card:** click a vehicle in the viewport to see its live state next to it: position, speed, when it was warned, when and why it brakes, when it crashed, DENMs received. It follows the vehicle; Esc, × or a click on the road closes it.
- **CAM (ETSI EN 302 637-2 v1.4.1):** every equipped vehicle sends CAMs by the generation rules of clause 6.1.3 (a CAM when heading, position or speed changed by more than 4°, 4 m or 0.5 m/s, between 100 ms and 1 s apart) or at a fixed rate (model of an implementation); single hop to every equipped vehicle within range D. In the viewport (overlay CAM): a ring when a vehicle sends, a blink on each receiver, a cross for a lost copy, lines to the receivers of the selected vehicle. The **CAM tab** shows, per sender, CAMs sent, measured rate and trigger, and per receiver ← sender pair, received, lost, measured rate, last arrival (local clock) and whether CAMs still arrive; plus the message lines (filter by vehicle, export as `.txt`). CAMs do not change how drivers react, and use their own random numbers, so EEBL results stay the same. CAM can be switched off for the scenario or per vehicle (Sends CAM), and each vehicle can override the mode and rate (for example one vehicle at a fixed 10 Hz like an implementation under test).
- **Station tab (model):** inside the ITS station of one CAM sender, with the blocks of EN 302 637-2 v1.4.1 (5.1 to 5.3): POTI (position and time) → CA basic service → networking & transport → radio channel → receiving ITS-Ss, each with its latest event, and a strip of the last 3 s: position samples, generation checks, each CAM with its trigger letter, its hand-over to networking & transport and its receptions. Three model parameters (Properties > Channel > ITS station): position samples per second, hand-over interval and maximum wait (a CAM that waited longer is dropped). generationDeltaTime is the time of the position sample (annex B.3), so the tab shows how old the position in each CAM is at hand-over and at reception. All 0 (default) gives the ideal sender, and results stay as before.
- **V2X live** (Properties, 4th tab): for the selected vehicle, a live view like the command window: what it sends (rate, trigger), from whom it hears CAMs (rate, last arrival, distance, lost) or who went silent, and the DENMs it holds; below it, the CAM settings of that vehicle.
- **DENM traffic in the viewport:** each transmission, each message travelling to a receiver, arrivals and lost messages are drawn at their times (overlay Messages); seeking shows any moment again.
- **Automated braking (model):** a brake jerk per vehicle: the deceleration rises linearly to the brake deceleration (a jerk-limited controller) instead of at once; the system delay is the reaction time. Brake lights are seen and EEBL is triggered when the deceleration reaches the hard-braking threshold.
- **DENM (ETSI TS 103 831 v2.3.1):** the EEBL warning is a DENM (cause 99 / sub cause 1) with actionId, detectionTime, referenceTime, validityDuration (default 600 s) and optional repetition; receivers keep a message table and discard expired, repeated and older DENMs (clause 8.4.2). A vehicle that comes into range later is warned by a repetition. Brake lights are seen within a sensor range.
- **Channel for EEBL warnings (model):** latency, jitter and loss with a seeded random generator; the seed is part of the scenario and of the stamp.
- **Compare sensor-only vs EEBL** (Results tab or `compare`): the same scenario run both ways, with a one-line verdict and a table per vehicle: when its driver brakes in each mode, why (brake event, brake lights, EEBL warning), how many seconds earlier with EEBL, and whether it crashes.
- **Speed chart** (floating, movable, resizable): planned speeds in setup, recorded speeds during a run.
- **Results:** collisions, minimum gap, minimum time to collision (TTC); export the run (t, x, v of every vehicle) as CSV.
- **Command window:** `add(x, v)`, `set(id, key, value)`, `point(id, s, v)`, `run(10)`, `results`, `sweep(...)`, … (type `help`).
- **Recorded runs:** open a simulator position log (`.csv`: `host_timestamp,ros_domain_id,x,y,z`); vehicles are projected on the lane axis, speeds come from local fits, emergency brakes are detected, and a model scenario is derived. Results compares the recording with the model and shows what sensor-only drivers and EEBL would have done. The file is read in the browser only.
- **Parameter sweep:** 1D (one parameter, line chart) or 2D (two parameters, heatmap). A 2D cell runs the scenario with sensor-only drivers and with EEBL, over several seeds when the channel is random (mean ± 95 % interval); it runs in a Web Worker and can be stopped; export as CSV.
- **Timeline seek:** click or drag the timeline, or press ← / →, to move the run to any time (backward seeks replay the deterministic run).
- **Figures for papers:** the speed chart and the sweep charts export as SVG (vector) or PNG (2×), with a fixed paper size and the stamp written below the chart. Colours follow the current theme: switch to Light for a white background.
- **Log** with simulation time and local wall-clock time, exportable as `.txt`.
- **Self-check:** on every load the model is checked against hand-calculated answers (stopping distance, collision times at several time steps, no pass-through, safe following, speed profile, determinism); the badge in the status bar shows the result and each formula.
- **Stamps:** every result and export shows the tool version, a scenario id and the time step; links remember the version that made them and warn when it differs.
- Keyboard: `Space` play/pause, `←` / `→` step back / forward, `R` reset, `A` add vehicle, `Shift+D` duplicate, `Delete` remove, `F` frame selected, `Home` frame all, `T` theme.

- **Updates without a hard refresh:** the page checks `version.json` every 5 minutes and when the tab comes back; a bar offers the new version, which refetches every file past the browser cache and reloads with the scenario kept. A hidden tab in setup updates by itself.

Desktop browsers only (mouse or trackpad, wide screen); phones get a notice.

## Run locally

ES modules do not load from `file://`, so serve the folder over HTTP:

```sh
python3 -m http.server 8000
# open http://localhost:8000/
```

Run the tests (Node.js 18 or newer):

```sh
for f in test/*.test.mjs; do node "$f"; done
```

## Project layout

```
index.html               areas: top bar, tools, viewport, outliner, properties, bottom tabs, status bar
css/style.css            theme tokens (light, dark, auto) and layout
js/sim.js                simulation core, parameter schema (PARAMS), speed profiles, planned traces (no DOM)
js/numbers.js            clamp and round to a parameter range
js/scenario-io.js        .json files and share links, with validation
js/examples.js           example scenarios
js/metrics.js            min gap, min TTC, collisions; CSV of a run
js/sweep.js              1D parameter sweeps (headless runs)
js/sweep2d.js            2D sweeps: both modes per cell, seeds, intervals
js/sweep-worker.js       Web Worker for 2D sweeps
js/compare.js            sensor-only vs EEBL
js/replay.js             recorded position logs: lane axis, speeds, metrics, derived scenario
js/denm.js               DENM model (TS 103 831 v2.3.1)
js/cam.js                CAM generation (EN 302 637-2 v1.4.1, 6.1.3) and CAM records
js/camlog.js             CAM monitor contents: lines, per-sender and per-pair summaries
js/inspect.js            facts shown on the vehicle card
js/random.js             seeded random numbers
js/selfcheck.js          self-check cases
js/stamp.js, version.js  stamps and tool version
js/command.js            command-window parser (no eval)
js/commands.js           command-window commands
js/log.js                event log, local timestamps, .txt export
js/camera.js             world <-> screen transform (pure)
js/render.js             draws the viewport
js/ui/*.js               editors and widgets: viewport, outliner, properties, number field, timeline,
                         speed chart, results, console, sweep view, plot axes, context menu, dialog,
                         floating panel, layout, download, SVG context, figure export, vehicle card, CAM monitor, tables
js/main.js               wiring: selection, run loop, keyboard, theme
test/                    tests (Node.js)
tools/make-version.mjs   writes version.json (version + file list) for the updater
tools/style-audit.mjs    checks for broken layouts in a real browser engine (Playwright)
docs/                    product, architecture, guide, style rules, lessons
```

## Documentation

| Document | Content |
|---|---|
| [docs/PRD.md](docs/PRD.md) | Goals, users, scope, requirements, milestones |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Building blocks and the rules each block follows |
| [docs/GUIDE.md](docs/GUIDE.md) | How to add a block, cite sources, test, write docs and commit |
| [docs/STYLE_RULE.md](docs/STYLE_RULE.md) | Colours, typography, controls, icons, canvas and code style |
| [docs/LESSONS.md](docs/LESSONS.md) | Lessons learned while building the project |

## Accuracy

The model simplifies reality. Every value that comes from a standard (units, rates, thresholds, field names) cites the ETSI document and clause it comes from. Values that are model choices (for example the communication range or the collision rule) are labelled as such.

The V2X logic is written from the text of the ETSI standards. Open-source implementations such as Vanetza and Vanetza-NAP are used only as a reference to compare results, not translated into this code.

## Third-party

Icons: [Lucide](https://lucide.dev) 0.460.0 (ISC license, `vendor/lucide/LICENSE`), copied into `vendor/` so the page works without internet access.
